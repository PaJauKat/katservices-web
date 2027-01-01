import { NextResponse } from "next/server";
import { CHECKOUT, STORE } from "@/lib/config";
import { formatIntPrice, initCatalog } from "@/lib/services";
import { computeCartBreakdown, type KillCounts } from "@/lib/pricing";
import type { CartEntry } from "@/lib/types";
import {
  formatDiscountPercent,
  type OrderItemSnapshot,
  type OrderRecord,
} from "@/lib/review-types";
import { createOrder, orderIdExists } from "@/lib/reviews";
import { getSessionUser } from "@/lib/auth/session";
import { getTierSummaryForUser, syncAccountUser } from "@/lib/users";
import { computeDiscount } from "@/lib/loyalty";
import { normalizeCurrency } from "@/lib/payments";
import { fetchPlayerKills } from "@/lib/hiscores";
import { encodeBundleMeta, isBundleCartEntry } from "@/lib/ca-bundles";
import { buildOrderExport } from "@/lib/order-export";
import {
  orderExportFilename,
  tasksTrackerDataFilename,
  tasksTrackerRouteFilename,
} from "@/lib/export-filenames";
import { buildTasksTrackerExport } from "@/lib/tasks-tracker-export";
import {
  getCatalogLookups,
  resolveBundlePayload,
  serviceToCartEntry,
  type ResolvedBundle,
} from "@/lib/order-bundles";

/** Top-level cart entries (a tier pack counts as one entry). */
const MAX_CART_ENTRIES = 800;
const RSN_RE = /^[a-zA-Z0-9 _&.\-]{1,12}$/;
const MAX_SUMMARY_INDIVIDUAL_LINES = 8;

function genOrderId(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `KAT-${out}`;
}

async function genUniqueOrderId(): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = genOrderId();
    if (!(await orderIdExists(id))) return id;
  }
  return genOrderId();
}

interface OrderBody {
  contact?: string;
  /** Legacy field name kept for backwards compatibility. */
  discord?: string;
  currency?: string;
  items?: CartEntry[];
  /** Optional RSN so hiscore kill discounts match the cart estimate. */
  rsn?: string;
}

/** Small in-memory cache so we don't hit Jagex hiscores on every order. */
const killsCache = new Map<string, { at: number; kills: KillCounts }>();
const KILLS_CACHE_TTL_MS = 5 * 60 * 1000;

async function resolveRsnKills(raw: unknown): Promise<{ rsn: string; kills: KillCounts }> {
  if (typeof raw !== "string") return { rsn: "", kills: {} };
  const rsn = raw.trim();
  if (!rsn || rsn.length > 12 || !RSN_RE.test(rsn)) {
    return { rsn: "", kills: {} };
  }
  const key = rsn.toLowerCase();
  const hit = killsCache.get(key);
  if (hit && Date.now() - hit.at < KILLS_CACHE_TTL_MS) {
    return { rsn, kills: hit.kills };
  }
  try {
    const data = await fetchPlayerKills(rsn, (input, init) =>
      fetch(input, { ...init, signal: AbortSignal.timeout(4000) })
    );
    if (killsCache.size >= 100) {
      const oldest = Array.from(killsCache.entries()).sort(
        (a, b) => a[1].at - b[1].at
      )[0];
      if (oldest) killsCache.delete(oldest[0]);
    }
    killsCache.set(key, { at: Date.now(), kills: data.kills });
    return { rsn, kills: data.kills };
  } catch (err) {
    console.error(
      "Could not fetch hiscores for order pricing",
      rsn,
      err instanceof Error ? err.message : err
    );
    return { rsn, kills: {} };
  }
}

function clipLine(line: string): string {
  return line.length > 150 ? `${line.slice(0, 147)}…` : line;
}

interface DiscordAttachment {
  filename: string;
  content: string;
}

async function sendDiscordOrderNotification(
  webhook: string,
  embed: Record<string, unknown>,
  attachments: DiscordAttachment[],
  orderId: string
): Promise<void> {
  const sendSummaryOnly = async (timeoutMs: number): Promise<boolean> => {
    try {
      const res = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ embeds: [embed] }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        console.error(
          `Discord webhook fallback failed (HTTP ${res.status})`,
          orderId
        );
        return false;
      }
      return true;
    } catch (err) {
      console.error("Discord webhook fallback request failed", orderId, err);
      return false;
    }
  };

  if (attachments.length === 0) {
    await sendSummaryOnly(8000);
    return;
  }

  try {
    // Attach the Tasks Tracker JSON files so they can be copied/downloaded
    // straight from Discord. Discord allows multiple files in `files[n]`.
    const form = new FormData();
    form.append("payload_json", JSON.stringify({ embeds: [embed] }));
    attachments.forEach((file, index) => {
      form.append(
        `files[${index}]`,
        new Blob([file.content], { type: "application/json" }),
        file.filename
      );
    });
    const res = await fetch(webhook, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) return;
    console.error(
      `Discord webhook failed (HTTP ${res.status})`,
      orderId,
      (await res.text().catch(() => "")).slice(0, 300)
    );
    // Fallback: summary only, without attachments.
    await sendSummaryOnly(8000);
  } catch (err) {
    console.error("Discord webhook request failed", orderId, err);
  }
}

export async function POST(req: Request) {
  try {
    await initCatalog();
    const body = (await req.json()) as OrderBody;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const requestedContact = (body.contact ?? body.discord ?? "")
      .trim()
      .replace(/^@+/, "")
      .slice(0, 120);
    const currency = normalizeCurrency(body.currency);

    if (rawItems.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Cart is empty." },
        { status: 400 }
      );
    }
    if (rawItems.length > MAX_CART_ENTRIES) {
      return NextResponse.json(
        {
          ok: false,
          error: `Your cart has too many items (max ${MAX_CART_ENTRIES}).`,
        },
        { status: 400 }
      );
    }

    const hasCaItems = rawItems.some((entry) => {
      if (!entry || typeof entry !== "object") return false;
      if (isBundleCartEntry(entry)) return true;
      return !String(entry.id ?? "").startsWith("gear-");
    });
    // Tier packs created from the CA calculator carry their RSN snapshot, so
    // the server can reproduce the same hiscore kill discount even if the
    // store-wide RSN state is empty.
    const bundleRsn = rawItems
      .map((entry) =>
        entry && typeof entry === "object"
          ? (entry as CartEntry).bundle?.rsn
          : null
      )
      .find(
        (value): value is string =>
          typeof value === "string" && value.trim().length > 0
      );
    const rsnInput =
      typeof body.rsn === "string" && body.rsn.trim()
        ? body.rsn
        : bundleRsn;
    const { rsn, kills } = hasCaItems
      ? await resolveRsnKills(rsnInput)
      : { rsn: "", kills: {} };

    const { byId } = getCatalogLookups();
    const regularEntries: CartEntry[] = [];
    const bundles: ResolvedBundle[] = [];

    for (const raw of rawItems) {
      if (!raw || typeof raw !== "object") {
        return NextResponse.json(
          { ok: false, error: "Invalid item in cart." },
          { status: 400 }
        );
      }
      const it = raw as CartEntry & { bundle?: unknown };
      if (isBundleCartEntry(it)) {
        const resolved = resolveBundlePayload(it.bundle, kills);
        if (!resolved.ok) {
          return NextResponse.json(
            { ok: false, error: resolved.error },
            { status: 400 }
          );
        }
        bundles.push(resolved.bundle);
        continue;
      }

      const qty = Number(it.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
        return NextResponse.json(
          { ok: false, error: "Invalid item in cart." },
          { status: 400 }
        );
      }

      if (typeof it.id === "string" && it.id.startsWith("gear-")) {
        if (!Number.isInteger(it.intPrice)) {
          return NextResponse.json(
            { ok: false, error: "Invalid item in cart." },
            { status: 400 }
          );
        }
        regularEntries.push({
          id: it.id.slice(0, 160),
          text: String(it.text ?? "Gear").slice(0, 200),
          option: "Gear",
          content: null,
          intPrice: it.intPrice,
          qty,
          note: typeof it.note === "string" ? it.note.slice(0, 500) : null,
          type: "Gear",
          kills: null,
          alsoCompletes: null,
        });
        continue;
      }

      const catalogItem = typeof it.id === "string" ? byId.get(it.id) : undefined;
      if (!catalogItem) {
        return NextResponse.json(
          { ok: false, error: "Invalid item in cart." },
          { status: 400 }
        );
      }
      regularEntries.push(serviceToCartEntry(catalogItem, qty));
    }

    if (regularEntries.length === 0 && bundles.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Cart is empty." },
        { status: 400 }
      );
    }

    const breakdown = computeCartBreakdown(regularEntries, kills);
    const bundlesTotalGP = bundles.reduce((sum, b) => sum + b.totalGP, 0);
    const subtotalGP = breakdown.totalGP + bundlesTotalGP;

    // Optional signed-in account: applies the loyalty discount server-side and
    // links the order so it shows up in the customer's purchase history.
    const sessionUser = await getSessionUser();

    let userId: string | null = null;
    let accountDiscord = "";
    let accountLabel: string | null = null;
    let tierKey: string | null = null;
    let tierName: string | null = null;
    let discountBps = 0;

    if (sessionUser) {
      try {
        const userRow = await syncAccountUser(sessionUser);
        userId = userRow.id;
        accountDiscord = userRow.discordUsername ?? "";
        const parts = [
          userRow.name ?? sessionUser.name,
          userRow.email ?? sessionUser.email,
        ].filter((p): p is string => Boolean(p && p.trim()));
        accountLabel = parts.length > 0 ? parts.join(" · ") : null;

        const tier = await getTierSummaryForUser(userRow.id);
        tierKey = tier.current.key;
        tierName = tier.current.name;
        discountBps = tier.current.discountBps;
      } catch (err) {
        console.error(
          "Failed to resolve account tier for order",
          err instanceof Error ? err.message : err
        );
      }
    }

    const { discountGP, totalGP } = computeDiscount(subtotalGP, discountBps);
    const contact = requestedContact || accountDiscord.slice(0, 120);
    const orderId = await genUniqueOrderId();

    const snapshotItems: OrderItemSnapshot[] = [];
    const summaryLines: string[] = [];
    let individualSummaryCount = 0;
    let hiddenSummaryCount = 0;

    const pushSummaryLine = (line: string) => {
      if (individualSummaryCount < MAX_SUMMARY_INDIVIDUAL_LINES) {
        summaryLines.push(clipLine(line));
        individualSummaryCount++;
      } else {
        hiddenSummaryCount++;
      }
    };

    // Tier packs are stored as one order item with the task list inside `meta`.
    for (const bundle of bundles) {
      snapshotItems.push({
        name: bundle.title,
        meta: encodeBundleMeta(bundle.meta),
        qty: 1,
        lineGP: bundle.totalGP,
      });
      summaryLines.push(
        clipLine(
          `- **${bundle.title}** · ${bundle.cartBundle.taskCount} tasks — **${formatIntPrice(bundle.totalGP)} GP**`
        )
      );
    }

    for (const group of breakdown.groups) {
      if (group.isGear) {
        for (const it of group.tasks) {
          const metaParts = [it.option, it.content, it.note]
            .filter(Boolean)
            .join(" / ");
          const meta = metaParts ? ` (${metaParts})` : "";
          snapshotItems.push({
            name: it.text,
            meta: metaParts || null,
            qty: it.qty,
            lineGP: it.effGP * it.qty,
          });
          pushSummaryLine(
            `- ${it.text}${meta} x${it.qty} — **${formatIntPrice(it.effGP)} GP**`
          );
        }
        continue;
      }
      if (group.chargeBase) {
        if (group.baseGP > 0) {
          snapshotItems.push({
            name: `Kill base - ${group.key}`,
            meta: null,
            qty: 1,
            lineGP: group.baseGP,
          });
        }
        pushSummaryLine(
          `- Kill base - ${group.key}: **${formatIntPrice(group.baseGP)} GP**`
        );
      }
      for (const it of group.tasks) {
        const metaParts = [it.content, it.note].filter(Boolean).join(" / ");
        let meta = metaParts ? ` (${metaParts})` : "";
        if (it.killsNeeded != null && it.kills != null && group.baseGP > 0) {
          const need =
            it.killsNeeded < it.kills
              ? `${it.killsNeeded}/${it.kills} kills needed`
              : `${it.kills} kills`;
          meta += ` [${need}]`;
        }
        if (it.coveredBy) meta += ` [incl. with ${it.coveredBy}]`;
        snapshotItems.push({
          name: it.text,
          meta: metaParts || null,
          qty: it.qty,
          lineGP: it.effGP * it.qty,
        });
        pushSummaryLine(
          `- ${it.text}${meta} x${it.qty} — **${formatIntPrice(it.effGP)} GP**`
        );
      }
    }

    if (hiddenSummaryCount > 0) {
      summaryLines.push(
        `- … +${hiddenSummaryCount} more lines (full list in the attached files)`
      );
    }

    const totalsLines: string[] = [`**Subtotal: ${formatIntPrice(subtotalGP)} GP**`];
    if (discountBps > 0) {
      totalsLines.push(
        `**${tierName ?? "Loyalty"} discount (${formatDiscountPercent(discountBps)}):** -${formatIntPrice(discountGP)} GP`
      );
    }
    totalsLines.push(`**Total: ${formatIntPrice(totalGP)} GP**`);

    // El pedido se guarda siempre; el aviso interno a Discord es best-effort.
    const createdOrder = await createOrder({
      id: orderId,
      userId,
      discord: contact,
      currency,
      paymentMethod: null,
      paymentStatus: "unpaid",
      paymentUrl: null,
      items: snapshotItems,
      subtotalGP,
      discountBps,
      discountGP,
      totalGP,
      tierKey,
    });

    if (CHECKOUT.discordWebhook) {
      const orderForExport: OrderRecord =
        createdOrder ?? {
          id: orderId,
          createdAt: new Date().toISOString(),
          discord: contact,
          currency,
          paymentMethod: null,
          paymentStatus: "unpaid",
          paymentUrl: null,
          paymentCurrency: null,
          paymentAmount: null,
          paymentRate: null,
          items: snapshotItems,
          subtotalGP,
          discountBps,
          discountGP,
          totalGP,
          tierKey,
          status: "pending",
          completedAt: null,
          images: [],
          review: null,
          userId,
        };

      const pluginExport = buildTasksTrackerExport(orderForExport);
      const attachments: DiscordAttachment[] = [];
      const attachmentLines: string[] = [];

      if (pluginExport.route && pluginExport.taskData) {
        const routeFilename = tasksTrackerRouteFilename(orderId);
        const dataFilename = tasksTrackerDataFilename(orderId);
        attachments.push({
          filename: routeFilename,
          content: JSON.stringify(pluginExport.route, null, 2),
        });
        attachments.push({
          filename: dataFilename,
          content: JSON.stringify(pluginExport.taskData, null, 2),
        });
        attachmentLines.push(
          `**Tasks Tracker plugin:** \`${routeFilename}\` → Import → **Custom Route** (recomendado, no destructivo).`,
          `También adjunto \`${dataFilename}\` → Import → **Task Data** (marca las tareas como tracked).`
        );
        if (pluginExport.unresolvedCount > 0) {
          attachmentLines.push(
            `⚠️ ${pluginExport.unresolvedCount} tarea(s) CA sin ID compatible con el plugin.`
          );
        }
      } else if (pluginExport.taskCount > 0) {
        attachmentLines.push(
          `⚠️ ${pluginExport.taskCount} tarea(s) CA sin ID compatible con el plugin (actualiza \`data/ca-plugin-map.json\`).`
        );
        const summaryFilename = orderExportFilename(orderId);
        attachments.push({
          filename: summaryFilename,
          content: JSON.stringify(buildOrderExport(orderForExport), null, 2),
        });
      } else {
        const summaryFilename = orderExportFilename(orderId);
        attachments.push({
          filename: summaryFilename,
          content: JSON.stringify(buildOrderExport(orderForExport), null, 2),
        });
        attachmentLines.push(`📎 Resumen del pedido adjunto como \`${summaryFilename}\`.`);
      }

      const description = [
        `**Contact:** ${contact || "Not provided"}`,
        `**Account:** ${accountLabel ?? "Guest checkout"}`,
        rsn ? `**RSN:** ${rsn}` : null,
        `**Payment:** pending — customer will choose a method`,
        `**Display currency:** ${currency}`,
        attachmentLines.length > 0 ? "" : null,
        ...attachmentLines,
        "",
        ...summaryLines,
        "",
        ...totalsLines,
      ]
        .filter((line): line is string => line !== null)
        .join("\n");

      const embed = {
        color: 0xff2a55,
        title: `New order ${orderId}`,
        description:
          description.length > 4000
            ? `${description.slice(0, 3985)}…`
            : description,
        timestamp: new Date().toISOString(),
        footer: { text: `${STORE.name} order system` },
      };

      await sendDiscordOrderNotification(
        CHECKOUT.discordWebhook,
        embed,
        attachments,
        orderId
      );
    }

    return NextResponse.json({
      ok: true,
      orderId,
      subtotalGP,
      discountBps,
      discountGP,
      totalGP,
      tierKey,
      guest: !sessionUser,
    });
  } catch (err) {
    console.error("Order processing failed", err);
    const message =
      err instanceof Error && /Could not create .* payment/.test(err.message)
        ? "Could not start the payment. Please try again."
        : "Could not process the order. Please try again.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { CHECKOUT, STORE } from "@/lib/config";
import { services, formatIntPrice, initCatalog } from "@/lib/services";
import { computeCartBreakdown } from "@/lib/pricing";
import type { CartEntry } from "@/lib/types";
import {
  formatDiscountPercent,
  type OrderItemSnapshot,
} from "@/lib/review-types";
import { createOrder, orderIdExists } from "@/lib/reviews";
import { getSessionUser } from "@/lib/auth/session";
import { getTierSummaryForUser, syncAccountUser } from "@/lib/users";
import { computeDiscount } from "@/lib/loyalty";
import {
  buildPaymentInstructions,
  defaultPaymentEmail,
  getPaymentMethodOption,
  normalizeCurrency,
} from "@/lib/payments";
import { isPaymentMethodId } from "@/lib/payment-types";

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
  paymentMethod?: string;
  items?: CartEntry[];
}

export async function POST(req: Request) {
  try {
    await initCatalog();
    const body = (await req.json()) as OrderBody;
    const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
    const requestedContact = (body.contact ?? body.discord ?? "")
      .trim()
      .replace(/^@+/, "")
      .slice(0, 120);
    const currency = normalizeCurrency(body.currency);

    if (items.length === 0) {
      return NextResponse.json({ ok: false, error: "Cart is empty." }, { status: 400 });
    }

    const validIds = new Set(services.map((s) => s.id));
    for (const it of items) {
      const isGear = it.id.startsWith("gear-");
      const isValid = isGear || validIds.has(it.id);
      if (!isValid || it.qty < 1 || it.qty > 99 || !Number.isInteger(it.intPrice)) {
        return NextResponse.json({ ok: false, error: "Invalid item in cart." }, { status: 400 });
      }
    }

    const requestedMethod = body.paymentMethod ?? "osrsgp";
    if (!isPaymentMethodId(requestedMethod)) {
      return NextResponse.json(
        { ok: false, error: "Invalid payment method." },
        { status: 400 }
      );
    }
    const methodOption = getPaymentMethodOption(requestedMethod);
    if (!methodOption) {
      return NextResponse.json(
        { ok: false, error: "That payment method is not available." },
        { status: 400 }
      );
    }

    const breakdown = computeCartBreakdown(items);
    const subtotalGP = breakdown.totalGP;

    // Optional signed-in account: applies the loyalty discount server-side and
    // links the order so it shows up in the customer's purchase history.
    const sessionUser = await getSessionUser();

    if (methodOption.requiresAccount && !sessionUser) {
      return NextResponse.json(
        { ok: false, error: "Sign in to use this payment method." },
        { status: 401 }
      );
    }

    let userId: string | null = null;
    let accountDiscord = "";
    let accountEmail = "";
    let accountLabel: string | null = null;
    let tierKey: string | null = null;
    let tierName: string | null = null;
    let discountBps = 0;

    if (sessionUser) {
      try {
        const userRow = await syncAccountUser(sessionUser);
        userId = userRow.id;
        accountDiscord = userRow.discordUsername ?? "";
        accountEmail = userRow.email ?? sessionUser.email ?? "";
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

    const origin =
      (process.env.APP_URL ?? "").trim().replace(/\/+$/, "") ||
      new URL(req.url).origin;
    const contactEmail = accountEmail ||
      (requestedContact.includes("@") ? requestedContact : "") ||
      defaultPaymentEmail();
    const payment = await buildPaymentInstructions(requestedMethod, {
      orderId,
      totalGP,
      currency,
      origin,
      email: contactEmail,
    });

    const lines: string[] = [];
    const snapshotItems: OrderItemSnapshot[] = [];
    for (const group of breakdown.groups) {
      if (group.isGear) {
        for (const it of group.tasks) {
          const metaParts = [it.option, it.content, it.note].filter(Boolean).join(" / ");
          const meta = metaParts ? ` (${metaParts})` : "";
          lines.push(
            `- ${it.text}${meta} x${it.qty} — **${formatIntPrice(it.effGP)} GP**`
          );
          snapshotItems.push({
            name: it.text,
            meta: metaParts || null,
            qty: it.qty,
            lineGP: it.effGP * it.qty,
          });
        }
        continue;
      }
      if (group.chargeBase) {
        lines.push(
          `**Kill Base - ${group.key}:** ${group.baseGP > 0 ? formatIntPrice(group.baseGP) : "0"} GP`
        );
        if (group.baseGP > 0) {
          snapshotItems.push({
            name: `Kill base - ${group.key}`,
            meta: null,
            qty: 1,
            lineGP: group.baseGP,
          });
        }
      }
      for (const it of group.tasks) {
        const metaParts = [it.content, it.note].filter(Boolean).join(" / ");
        let meta = metaParts ? ` (${metaParts})` : "";
        if (it.killsNeeded != null && it.kills != null && group.baseGP > 0) {
          const need = it.killsNeeded < it.kills
            ? `${it.killsNeeded}/${it.kills} kills needed`
            : `${it.kills} kills`;
          meta += ` [${need}]`;
        }
        if (it.coveredBy) meta += ` [incl. with ${it.coveredBy}]`;
        lines.push(`+ ${it.text}${meta} x${it.qty} — **${formatIntPrice(it.effGP)} GP**`);
        snapshotItems.push({
          name: it.text,
          meta: metaParts || null,
          qty: it.qty,
          lineGP: it.effGP * it.qty,
        });
      }
    }

    const totalsLines: string[] = [`**Subtotal: ${formatIntPrice(subtotalGP)} GP**`];
    if (discountBps > 0) {
      totalsLines.push(
        `**${tierName ?? "Loyalty"} discount (${formatDiscountPercent(discountBps)}):** -${formatIntPrice(discountGP)} GP`
      );
    }
    totalsLines.push(`**Total: ${formatIntPrice(totalGP)} GP**`);

    const description = [
      `**Contact:** ${contact || "Not provided"}`,
      `**Account:** ${accountLabel ?? "Guest checkout"}`,
      `**Payment:** ${payment.label} (unpaid)`,
      `**Display currency:** ${currency}`,
      "",
      ...lines,
      "",
      ...totalsLines,
    ].join("\n");

    const embed = {
      color: 0xff2a55,
      title: `New order ${orderId}`,
      description,
      timestamp: new Date().toISOString(),
      footer: { text: `${STORE.name} order system` },
    };

    // El pedido se guarda siempre; el aviso interno a Discord es best-effort.
    await createOrder({
      id: orderId,
      userId,
      discord: contact,
      currency,
      paymentMethod: requestedMethod,
      paymentStatus: "unpaid",
      paymentUrl: payment.payUrl,
      items: snapshotItems,
      subtotalGP,
      discountBps,
      discountGP,
      totalGP,
      tierKey,
    });

    if (CHECKOUT.discordWebhook) {
      try {
        const res = await fetch(CHECKOUT.discordWebhook, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ embeds: [embed] }),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) {
          console.error(`Discord webhook failed (HTTP ${res.status})`, orderId);
        }
      } catch (err) {
        // El pedido ya esta guardado: no hacemos fallar el checkout.
        console.error("Discord webhook request failed", orderId, err);
      }
    }

    return NextResponse.json({
      ok: true,
      orderId,
      subtotalGP,
      discountBps,
      discountGP,
      totalGP,
      tierKey,
      payment,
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

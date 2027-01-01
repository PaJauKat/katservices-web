import finalDataRaw from "@/data/final_data.json";
import { services } from "@/lib/services";
import {
  computeCartBreakdown,
  type KillCounts,
  type PricedCartEntry,
} from "@/lib/pricing";
import type { CartEntry, ServiceItem } from "@/lib/types";
import {
  bundleItemTitle,
  caTierKey,
  caTierOrder,
  isCaTierKey,
  type BundleTaskDetail,
  type CartBundleInfo,
  type OrderBundleMeta,
} from "@/lib/ca-bundles";

interface RawCa {
  wiki_ca_id: number;
  name: string;
  tier: string;
  monster: string;
  pts: number;
  type?: string | null;
  kills?: number | null;
}

const rawCa = finalDataRaw as unknown as RawCa[];
const rawByWikiId = new Map<number, RawCa>();
for (const ca of rawCa) {
  if (typeof ca.wiki_ca_id === "number") rawByWikiId.set(ca.wiki_ca_id, ca);
}

export function getCatalogLookups(): {
  byId: Map<string, ServiceItem>;
  byWikiId: Map<number, ServiceItem>;
} {
  const byId = new Map<string, ServiceItem>();
  const byWikiId = new Map<number, ServiceItem>();
  for (const service of services) {
    byId.set(service.id, service);
    if (service.wikiCaId != null) byWikiId.set(service.wikiCaId, service);
  }
  return { byId, byWikiId };
}

/** Canonical cart entry built from the server catalog, never from client prices. */
export function serviceToCartEntry(service: ServiceItem, qty = 1): CartEntry {
  return {
    id: service.id,
    text: service.text,
    option: service.option,
    content: service.content,
    intPrice: service.intPrice,
    qty,
    type: service.type,
    kills: service.kills,
    alsoCompletes: service.alsoCompletes,
  };
}

export interface ResolvedBundle {
  cartBundle: CartBundleInfo;
  meta: OrderBundleMeta;
  totalGP: number;
  title: string;
}

export interface BundleError {
  ok: false;
  error: string;
}

export function resolveBundlePayload(
  rawBundle: unknown,
  kills: KillCounts
): { ok: true; bundle: ResolvedBundle } | BundleError {
  if (!rawBundle || typeof rawBundle !== "object") {
    return { ok: false, error: "Invalid tier pack in cart." };
  }
  const bundle = rawBundle as {
    fromTier?: unknown;
    toTier?: unknown;
    taskIds?: unknown;
    rsn?: unknown;
  };
  if (!isCaTierKey(bundle.fromTier) || !isCaTierKey(bundle.toTier)) {
    return { ok: false, error: "Invalid tier pack range." };
  }
  const fromTier = caTierKey(bundle.fromTier);
  const toTier = caTierKey(bundle.toTier);
  const fromIdx = caTierOrder(fromTier);
  const toIdx = caTierOrder(toTier);
  if (fromIdx < 0 || toIdx < 0 || fromIdx > toIdx) {
    return { ok: false, error: "Invalid tier pack range." };
  }
  if (!Array.isArray(bundle.taskIds)) {
    return { ok: false, error: "Invalid tier pack tasks." };
  }
  if (bundle.taskIds.length === 0 || bundle.taskIds.length > 600) {
    return { ok: false, error: "Tier pack has an invalid number of tasks." };
  }

  const { byWikiId } = getCatalogLookups();
  const seen = new Set<number>();
  const chosen: ServiceItem[] = [];
  for (const rawId of bundle.taskIds) {
    const num =
      typeof rawId === "number" ? rawId : Number(String(rawId ?? "").trim());
    if (!Number.isInteger(num) || num <= 0) {
      return { ok: false, error: "Invalid tier pack task." };
    }
    if (seen.has(num)) continue;
    const service = byWikiId.get(num);
    if (!service) {
      return { ok: false, error: "Invalid tier pack task." };
    }
    const tierIdx = caTierOrder(service.content ?? "");
    if (tierIdx < fromIdx || tierIdx > toIdx) {
      return {
        ok: false,
        error: "Tier pack task is outside the selected range.",
      };
    }
    seen.add(num);
    chosen.push(service);
  }
  if (chosen.length === 0) {
    return { ok: false, error: "Tier pack is empty." };
  }

  chosen.sort((a, b) => {
    const ta = caTierOrder(a.content ?? "");
    const tb = caTierOrder(b.content ?? "");
    if (ta !== tb) return ta - tb;
    const boss = (a.option || "General").localeCompare(b.option || "General");
    return boss !== 0 ? boss : a.text.localeCompare(b.text);
  });

  const entries = chosen.map((service) => serviceToCartEntry(service, 1));
  const breakdown = computeCartBreakdown(entries, kills);
  const pricedById = new Map<string, PricedCartEntry>();
  for (const group of breakdown.groups) {
    for (const task of group.tasks) pricedById.set(task.id, task);
  }

  const tasks: BundleTaskDetail[] = chosen.map((service) => {
    const raw =
      service.wikiCaId != null ? rawByWikiId.get(service.wikiCaId) : undefined;
    const priced = pricedById.get(service.id);
    return {
      wikiCaId: service.wikiCaId ?? 0,
      name: service.text,
      boss: service.option || "General",
      tier: service.content ?? "",
      pts: raw?.pts ?? 0,
      qty: 1,
      gp: priced ? priced.effGP : service.intPrice,
      type: service.type ?? raw?.type ?? null,
      kills: service.kills ?? raw?.kills ?? null,
      coveredBy: priced?.coveredBy ?? null,
    };
  });

  const totalGP = breakdown.totalGP;
  const rsn =
    typeof bundle.rsn === "string" && bundle.rsn.trim()
      ? bundle.rsn.trim().slice(0, 12)
      : null;
  const taskIds = tasks.map((task) => String(task.wikiCaId));
  const cartBundle: CartBundleInfo = {
    fromTier,
    toTier,
    taskIds,
    taskCount: tasks.length,
    tasks,
    totalGP,
    rsn,
  };
  const meta: OrderBundleMeta = {
    kind: "ca-tier-bundle",
    fromTier,
    toTier,
    taskCount: tasks.length,
    totalGP,
    rsn,
    tasks,
  };

  return {
    ok: true,
    bundle: {
      cartBundle,
      meta,
      totalGP,
      title: bundleItemTitle(fromTier, toTier),
    },
  };
}

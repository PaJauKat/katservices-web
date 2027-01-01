import finalDataRaw from "@/data/final_data.json";
import {
  bundleRangeLabel,
  decodeBundleMeta,
  type BundleTaskDetail,
} from "@/lib/ca-bundles";
import {
  formatDiscountPercent,
  type OrderRecord,
} from "@/lib/review-types";

interface RawCa {
  wiki_ca_id: number;
  name: string;
  tier: string;
  monster: string;
  pts: number;
  type?: string | null;
  kills?: number | null;
  custom_score?: number | null;
}

const rawCa = finalDataRaw as unknown as RawCa[];
const caByName = new Map<string, RawCa>();
const caByWikiId = new Map<number, RawCa>();
for (const ca of rawCa) {
  if (typeof ca.name === "string" && !caByName.has(ca.name)) {
    caByName.set(ca.name, ca);
  }
  if (typeof ca.wiki_ca_id === "number") caByWikiId.set(ca.wiki_ca_id, ca);
}

function findRawCa(task: {
  wikiCaId?: number | null;
  name: string;
}): RawCa | undefined {
  if (typeof task.wikiCaId === "number") {
    const byId = caByWikiId.get(task.wikiCaId);
    if (byId) return byId;
  }
  return caByName.get(task.name);
}

export interface OrderExportTask {
  wikiCaId: number | null;
  name: string;
  boss: string | null;
  tier: string | null;
  pts: number | null;
  type: string | null;
  kills: number | null;
  /** Recommendation priority from final_data.json (0 = skip, 5 = top). */
  customScore: number | null;
  qty: number;
  lineGP: number | null;
  meta: string | null;
  source: "individual" | "tier-pack";
  pack: string | null;
}

export interface OrderExportPack {
  label: string;
  fromTier: string;
  toTier: string;
  taskCount: number;
  totalGP: number;
  rsn: string | null;
}

export interface OrderExportJson {
  schema: "katservices.order.v1";
  generatedAt: string;
  orderId: string;
  createdAt: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  contact: string;
  currency: string;
  rsn: string | null;
  totals: {
    subtotalGP: number;
    discountBps: number;
    discountPercent: string;
    discountGP: number;
    totalGP: number;
  };
  packs: OrderExportPack[];
  items: Array<{
    name: string;
    qty: number;
    lineGP: number;
    meta: string | null;
    isBundle: boolean;
  }>;
  tasks: OrderExportTask[];
}

function taskToExport(
  task: BundleTaskDetail,
  packLabel: string
): OrderExportTask {
  const raw = findRawCa({ wikiCaId: task.wikiCaId, name: task.name });
  return {
    wikiCaId: task.wikiCaId ?? null,
    name: task.name,
    boss: task.boss ?? null,
    tier: task.tier ?? null,
    pts: task.pts ?? null,
    type: task.type ?? null,
    kills: task.kills ?? null,
    customScore: raw?.custom_score ?? null,
    qty: task.qty ?? 1,
    lineGP: task.gp ?? null,
    meta: null,
    source: "tier-pack",
    pack: packLabel,
  };
}

export interface OrderExportCollected {
  packs: OrderExportPack[];
  items: OrderExportJson["items"];
  tasks: OrderExportTask[];
}

/**
 * Extracts the packs, human-readable items and CA tasks of an order.
 * Shared by the admin summary export and the Tasks Tracker plugin exports.
 */
export function collectOrderExport(order: OrderRecord): OrderExportCollected {
  const packs: OrderExportPack[] = [];
  const tasks: OrderExportTask[] = [];
  const items: OrderExportJson["items"] = [];

  for (const item of order.items) {
    const bundle = decodeBundleMeta(item.meta);
    if (bundle) {
      const packLabel = bundleRangeLabel(bundle.fromTier, bundle.toTier);
      packs.push({
        label: packLabel,
        fromTier: bundle.fromTier,
        toTier: bundle.toTier,
        taskCount: bundle.taskCount || bundle.tasks.length,
        totalGP: bundle.totalGP,
        rsn: bundle.rsn ?? null,
      });
      for (const task of bundle.tasks) {
        tasks.push(taskToExport(task, packLabel));
      }
      items.push({
        name: item.name,
        qty: item.qty,
        lineGP: item.lineGP ?? 0,
        meta: `${bundle.taskCount || bundle.tasks.length} tasks`,
        isBundle: true,
      });
      continue;
    }

    items.push({
      name: item.name,
      qty: item.qty,
      lineGP: item.lineGP ?? 0,
      meta: item.meta ?? null,
      isBundle: false,
    });

    // Synthetic "Kill base - X" lines and gear items aren't CA tasks.
    const raw = caByName.get(item.name);
    if (!raw) continue;
    tasks.push({
      wikiCaId: raw.wiki_ca_id ?? null,
      name: item.name,
      boss: raw.monster ?? null,
      tier: raw.tier ?? null,
      pts: raw.pts ?? null,
      type: raw.type ?? null,
      kills: raw.kills ?? null,
      customScore: raw.custom_score ?? null,
      qty: item.qty,
      lineGP: item.lineGP ?? 0,
      meta: item.meta ?? null,
      source: "individual",
      pack: null,
    });
  }

  return { packs, items, tasks };
}

export function buildOrderExport(order: OrderRecord): OrderExportJson {
  const { packs, items, tasks } = collectOrderExport(order);

  return {
    schema: "katservices.order.v1",
    generatedAt: new Date().toISOString(),
    orderId: order.id,
    createdAt: order.createdAt,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod ?? null,
    contact: order.discord ?? "",
    currency: order.currency,
    rsn: packs.find((p) => p.rsn)?.rsn ?? null,
    totals: {
      subtotalGP: order.subtotalGP,
      discountBps: order.discountBps,
      discountPercent: formatDiscountPercent(order.discountBps),
      discountGP: order.discountGP,
      totalGP: order.totalGP,
    },
    packs,
    items,
    tasks,
  };
}

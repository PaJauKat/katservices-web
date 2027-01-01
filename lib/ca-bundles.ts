/**
 * Shared helpers/types for Combat Achievement tier packs ("Tier Packs").
 *
 * A tier pack is a single cart item that groups many CA tasks (e.g. all
 * remaining Hard → Master tasks). The full task list is stored inside the
 * cart entry (for the expandable detail) and inside the order item `meta`
 * (so the account/order/admin views and the JSON export can show/export the
 * complete list without adding hundreds of order_items rows).
 */

export const CA_TIER_KEYS = [
  "EASY",
  "MEDIUM",
  "HARD",
  "ELITE",
  "MASTER",
  "GRANDMASTER",
] as const;

export type CaTierKey = (typeof CA_TIER_KEYS)[number];

const TIER_LABELS: Record<string, string> = {
  EASY: "Easy",
  MEDIUM: "Medium",
  HARD: "Hard",
  ELITE: "Elite",
  MASTER: "Master",
  GRANDMASTER: "Grandmaster",
};

export function caTierKey(value: string): string {
  return String(value ?? "").trim().toUpperCase();
}

export function isCaTierKey(value: unknown): value is CaTierKey {
  return (
    typeof value === "string" &&
    (CA_TIER_KEYS as readonly string[]).includes(caTierKey(value))
  );
}

/** Index within CA_TIER_KEYS, or -1 when the tier is unknown. */
export function caTierOrder(value: string): number {
  const key = caTierKey(value);
  return (CA_TIER_KEYS as readonly string[]).indexOf(key);
}

export function caTierLabel(value: string): string {
  const key = caTierKey(value);
  return TIER_LABELS[key] ?? value;
}

export function bundleRangeLabel(fromTier: string, toTier: string): string {
  return `${caTierLabel(fromTier)} → ${caTierLabel(toTier)}`;
}

export function bundleItemTitle(fromTier: string, toTier: string): string {
  return `CA Tier Pack: ${bundleRangeLabel(fromTier, toTier)}`;
}

export function bundleCartId(fromTier: string, toTier: string): string {
  return `ca-bundle-${caTierKey(fromTier).toLowerCase()}-${caTierKey(
    toTier
  ).toLowerCase()}`;
}

export function isBundleCartId(id: unknown): boolean {
  return typeof id === "string" && id.startsWith("ca-bundle-");
}

export interface BundleTaskDetail {
  wikiCaId: number;
  name: string;
  boss: string;
  tier: string;
  pts: number;
  qty: number;
  /** Effective GP for this task inside the pack (0 when covered by another task). */
  gp: number;
  type?: string | null;
  kills?: number | null;
  coveredBy?: string | null;
}

export interface CartBundleInfo {
  fromTier: string;
  toTier: string;
  /** wiki_ca_id values (as strings) of the tasks included in the pack. */
  taskIds: string[];
  taskCount: number;
  tasks: BundleTaskDetail[];
  totalGP: number;
  rsn?: string | null;
}

export interface OrderBundleMeta {
  kind: "ca-tier-bundle";
  fromTier: string;
  toTier: string;
  taskCount: number;
  totalGP: number;
  rsn?: string | null;
  tasks: BundleTaskDetail[];
}

export const BUNDLE_META_PREFIX = "katservices:bundle:v1:";

export function encodeBundleMeta(meta: OrderBundleMeta): string {
  return `${BUNDLE_META_PREFIX}${JSON.stringify(meta)}`;
}

export function decodeBundleMeta(
  meta: string | null | undefined
): OrderBundleMeta | null {
  if (!meta || typeof meta !== "string") return null;
  if (!meta.startsWith(BUNDLE_META_PREFIX)) return null;
  try {
    const parsed = JSON.parse(meta.slice(BUNDLE_META_PREFIX.length)) as Partial<OrderBundleMeta>;
    if (
      parsed &&
      parsed.kind === "ca-tier-bundle" &&
      typeof parsed.fromTier === "string" &&
      typeof parsed.toTier === "string" &&
      Array.isArray(parsed.tasks)
    ) {
      return parsed as OrderBundleMeta;
    }
  } catch {
    /* ignore malformed meta */
  }
  return null;
}

export function isBundleCartEntry(entry: unknown): entry is {
  id: string;
  bundle: CartBundleInfo;
} {
  if (!entry || typeof entry !== "object") return false;
  const e = entry as { id?: unknown; bundle?: unknown };
  return isBundleCartId(e.id) || Boolean(e.bundle);
}

/** Total number of CA tasks represented by an order's items. */
export function countOrderTasks(
  items: Array<{ name: string; meta?: string | null; qty: number }>
): { tasks: number; hasPack: boolean } {
  let tasks = 0;
  let hasPack = false;
  for (const item of items) {
    const bundle = decodeBundleMeta(item.meta);
    if (bundle) {
      hasPack = true;
      tasks += bundle.taskCount || bundle.tasks.length;
    } else {
      tasks += Number.isFinite(item.qty) ? item.qty : 0;
    }
  }
  return { tasks, hasPack };
}

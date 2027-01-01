"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { useShop } from "@/components/ShopProvider";
import caDataRaw from "@/data/final_data.json";
import {
  computeCartBreakdown,
  countTaskPrice,
  isStaticPriceTask,
  type KillCounts,
  type PricedCartEntry,
} from "@/lib/pricing";
import { isTeamTask, type CaRequirements } from "@/lib/ca";
import {
  bundleRangeLabel,
  caTierKey,
  caTierOrder,
  type BundleTaskDetail,
} from "@/lib/ca-bundles";
import type { CartEntry } from "@/lib/types";

interface CAData {
  wiki_ca_id: number;
  name: string;
  tier: string;
  pts: number;
  monster: string;
  type: string;
  description: string;
  comp: number;
  custom_score: number | null;
  price: number | null;
  kills?: number | null;
  also_completes?: string[] | null;
  requirements?: CaRequirements & {
    skills?: Array<{ skill: string; level: number }>;
  };
}

interface WikiData {
  username?: string;
  combat_achievements?: number[];
}

const caData = caDataRaw as CAData[];

const teamTasks = caData.filter((ca) => isTeamTask(ca.requirements));
const teamTaskIds = new Set(teamTasks.map((t) => t.wiki_ca_id));

const tierKeys = ["EASY", "MEDIUM", "HARD", "ELITE", "MASTER", "GRANDMASTER"] as const;

const TIER_LABELS: Record<(typeof tierKeys)[number], string> = Object.freeze({
  EASY: "Easy",
  MEDIUM: "Medium",
  HARD: "Hard",
  ELITE: "Elite",
  MASTER: "Master",
  GRANDMASTER: "Grandmaster",
});

// Los umbrales de cada tier son la suma acumulada de puntos de las tareas
// hasta ese tier (el wiki los recalcula cada vez que agregan tareas nuevas).
const TiersCA: Record<string, number> = (() => {
  const pointsByTier: Record<string, number> = {};
  for (const ca of caData) {
    const key = ca.tier.trim().toUpperCase();
    pointsByTier[key] = (pointsByTier[key] ?? 0) + ca.pts;
  }
  let cumulative = 0;
  const thresholds: Record<string, number> = {};
  for (const key of tierKeys) {
    cumulative += pointsByTier[key] ?? 0;
    thresholds[key] = cumulative;
  }
  return Object.freeze(thresholds);
})();

const TierOrder: Record<string, number> = Object.freeze({
  EASY: 1,
  MEDIUM: 2,
  HARD: 3,
  ELITE: 4,
  MASTER: 5,
  GRANDMASTER: 6,
});

const TIER_IMAGES: Record<string, string> = Object.freeze({
  EASY: "/images/ca-hilts/Ghommal_hilt_1.png",
  MEDIUM: "/images/ca-hilts/Ghommal_hilt_2.png",
  HARD: "/images/ca-hilts/Ghommal_hilt_3.png",
  ELITE: "/images/ca-hilts/Ghommal_hilt_4.png",
  MASTER: "/images/ca-hilts/Ghommal_hilt_5.png",
  GRANDMASTER: "/images/ca-hilts/Ghommal_hilt_6.png",
});

const TIER_OPTIONS = tierKeys.map((key) => ({
  value: key,
  label: `${TIER_LABELS[key]} (${TiersCA[key].toLocaleString("en-US")} pts)`,
}));

const TIER_PILLS = [
  { key: "ALL", label: "Todos los Tiers" },
  { key: "EASY", label: "Easy" },
  { key: "MEDIUM", label: "Medium" },
  { key: "HARD", label: "Hard" },
  { key: "ELITE", label: "Elite" },
  { key: "MASTER", label: "Master" },
  { key: "GRANDMASTER", label: "Grandmaster" },
];

const SORTABLE_COLS = [
  { key: "name", label: "TAREA", cls: "col-task" },
  { key: "monster", label: "BOSS", cls: "col-boss" },
  { key: "pts", label: "PTS", cls: "col-pts" },
  { key: "tier", label: "TIER", cls: "col-tier" },
  { key: null, label: "DESCRIPCIÓN", cls: "col-desc" },
  { key: "price", label: "PRECIO", cls: "col-price" },
];

function getTierOrder(tierKey: string): number {
  return TierOrder[tierKey] ?? 0;
}

function getCurrentTierKey(completedPts: number): string {
  for (let i = tierKeys.length - 1; i >= 0; i--) {
    const tierKey = tierKeys[i];
    if (completedPts >= (TiersCA[tierKey] ?? 0)) {
      return tierKey;
    }
  }
  return "Ninguno";
}

function getNextTierKey(currentTierKey: string): string {
  if (currentTierKey === "Ninguno") return "EASY";
  const currentIndex = tierKeys.indexOf(currentTierKey as (typeof tierKeys)[number]);
  if (currentIndex === -1 || currentIndex === tierKeys.length - 1) {
    return currentTierKey;
  }
  return tierKeys[currentIndex + 1];
}

function normalizeTargetTier(selectedTierKey: string, currentTierKey: string): string {
  if (currentTierKey === "Ninguno") return selectedTierKey;
  if (getTierOrder(selectedTierKey) < getTierOrder(currentTierKey)) {
    return getNextTierKey(currentTierKey);
  }
  return selectedTierKey;
}

function formatPrice(val: number): string {
  if (!val || val <= 0) return "0 GP";
  if (val >= 1000) return `${(val / 1000).toFixed(1)}B GP`;
  if (val >= 1) return `${val % 1 === 0 ? val : val.toFixed(1)}M GP`;
  return `${Math.round(val * 1000)}k GP`;
}

export default function CaTierCalculator() {
  const { addBundleToCart, toast, openCart } = useShop();
  const [rsn, setRsn] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasResult, setHasResult] = useState(false);

  const [completedTasks, setCompletedTasks] = useState<CAData[]>([]);
  const [incompleteTasks, setIncompleteTasks] = useState<CAData[]>([]);
  const [suggestedTasks, setSuggestedTasks] = useState<CAData[]>([]);
  const [currentTier, setCurrentTier] = useState("Ninguno");
  const [targetTier, setTargetTier] = useState("MASTER");
  const [completedPts, setCompletedPts] = useState(0);
  const [targetTierPts, setTargetTierPts] = useState(TiersCA.MASTER);
  const [missingPts, setMissingPts] = useState(TiersCA.MASTER);
  const [totalPrice, setTotalPrice] = useState(0);
  /** Kills por boss del jugador (OSRS hiscores) para descontar tasks Kill Count. */
  const [killCounts, setKillCounts] = useState<KillCounts>({});

  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState("ALL");
  const [sortKey, setSortKey] = useState("custom_score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [mode, setMode] = useState<"suggested" | "no-do">("suggested");
  const [packFromTier, setPackFromTier] = useState("HARD");
  const [packToTier, setPackToTier] = useState("MASTER");
  const [packOpen, setPackOpen] = useState(false);

  /** Precio dinamico (GP) si la task es count con base del boss, si no null.
   *  Los bosses Awakened tienen precio fijo y no usan base x kills. */
  const dynamicOf = (ca: CAData): number | null =>
    isStaticPriceTask(ca)
      ? null
      : countTaskPrice(ca.monster, ca.type, ca.kills, killCounts[ca.monster]);

  /** Precio de la fila en millones: dinamico si aplica, si no estatico. */
  const rowPriceOf = (ca: CAData): number | null => {
    const dyn = dynamicOf(ca);
    if (dyn != null) return dyn / 1_000_000;
    return ca.price;
  };

  useEffect(() => {
    if (hasResult) {
      document
        .getElementById("ca-calc-results")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [hasResult]);

  const selectDisabled = (tierKey: string): boolean => {
    if (!hasResult) return false;
    return getTierOrder(tierKey) < getTierOrder(currentTier === "Ninguno" ? "EASY" : currentTier);
  };

  function updateSuggestions(tierKey: string, incomplete: CAData[], pts: number) {
    const targetPts = TiersCA[tierKey] ?? TiersCA.MASTER;
    const missing = Math.max(0, targetPts - pts);

    const sortedIncomplete = incomplete
      .filter((ca) => !teamTaskIds.has(ca.wiki_ca_id))
      .sort((a, b) => (b.custom_score ?? 0) - (a.custom_score ?? 0));
    let ptsAcc = 0;
    const nextSuggested: CAData[] = [];

    for (const ca of sortedIncomplete) {
      if (ptsAcc >= missing && missing > 0) break;
      ptsAcc += ca.pts;
      nextSuggested.push(ca);
    }

    // El total usa el mismo pricing del carrito: tasks Kill Count / Stamina
    // con base del boss x kills (descontando hiscore y solapamiento) y la
    // linea base absorbida en grupos con count tasks.
    const entries: CartEntry[] = nextSuggested.map((ca) => ({
      id: String(ca.wiki_ca_id),
      text: ca.name,
      option: ca.monster,
      content: ca.tier,
      intPrice: Math.round((ca.price ?? 0) * 1_000_000),
      qty: 1,
      type: ca.type,
      kills: ca.kills,
      alsoCompletes: ca.also_completes,
    }));
    const priceGP = computeCartBreakdown(entries, killCounts).totalGP;

    setSuggestedTasks(nextSuggested);
    setTargetTierPts(targetPts);
    setMissingPts(missing);
    setTotalPrice(priceGP / 1_000_000);
  }

  const onTargetChange = (value: string) => {
    if (!hasResult || !value) return;
    const normalized = normalizeTargetTier(value, currentTier);
    setTargetTier(normalized);
    setPackToTier(normalized);
    setPackFromTier((prev) =>
      getTierOrder(prev) > getTierOrder(normalized) ? normalized : prev
    );
    updateSuggestions(normalized, incompleteTasks, completedPts);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rsnValue = rsn.trim();
    if (!rsnValue) return;

    setLoading(true);
    setError(null);

    try {
      const [syncRes, hisRes] = await Promise.all([
        fetch(`/api/ca-tier?${new URLSearchParams({ username: rsnValue }).toString()}`),
        fetch(`/api/hiscores?${new URLSearchParams({ user: rsnValue }).toString()}`),
      ]);

      if (!syncRes.ok) {
        const errData = (await syncRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errData.error ||
            `No se pudo encontrar al jugador '${rsnValue}'. (Status ${syncRes.status})`
        );
      }

      const data = (await syncRes.json()) as WikiData;
      let kills: KillCounts = {};
      if (hisRes.ok) {
        try {
          const hd = (await hisRes.json()) as { kills?: KillCounts };
          kills = hd.kills ?? {};
        } catch {
          /* sin hiscore: precio full */
        }
      }
      setKillCounts(kills);
      const completedIds = new Set(data.combat_achievements ?? []);

      let pts = 0;
      const done: CAData[] = [];
      const pending: CAData[] = [];

      for (const ca of caData) {
        if (completedIds.has(ca.wiki_ca_id)) {
          pts += ca.pts;
          done.push(ca);
        } else {
          pending.push(ca);
        }
      }

      const current = getCurrentTierKey(pts);
      const defaultTarget = getNextTierKey(current);
      let selected = normalizeTargetTier(targetTier, current);
      if (getTierOrder(selected) < getTierOrder(current === "Ninguno" ? "EASY" : current)) {
        selected = getNextTierKey(current);
      }
      if (TiersCA[selected] === undefined) selected = defaultTarget;

      setCompletedTasks(done);
      setIncompleteTasks(pending);
      setCurrentTier(current);
      setTargetTier(selected);
      setCompletedPts(pts);
      updateSuggestions(selected, pending, pts);
      setPackFromTier(current === "Ninguno" ? "EASY" : current);
      setPackToTier(selected);
      setPackOpen(false);

      setSortKey("custom_score");
      setSortDir("desc");
      setMode("suggested");
      setHasResult(true);
    } catch (err) {
      console.error("Error fetching CA tier data:", err);
      setError(
        err instanceof Error ? err.message : "Ocurrió un error inesperado al consultar la API."
      );
    } finally {
      setLoading(false);
    }
  };

  const progressPercent = Math.min(100, Math.round((completedPts / targetTierPts) * 100));

  const filtered = useMemo(() => {
    if (!hasResult) return [];

    const source = mode === "no-do" ? teamTasks : suggestedTasks;

    const list = source.filter((task) => {
      if (tierFilter !== "ALL" && task.tier.toUpperCase() !== tierFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !task.name.toLowerCase().includes(q) &&
          !task.monster.toLowerCase().includes(q) &&
          !task.type.toLowerCase().includes(q) &&
          !task.description.toLowerCase().includes(q) &&
          !task.tier.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      if (sortKey === "tier") {
        return (getTierOrder(a.tier.toUpperCase()) - getTierOrder(b.tier.toUpperCase())) * dir;
      }
      const va = a[sortKey as keyof CAData];
      const vb = b[sortKey as keyof CAData];
      if (typeof va === "number" && typeof vb === "number") {
        return (va - vb) * dir;
      }
      if (sortKey === "price" || sortKey === "custom_score") {
        return (((va as number | null) ?? 0) - ((vb as number | null) ?? 0)) * dir;
      }
      return String(va ?? "").localeCompare(String(vb ?? "")) * dir;
    });
  }, [hasResult, mode, suggestedTasks, tierFilter, search, sortKey, sortDir]);

  const listTotal = mode === "no-do" ? teamTasks.length : suggestedTasks.length;

  // Tier Pack: todas las tareas individuales (no grupales) del rango
  // seleccionado que el jugador todavía no tiene completadas, vendidas como
  // un solo ítem del carrito con su detalle expandible.
  const pack = useMemo(() => {
    if (!hasResult) return null;
    const fromIdx = getTierOrder(packFromTier);
    const toIdx = getTierOrder(packToTier);
    const completedIds = new Set(completedTasks.map((task) => task.wiki_ca_id));
    const tasks = caData
      .filter((ca) => {
        const idx = getTierOrder(ca.tier.trim().toUpperCase());
        return (
          idx >= fromIdx &&
          idx <= toIdx &&
          !teamTaskIds.has(ca.wiki_ca_id) &&
          !completedIds.has(ca.wiki_ca_id)
        );
      })
      .sort((a, b) => {
        const ta = getTierOrder(a.tier.trim().toUpperCase());
        const tb = getTierOrder(b.tier.trim().toUpperCase());
        if (ta !== tb) return ta - tb;
        const boss = (a.monster || "General").localeCompare(b.monster || "General");
        return boss !== 0 ? boss : a.name.localeCompare(b.name);
      });

    if (tasks.length === 0) {
      return {
        details: [] as BundleTaskDetail[],
        taskIds: [] as string[],
        totalGP: 0,
        totalPts: 0,
        tierGroups: [] as Array<{ tier: string; tasks: BundleTaskDetail[] }>,
      };
    }

    const entries: CartEntry[] = tasks.map((ca) => ({
      id: String(ca.wiki_ca_id),
      text: ca.name,
      option: ca.monster,
      content: ca.tier,
      intPrice: Math.round((ca.price ?? 0) * 1_000_000),
      qty: 1,
      type: ca.type,
      kills: ca.kills,
      alsoCompletes: ca.also_completes,
    }));
    const breakdown = computeCartBreakdown(entries, killCounts);
    const pricedById = new Map<string, PricedCartEntry>();
    for (const group of breakdown.groups) {
      for (const task of group.tasks) pricedById.set(task.id, task);
    }
    const details: BundleTaskDetail[] = tasks.map((ca) => {
      const id = String(ca.wiki_ca_id);
      const priced = pricedById.get(id);
      return {
        wikiCaId: ca.wiki_ca_id,
        name: ca.name,
        boss: ca.monster || "General",
        tier: ca.tier,
        pts: ca.pts,
        qty: 1,
        gp: priced ? priced.effGP : Math.round((ca.price ?? 0) * 1_000_000),
        type: ca.type ?? null,
        kills: ca.kills ?? null,
        coveredBy: priced?.coveredBy ?? null,
      };
    });
    const grouped = new Map<string, BundleTaskDetail[]>();
    for (const detail of details) {
      const key = caTierKey(detail.tier) || "OTHER";
      const list = grouped.get(key) ?? [];
      list.push(detail);
      grouped.set(key, list);
    }
    const tierGroups = Array.from(grouped.entries())
      .sort(([a], [b]) => {
        const oa = caTierOrder(a);
        const ob = caTierOrder(b);
        return (oa < 0 ? 99 : oa) - (ob < 0 ? 99 : ob);
      })
      .map(([tier, tierTasks]) => ({ tier, tasks: tierTasks }));

    return {
      details,
      taskIds: details.map((detail) => String(detail.wikiCaId)),
      totalGP: breakdown.totalGP,
      totalPts: tasks.reduce((acc, ca) => acc + ca.pts, 0),
      tierGroups,
    };
  }, [hasResult, packFromTier, packToTier, completedTasks, killCounts]);

  const onPackFromChange = (value: string) => {
    setPackFromTier(value);
    if (getTierOrder(value) > getTierOrder(packToTier)) setPackToTier(value);
  };

  const onPackToChange = (value: string) => {
    setPackToTier(value);
    if (getTierOrder(value) < getTierOrder(packFromTier)) setPackFromTier(value);
  };

  const handleAddPack = () => {
    if (!pack || pack.details.length === 0) return;
    addBundleToCart({
      fromTier: packFromTier,
      toTier: packToTier,
      taskIds: pack.taskIds,
      taskCount: pack.details.length,
      tasks: pack.details,
      totalGP: pack.totalGP,
      rsn: rsn.trim() || null,
    });
    toast(
      <>
        Tier Pack agregado al carrito:{" "}
        <span className="accent">
          {bundleRangeLabel(packFromTier, packToTier)} ·{" "}
          {pack.details.length} tareas
        </span>
      </>
    );
    openCart();
  };

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortDir(key === "price" || key === "pts" ? "desc" : "asc");
    }
  };

  return (
    <>
      <div className="calc-card">
        <div className="card-glow"></div>
        <form onSubmit={handleSubmit} className="calc-form-grid">
          <div className="calc-field">
            <label htmlFor="calc-rsn-input">Nombre de usuario (RSN)</label>
            <div className="input-wrapper">
              <svg
                className="input-icon"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <input
                id="calc-rsn-input"
                name="username"
                type="text"
                value={rsn}
                onChange={(e) => setRsn(e.target.value)}
                placeholder="Ej: Zezima..."
                autoComplete="off"
                required
              />
            </div>
          </div>

          <div className={`calc-field ${hasResult ? "" : "hidden"}`}>
            <label htmlFor="calc-target-tier">Tier Objetivo</label>
            <div className="select-wrapper">
              <select
                id="calc-target-tier"
                value={targetTier}
                onChange={(e) => onTargetChange(e.target.value)}
              >
                {TIER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} disabled={selectDisabled(opt.value)}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <svg
                className="select-icon"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn btn-primary btn-calc" disabled={loading}>
              {loading ? <span className="spinner"></span> : <span>⚡</span>}
              <span>{loading ? "Buscando..." : "Obtener info"}</span>
            </button>
          </div>
        </form>
        <div className="calc-footer-note">
          <span className="note-icon">ℹ️</span>
          <span>Sincronizado automáticamente con los datos oficiales de RuneLite y RuneScape Wiki API.</span>
        </div>
      </div>

      {error && (
        <div className="error-card">
          <div className="error-icon">⚠️</div>
          <div className="error-body">
            <h4>No se pudieron consultar los datos</h4>
            <p>{error}</p>
          </div>
        </div>
      )}

      <div id="ca-calc-results">
        {hasResult && (
          <div className="kpi-grid">
            <div className="kpi-card kpi-card-tier">
              <div className="kpi-header">
                <span className="kpi-label">Current Tier</span>
                <span className="kpi-icon">🏅</span>
              </div>
              <div className="kpi-tier-content">
                <Image
                  className="kpi-tier-image"
                  src={TIER_IMAGES[currentTier] ?? TIER_IMAGES.EASY}
                  alt={`Ghommal hilt de tier ${currentTier}`}
                  width={64}
                  height={64}
                />
                <div className="kpi-value-row">
                  <span className="kpi-value">{currentTier}</span>
                </div>
              </div>
              <span className="kpi-footer-text">Tier actual según puntos completados</span>
            </div>

            <div className="kpi-card kpi-card-target">
              <div className="kpi-header">
                <span className="kpi-label">Puntos Faltantes</span>
                <Image
                  className="kpi-target-hilt"
                  src={TIER_IMAGES[targetTier] ?? TIER_IMAGES.GRANDMASTER}
                  alt={`Ghommal hilt de tier ${targetTier}`}
                  width={44}
                  height={44}
                />
              </div>
              <div className="kpi-value-row">
                <span className="kpi-value highlight-red">{missingPts.toLocaleString()}</span>
                <span className="kpi-subvalue">PTS</span>
              </div>
              <div className="progress-bar-bg">
                <div className="progress-bar-fill" style={{ width: `${progressPercent}%` }}></div>
              </div>
              {missingPts > 0 ? (
                <span className="kpi-missing-warning">
                  ⚠️ Te faltan {missingPts.toLocaleString()} PTS para alcanzar {targetTier}
                </span>
              ) : (
                <span className="kpi-missing-ok">✅ Tier {targetTier} alcanzado</span>
              )}
              <span className="kpi-footer-text">
                {completedPts.toLocaleString()} / {targetTierPts.toLocaleString()} PTS completados
                {suggestedTasks.length > 0 && ` · ${suggestedTasks.length} tareas sugeridas`}
              </span>
            </div>

            <div className="kpi-card">
              <div className="kpi-header">
                <span className="kpi-label">Costo Estimado</span>
                <span className="kpi-icon">💰</span>
              </div>
              <div className="kpi-value-row">
                <span className="kpi-value">{formatPrice(totalPrice)}</span>
              </div>
              <span className="kpi-footer-text">En suministros / servicios recomendados · Kill Count y Stamina: base del boss × kills (con tus kills del hiscore descontadas)</span>
            </div>
          </div>
        )}

        {hasResult && pack && (
          <section className="ca-pack-card">
            <div className="ca-pack-glow" aria-hidden="true" />
            <div className="ca-pack-top">
              <div className="ca-pack-info">
                <span className="ca-pack-kicker">TIER PACK · 1 SOLO ÍTEM EN EL CARRITO</span>
                <h3 className="ca-pack-title">
                  <span>{bundleRangeLabel(packFromTier, packToTier)}</span>
                  <span className="ca-pack-count">{pack.details.length} tareas</span>
                </h3>
                <p className="ca-pack-sub">
                  Todas las tareas individuales de ese rango que aún no tienes
                  completadas (sin grupales). Se agrega como un solo ítem y el
                  detalle completo queda disponible aquí y dentro del carrito.
                </p>
              </div>
              <div className="ca-pack-price">
                <span className="ca-pack-price-label">Precio del pack</span>
                <strong>{formatPrice(pack.totalGP / 1_000_000)}</strong>
                <span className="ca-pack-price-meta">
                  {pack.totalPts.toLocaleString("en-US")} pts · con tus kills del hiscore
                </span>
              </div>
            </div>

            <div className="ca-pack-range">
              <label className="ca-pack-select">
                <span>Desde</span>
                <select
                  value={packFromTier}
                  onChange={(e) => onPackFromChange(e.target.value)}
                >
                  {tierKeys.map((tier) => (
                    <option
                      key={tier}
                      value={tier}
                      disabled={getTierOrder(tier) > getTierOrder(packToTier)}
                    >
                      {TIER_LABELS[tier]}
                    </option>
                  ))}
                </select>
              </label>
              <span className="ca-pack-arrow" aria-hidden="true">
                →
              </span>
              <label className="ca-pack-select">
                <span>Hasta</span>
                <select
                  value={packToTier}
                  onChange={(e) => onPackToChange(e.target.value)}
                >
                  {tierKeys.map((tier) => (
                    <option
                      key={tier}
                      value={tier}
                      disabled={getTierOrder(tier) < getTierOrder(packFromTier)}
                    >
                      {TIER_LABELS[tier]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="ca-pack-actions">
                <button
                  type="button"
                  className="btn btn-primary ca-pack-add"
                  onClick={handleAddPack}
                  disabled={pack.details.length === 0}
                >
                  <span>
                    {pack.details.length === 0
                      ? "No hay tareas disponibles"
                      : "Agregar Tier Pack al carrito"}
                  </span>
                  {pack.details.length > 0 && <span aria-hidden="true">→</span>}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary ca-pack-detail-btn"
                  onClick={() => setPackOpen((value) => !value)}
                  aria-expanded={packOpen}
                  disabled={pack.details.length === 0}
                >
                  <span>
                    {packOpen
                      ? "Ocultar detalle"
                      : `Ver las ${pack.details.length} tareas`}
                  </span>
                  <span aria-hidden="true">{packOpen ? "↑" : "↓"}</span>
                </button>
              </div>
            </div>

            {packOpen && pack.details.length > 0 && (
              <div className="ca-pack-detail">
                {pack.tierGroups.map(({ tier, tasks }) => (
                  <div className="ca-pack-tier" key={tier}>
                    <div className="ca-pack-tier-head">
                      <span className={`tier-pill ${tier.toLowerCase()}`}>
                        <span className="dot"></span>
                        {TIER_LABELS[tier as keyof typeof TIER_LABELS] ?? tier}
                      </span>
                      <span>{tasks.length} tareas</span>
                    </div>
                    <ul className="ca-pack-task-list">
                      {tasks.map((task, idx) => (
                        <li key={`${task.wikiCaId}-${idx}`}>
                          <span className="ca-pack-task-name">{task.name}</span>
                          <span className="ca-pack-task-boss">{task.boss}</span>
                          <span className="ca-pack-task-pts">+{task.pts}</span>
                          {task.coveredBy && (
                            <span className="ca-pack-task-tag">
                              incl. with {task.coveredBy}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {hasResult && (
          <section className="results-section">
            <div className="toolbar-card">
              <div className="toolbar-top">
                <div className="table-search-input">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar por tarea, boss o descripción..."
                  />
                </div>

                <div className="mode-tabs">
                  <button
                    type="button"
                    className={`mode-tab ${mode === "suggested" ? "active" : ""}`}
                    onClick={() => setMode("suggested")}
                  >
                    Sugeridas
                  </button>
                  <button
                    type="button"
                    className={`mode-tab ${mode === "no-do" ? "active" : ""}`}
                    onClick={() => setMode("no-do")}
                  >
                    No hago
                  </button>
                </div>
              </div>

              <div className="tier-filters">
                {TIER_PILLS.map((pill) => (
                  <button
                    key={pill.key}
                    className={`tier-pill-btn ${pill.key.toLowerCase()} ${tierFilter === pill.key ? "active" : ""}`}
                    data-tier={pill.key}
                    onClick={() => setTierFilter(pill.key)}
                  >
                    {pill.key !== "ALL" && <span className="dot"></span>}
                    {pill.label}
                  </button>
                ))}
              </div>

              <div className="counter-bar">
                <span>
                  Mostrando <strong>{filtered.length.toLocaleString()}</strong> de{" "}
                  <strong>{listTotal.toLocaleString()}</strong> tareas
                </span>
              </div>
            </div>

            <div className="table-card">
              <div className="table-wrapper">
                <table className="ca-table">
                  <thead>
                    <tr>
                      {SORTABLE_COLS.map((col) => (
                        <th
                          key={col.cls}
                          className={`${col.cls} ${col.key ? "sortable" : ""} ${col.key && sortKey === col.key ? sortDir : ""}`}
                          data-key={col.key ?? undefined}
                          onClick={col.key ? () => handleSort(col.key) : undefined}
                        >
                          <span>{col.label}</span>
                          {col.key && <span className="sort-icon"></span>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((ca) => {
                      const tierClass = ca.tier.toLowerCase();
                      const rowPrice = rowPriceOf(ca);
                      return (
                        <tr key={ca.wiki_ca_id}>
                          <td className="col-task">
                            <div className="task-cell">
                              <span className="task-name">{ca.name}</span>
                            </div>
                          </td>
                          <td className="col-boss">
                            <span className="boss-pill">{ca.monster || "General"}</span>
                          </td>
                          <td className="col-pts">
                            <span className="pts-badge">+{ca.pts}</span>
                          </td>
                          <td className="col-tier">
                            <span className={`tier-pill ${tierClass}`}>
                              <span className="dot"></span>
                              {ca.tier}
                            </span>
                          </td>
                          <td className="col-desc">
                            <p className="desc-text">{ca.description}</p>
                          </td>
                          <td className="col-price">
                            {mode === "no-do" || rowPrice == null ? (
                              <span className="price-pill no-price">—</span>
                            ) : (
                              <span
                                className={`price-pill ${rowPrice > 0 ? "has-price" : "free"}`}
                                title={
                                  dynamicOf(ca) != null
                                    ? "Base del boss x kills (con tus kills del hiscore)"
                                    : undefined
                                }
                              >
                                {formatPrice(rowPrice)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className={`empty-state ${filtered.length === 0 ? "" : "hidden"}`}>
                <div className="empty-icon">🔍</div>
                <h3>No se encontraron tareas</h3>
                <p>No hay logros que coincidan con la búsqueda o filtro seleccionado.</p>
              </div>
            </div>
          </section>
        )}

        {!hasResult && (
          <div className="placeholder-card">
            <div className="placeholder-icon">🛡️</div>
            <h3>Consulta tu progreso de Combat Achievements</h3>
            <p>
              Escribe tu usuario arriba y haz clic en <strong>Calcular Tareas</strong> para ver tu
              informe detallado de progreso, faltantes y costo estimado.
            </p>
          </div>
        )}
      </div>
    </>
  );
}
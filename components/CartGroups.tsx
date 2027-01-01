"use client";

import { useState } from "react";
import Link from "next/link";
import { useShop } from "@/components/ShopProvider";
import {
  formatCurrency,
  formatMoneyWithCode,
  getRatePerMillion,
} from "@/lib/exchange";
import { countTaskLabel, groupTotalGP, isDynamicCountTask, type PricedCartEntry } from "@/lib/pricing";
import {
  bundleRangeLabel,
  caTierKey,
  caTierLabel,
  caTierOrder,
  type BundleTaskDetail,
} from "@/lib/ca-bundles";

interface CartGroupsProps {
  detailed?: boolean;
}

const GROUP_PREVIEW = 6;

function groupBundleTasksByTier(
  tasks: BundleTaskDetail[]
): Array<{ tier: string; tasks: BundleTaskDetail[] }> {
  const map = new Map<string, BundleTaskDetail[]>();
  for (const task of tasks) {
    const key = caTierKey(task.tier) || "OTHER";
    const list = map.get(key) ?? [];
    list.push(task);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => {
      const oa = caTierOrder(a);
      const ob = caTierOrder(b);
      return (oa < 0 ? 99 : oa) - (ob < 0 ? 99 : ob);
    })
    .map(([tier, tierTasks]) => ({ tier, tasks: tierTasks }));
}

/**
 * Renderiza el carrito agrupado por boss: una sola tarjeta por grupo,
 * con filas compactas para la tarifa base (si aplica) y cada task.
 * Las tasks Kill Count muestran su precio dinamico (base x kills faltantes)
 * descontando las kills del hiscore del cliente cuando hay RSN.
 * Los Tier Packs se muestran como un solo item con detalle expandible.
 * `detailed` agranda un poco las filas para la pagina /cart.
 */
export default function CartGroups({ detailed = false }: CartGroupsProps) {
  const { cartGroups, removeFromCart, updateQty, currency, liveRates, rsn } = useShop();
  const [openBundles, setOpenBundles] = useState<Set<string>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const priceTitle =
    currency === "GP"
      ? undefined
      : `1M OSRS GP = ${formatMoneyWithCode(
          getRatePerMillion(currency, liveRates).rate,
          currency
        )}`;

  const hasUnlookedKc = cartGroups.some((g) =>
    g.tasks.some((t) => isDynamicCountTask(t) && g.baseGP > 0)
  );

  const metaOf = (g: { isGear: boolean; baseGP: number }, e: PricedCartEntry): string | null => {
    if (e.coveredBy) return `included with ${e.coveredBy}`;
    if (g.isGear) return e.note ? e.note : null;
    if (isDynamicCountTask(e)) {
      const parts = [`${countTaskLabel(e)} · ${e.kills} kills`];
      if (e.type !== "Stamina" && e.type !== "Speed" && g.baseGP > 0 && rsn) {
        parts.push(`you have ${e.ownedKills ?? 0}`);
        if ((e.killsNeeded ?? e.kills ?? 0) < (e.kills ?? 0)) {
          parts.push(`${e.killsNeeded} needed`);
        }
      }
      return parts.join(" · ");
    }
    return [e.content, e.note].filter(Boolean).join(" · ") || null;
  };

  const toggleBundle = (id: string) => {
    setOpenBundles((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className={`cart-groups-list${detailed ? " detailed" : ""}`}>
      {hasUnlookedKc && !rsn && (
        <div className="cart-rsn-tip">
          <span>💡</span>
          <span>
            Add your RSN on{" "}
            <Link href="/combat-achievements" className="cart-rsn-link">
              Combat Achievements
            </Link>{" "}
            to discount the kills you already have on Kill Count tasks.
          </span>
        </div>
      )}
      {cartGroups.map((g) => {
        const expanded = expandedGroups.has(g.key);
        const visibleTasks =
          expanded || g.tasks.length <= GROUP_PREVIEW
            ? g.tasks
            : g.tasks.slice(0, GROUP_PREVIEW);
        const hiddenTasks = g.tasks.length - visibleTasks.length;

        return (
          <div className="cart-group" key={g.key}>
            <div className="cart-group-head">
              <span className="cart-group-title">{g.key}</span>
              <span className="cart-group-total" title={priceTitle}>
                {formatCurrency(groupTotalGP(g), currency, liveRates)}
              </span>
            </div>

            {g.chargeBase && g.baseGP > 0 && (
              <div className="cart-row cart-row-base">
                <span className="cart-row-text">Kill / run base</span>
                <span className="cart-row-price" title={priceTitle}>
                  {formatCurrency(g.baseGP, currency, liveRates)}
                </span>
              </div>
            )}

            {visibleTasks.map((e) => {
              if (e.bundle) {
                const bundle = e.bundle;
                const open = openBundles.has(e.id);
                const tierGroups = groupBundleTasksByTier(bundle.tasks);
                return (
                  <div className="cart-row cart-bundle-row" key={e.id}>
                    <div className="cart-bundle-head">
                      <div className="cart-row-main">
                        <div className="cart-bundle-title-row">
                          <span className="cart-bundle-badge">TIER PACK</span>
                          <span className="cart-row-text cart-bundle-title">
                            {bundleRangeLabel(bundle.fromTier, bundle.toTier)}
                          </span>
                          <span className="cart-row-qty">{bundle.taskCount} tasks</span>
                        </div>
                        <div className="cart-row-meta">
                          One cart item{bundle.rsn ? ` · RSN ${bundle.rsn}` : ""}
                        </div>
                      </div>
                      <div className="cart-row-right">
                        <span className="cart-row-price" title={priceTitle}>
                          {formatCurrency(e.effGP * e.qty, currency, liveRates)}
                        </span>
                        <button
                          className="cart-row-remove"
                          onClick={() => removeFromCart(e.id)}
                          aria-label={`Remove tier pack ${bundleRangeLabel(
                            bundle.fromTier,
                            bundle.toTier
                          )}`}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="cart-bundle-toggle"
                      onClick={() => toggleBundle(e.id)}
                      aria-expanded={open}
                    >
                      <span>
                        {open
                          ? "Hide tasks"
                          : `View all ${bundle.taskCount} tasks`}
                      </span>
                      <span aria-hidden="true">{open ? "↑" : "↓"}</span>
                    </button>
                    {open && (
                      <div className="cart-bundle-detail">
                        {tierGroups.map(({ tier, tasks }) => (
                          <div className="cart-bundle-tier" key={tier}>
                            <div className="cart-bundle-tier-head">
                              <span>{caTierLabel(tier)}</span>
                              <span>{tasks.length} tasks</span>
                            </div>
                            <ul className="cart-bundle-tasks">
                              {tasks.map((task, idx) => (
                                <li key={`${task.wikiCaId}-${idx}`}>
                                  <span className="cart-bundle-task-name">
                                    {task.name}
                                  </span>
                                  <span className="cart-bundle-task-boss">
                                    {task.boss}
                                  </span>
                                  <span className="cart-bundle-task-pts">
                                    +{task.pts}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              const meta = metaOf(g, e);
              return (
                <div className="cart-row" key={e.id}>
                  <div className="cart-row-main">
                    <div className="cart-row-text">
                      {g.isGear ? e.text : `+ ${e.text}`}
                      {e.qty > 1 && <span className="cart-row-qty">×{e.qty}</span>}
                    </div>
                    {meta && <div className="cart-row-meta">{meta}</div>}
                  </div>
                  <div className="cart-row-right">
                    {g.isGear && (
                      <div className="qty-control qty-control-sm">
                        <button onClick={() => updateQty(e.id, -1)} aria-label="Decrease quantity">
                          −
                        </button>
                        <span>{e.qty}</span>
                        <button onClick={() => updateQty(e.id, 1)} aria-label="Increase quantity">
                          +
                        </button>
                      </div>
                    )}
                    {e.coveredBy ? (
                      <span className="cart-row-price cart-row-incl">Incl.</span>
                    ) : (
                      <span className="cart-row-price" title={priceTitle}>
                        {formatCurrency(e.effGP * e.qty, currency, liveRates)}
                      </span>
                    )}
                    <button
                      className="cart-row-remove"
                      onClick={() => removeFromCart(e.id)}
                      aria-label={`Remove ${e.text}`}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}

            {g.tasks.length > GROUP_PREVIEW && (
              <button
                type="button"
                className="cart-group-more"
                onClick={() => toggleGroup(g.key)}
                aria-expanded={expanded}
              >
                {expanded
                  ? "Show fewer"
                  : `Show ${hiddenTasks} more ${
                      hiddenTasks === 1 ? "task" : "tasks"
                    }`}
                <span aria-hidden="true">{expanded ? "↑" : "↓"}</span>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

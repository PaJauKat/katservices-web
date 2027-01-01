"use client";

import { useState } from "react";
import {
  bundleRangeLabel,
  caTierKey,
  caTierLabel,
  caTierOrder,
  decodeBundleMeta,
  type BundleTaskDetail,
  type OrderBundleMeta,
} from "@/lib/ca-bundles";
import { formatGP } from "@/lib/review-types";

export interface OrderListItem {
  name: string;
  meta?: string | null;
  qty: number;
  lineGP?: number | null;
}

interface OrderItemsListProps {
  items: OrderListItem[];
  variant: "account" | "order" | "admin";
  collapseAfter?: number;
}

const DEFAULT_COLLAPSE: Record<OrderItemsListProps["variant"], number> = {
  account: 6,
  order: 10,
  admin: 12,
};

const VARIANT_CLASSES = {
  account: {
    wrapper: "account-order-items order-items-view",
    row: "account-order-item",
    bullet: "account-order-item-bullet",
    main: "account-order-item-main",
    name: "account-order-item-name",
    meta: "account-order-item-meta",
    qty: "account-order-item-qty",
    price: "account-order-item-price",
    unit: true,
  },
  admin: {
    wrapper: "admin-items order-items-view",
    row: "admin-item-row",
    bullet: "",
    main: "admin-item-main",
    name: "admin-item-name",
    meta: "admin-item-meta",
    qty: "admin-item-qty",
    price: "admin-item-price",
    unit: false,
  },
  order: {
    wrapper: "order-page-items order-items-view",
    row: "order-item-row",
    bullet: "order-item-bullet",
    main: "order-item-main",
    name: "order-item-name",
    meta: "order-item-meta",
    qty: "order-item-qty",
    price: "order-item-price",
    unit: true,
  },
} as const;

function groupByTier(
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

export default function OrderItemsList({
  items,
  variant,
  collapseAfter,
}: OrderItemsListProps) {
  const cls = VARIANT_CLASSES[variant];
  const limit = collapseAfter ?? DEFAULT_COLLAPSE[variant];
  const [showAll, setShowAll] = useState(false);
  const [openBundles, setOpenBundles] = useState<Set<number>>(new Set());
  const isAdmin = variant === "admin";

  const entries = items.map((item, idx) => ({
    item,
    idx,
    bundle: decodeBundleMeta(item.meta),
  }));

  const regularTotal = entries.filter((entry) => !entry.bundle).length;
  const hiddenCount = Math.max(0, regularTotal - limit);

  let regularSeen = 0;
  const visible = entries.filter((entry) => {
    if (entry.bundle || showAll) return true;
    regularSeen += 1;
    return regularSeen <= limit;
  });

  const toggleBundle = (idx: number) => {
    setOpenBundles((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div className={cls.wrapper}>
      {visible.map(({ item, idx, bundle }) => {
        if (bundle) {
          return (
            <BundleOrderRow
              key={`bundle-${idx}`}
              item={item}
              bundle={bundle}
              idx={idx}
              open={openBundles.has(idx)}
              onToggle={() => toggleBundle(idx)}
              cls={cls}
              isAdmin={isAdmin}
            />
          );
        }
        return (
          <div className={cls.row} key={`${item.name}-${idx}`}>
            {cls.bullet && <span className={cls.bullet} aria-hidden="true" />}
            <div className={cls.main}>
              <span className={cls.name}>{item.name}</span>
              {item.meta && <span className={cls.meta}>{item.meta}</span>}
            </div>
            <span className={cls.qty}>×{item.qty}</span>
            <span className={cls.price}>
              {formatGP(item.lineGP ?? 0)}
              {cls.unit && <span className="unit">GP</span>}
              {!cls.unit && " GP"}
            </span>
          </div>
        );
      })}

      {hiddenCount > 0 && (
        <button
          type="button"
          className="order-items-more"
          onClick={() => setShowAll((value) => !value)}
          aria-expanded={showAll}
        >
          {showAll
            ? isAdmin
              ? "Ver menos"
              : "Show fewer"
            : isAdmin
              ? `Ver los ${regularTotal} ítems`
              : `Show all ${regularTotal} items`}
          <span aria-hidden="true">{showAll ? "↑" : "↓"}</span>
        </button>
      )}
    </div>
  );
}

function BundleOrderRow({
  item,
  bundle,
  idx,
  open,
  onToggle,
  cls,
  isAdmin,
}: {
  item: OrderListItem;
  bundle: OrderBundleMeta;
  idx: number;
  open: boolean;
  onToggle: () => void;
  cls: (typeof VARIANT_CLASSES)[keyof typeof VARIANT_CLASSES];
  isAdmin: boolean;
}) {
  const tierGroups = groupByTier(bundle.tasks);
  const range = bundleRangeLabel(bundle.fromTier, bundle.toTier);
  return (
    <>
      <div className={`${cls.row} order-bundle-item`}>
        {cls.bullet && <span className={cls.bullet} aria-hidden="true" />}
        <div className={cls.main}>
          <div className="order-bundle-line">
            <span className="order-bundle-badge">TIER PACK</span>
            <span className={cls.name}>{range}</span>
            <span className={cls.qty}>{bundle.taskCount} tasks</span>
          </div>
          <span className={cls.meta}>
            {isAdmin
              ? `${bundle.taskCount} tareas · 1 ítem en la orden${
                  bundle.rsn ? ` · RSN ${bundle.rsn}` : ""
                }`
              : `One cart item · ${bundle.taskCount} tasks${
                  bundle.rsn ? ` · RSN ${bundle.rsn}` : ""
                }`}
          </span>
          <button
            type="button"
            className="order-bundle-toggle"
            onClick={onToggle}
            aria-expanded={open}
          >
            {open
              ? isAdmin
                ? "Ocultar tareas"
                : "Hide tasks"
              : isAdmin
                ? `Ver las ${bundle.taskCount} tareas`
                : `View all ${bundle.taskCount} tasks`}
            <span aria-hidden="true">{open ? "↑" : "↓"}</span>
          </button>
        </div>
        <span className={cls.price}>
          {formatGP(item.lineGP ?? bundle.totalGP)}
          {cls.unit && <span className="unit">GP</span>}
          {!cls.unit && " GP"}
        </span>
      </div>
      {open && (
        <div className="order-bundle-detail" key={`detail-${idx}`}>
          <div className="order-bundle-detail-head">
            <span>
              {bundle.taskCount} {isAdmin ? "tareas incluidas" : "tasks included"}
            </span>
            <span>{range}</span>
          </div>
          {tierGroups.map(({ tier, tasks }) => (
            <div className="order-bundle-tier" key={tier}>
              <div className="order-bundle-tier-head">
                <span>{caTierLabel(tier)}</span>
                <span>{tasks.length}</span>
              </div>
              <ul className="order-bundle-task-list">
                {tasks.map((task, taskIdx) => (
                  <li className="order-bundle-task" key={`${task.wikiCaId}-${taskIdx}`}>
                    <span className="order-bundle-task-name">{task.name}</span>
                    <span className="order-bundle-task-boss">{task.boss}</span>
                    <span className="order-bundle-task-pts">+{task.pts}</span>
                    {task.coveredBy && (
                      <span className="order-bundle-task-tag">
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
    </>
  );
}

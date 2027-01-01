import caPluginMapRaw from "@/data/ca-plugin-map.json";
import {
  collectOrderExport,
  type OrderExportPack,
} from "@/lib/order-export";
import type { OrderRecord } from "@/lib/review-types";

/**
 * Export helpers for the Tasks Tracker RuneLite plugin:
 * https://github.com/osrs-reldo/tasks-tracker-plugin
 *
 * Two native import formats are produced from the same resolved task list:
 *
 *  - Custom Route (recommended): `Import -> Custom Route` in the plugin.
 *    Non-destructive, grouped by boss (alphabetical) and ordered inside each
 *    boss by the CA tier calculator preference (`custom_score` descending),
 *    which activates Route Mode. Route items reference the plugin's
 *    `ITask.getTaskId()` = cache `structId`.
 *  - Task Data: `Import -> Task Data` in the plugin. Marks the order's tasks
 *    as tracked/todo without clearing existing completions or ignores.
 *    Its `tasks` map keys are `ITask.getIntParam("id")` = CA varbit index /
 *    `wiki_ca_id`, NOT the cache `structId` (the plugin's importer indexes
 *    tasks by that param).
 *
 * The store keys tasks by `wiki_ca_id`. `data/ca-plugin-map.json` maps
 * `wiki_ca_id` -> cache `structId` for route exports and is generated from the
 * same cache + task-json-store the plugin consumes via
 * `npm run ca:sync-plugin-map`.
 */

interface CaPluginMapFile {
  schema: string;
  tasks: Record<string, number>;
}

const caPluginMap = caPluginMapRaw as unknown as CaPluginMapFile;

/**
 * The plugin's `loadReldoSave` keeps the OLDER completion timestamp (and `0`
 * also wins). Sending a timestamp far in the future therefore leaves existing
 * completed AND incomplete tasks untouched while `todo` still marks them as
 * tracked. Any value above current epoch millis works; keep it JSON-safe.
 */
const PRESERVE_COMPLETED = Number.MAX_SAFE_INTEGER;

export const TASKS_TRACKER_TASK_TYPE = "COMBAT";

export interface TasksTrackerRouteItem {
  taskId: number;
}

export interface TasksTrackerRouteSection {
  id: string;
  name: string;
  items: TasksTrackerRouteItem[];
}

export interface TasksTrackerRoute {
  id: string;
  name: string;
  taskType: "COMBAT";
  author: string;
  description: string;
  sections: TasksTrackerRouteSection[];
}

export interface TasksTrackerTaskSave {
  completed: number;
  todo: number;
  ignored: number;
  order: number;
  notes: string;
  lastUpdated: number;
}

export interface TasksTrackerTaskData {
  taskTypeName: "COMBAT";
  version: number;
  rsn: string;
  tasks: Record<string, TasksTrackerTaskSave>;
}

export interface TasksTrackerUnresolvedTask {
  name: string;
  wikiCaId: number | null;
}

export interface TasksTrackerExport {
  /** Unique CA tasks in the order (resolved + unresolved). */
  taskCount: number;
  mappedCount: number;
  unresolvedCount: number;
  duplicateCount: number;
  unresolved: TasksTrackerUnresolvedTask[];
  route: TasksTrackerRoute | null;
  taskData: TasksTrackerTaskData | null;
}

interface ResolvedPluginTask {
  structId: number;
  wikiCaId: number;
  name: string;
  boss: string;
  tier: string | null;
  /** CA tier calculator preference (higher = more preferred). */
  customScore: number;
}

interface CollectedPluginTasks {
  tasks: ResolvedPluginTask[];
  unresolved: TasksTrackerUnresolvedTask[];
  duplicateCount: number;
  packs: OrderExportPack[];
}

function structIdForWikiCaId(wikiCaId: unknown): number | null {
  if (typeof wikiCaId !== "number" || !Number.isInteger(wikiCaId) || wikiCaId < 0) {
    return null;
  }
  const structId = caPluginMap.tasks[String(wikiCaId)];
  return typeof structId === "number" && Number.isInteger(structId) && structId > 0
    ? structId
    : null;
}

function collectPluginTasks(order: OrderRecord): CollectedPluginTasks {
  const { packs, tasks } = collectOrderExport(order);
  const mappedById = new Map<number, ResolvedPluginTask>();
  const unresolvedByKey = new Map<string, TasksTrackerUnresolvedTask>();
  let duplicateCount = 0;

  for (const task of tasks) {
    const structId = structIdForWikiCaId(task.wikiCaId);
    if (structId == null) {
      const key =
        task.wikiCaId != null ? `wiki:${task.wikiCaId}` : `name:${task.name}`;
      if (!unresolvedByKey.has(key)) {
        unresolvedByKey.set(key, {
          name: task.name,
          wikiCaId: task.wikiCaId,
        });
      }
      continue;
    }

    if (mappedById.has(structId)) {
      duplicateCount++;
      continue;
    }
    mappedById.set(structId, {
      structId,
      wikiCaId: task.wikiCaId as number,
      name: task.name,
      boss: task.boss?.trim() || "General",
      tier: task.tier,
      customScore:
        typeof task.customScore === "number" && Number.isFinite(task.customScore)
          ? task.customScore
          : 0,
    });
  }

  // Group by boss (alphabetical) and, inside each boss, follow the same
  // preference order as the CA tier calculator: custom_score descending.
  // Ties fall back to wiki_ca_id ascending (the catalog's source order, which
  // is how the calculator keeps them stable).
  const sortedTasks = Array.from(mappedById.values()).sort((a, b) => {
    const bossCmp = a.boss.localeCompare(b.boss, "en", { sensitivity: "base" });
    if (bossCmp !== 0) return bossCmp;
    if (b.customScore !== a.customScore) return b.customScore - a.customScore;
    return a.wikiCaId - b.wikiCaId;
  });

  return {
    tasks: sortedTasks,
    unresolved: Array.from(unresolvedByKey.values()),
    duplicateCount,
    packs,
  };
}

function routeIdForOrder(orderId: string): string {
  return `katservices-${orderId.toLowerCase()}`;
}

function bossSlug(value: string): string {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "other";
}

function buildRoute(
  order: OrderRecord,
  collected: CollectedPluginTasks
): TasksTrackerRoute {
  const routeId = routeIdForOrder(order.id);
  // collected.tasks is already sorted by boss and preference; Map preserves
  // that order, so sections come out alphabetically by boss.
  const groups = new Map<string, ResolvedPluginTask[]>();
  for (const task of collected.tasks) {
    const group = groups.get(task.boss);
    if (group) {
      group.push(task);
    } else {
      groups.set(task.boss, [task]);
    }
  }

  const usedSectionIds = new Set<string>();
  const sections: TasksTrackerRouteSection[] = Array.from(
    groups.entries()
  ).map(([boss, tasks], index) => {
    const baseId = `${routeId}-${bossSlug(boss)}`;
    let id = baseId;
    if (usedSectionIds.has(id)) id = `${baseId}-${index + 1}`;
    usedSectionIds.add(id);
    return {
      id,
      name: `${boss} (${tasks.length})`,
      items: tasks.map((task) => ({ taskId: task.structId })),
    };
  });

  const rsn = collected.packs.find((pack) => pack.rsn)?.rsn ?? null;
  const descriptionParts = [
    `Order ${order.id}`,
    `${collected.tasks.length} CA task${collected.tasks.length === 1 ? "" : "s"}`,
  ];
  if (collected.packs.length > 0) {
    descriptionParts.push(
      collected.packs.map((pack) => pack.label).join(", ")
    );
  }
  if (rsn) descriptionParts.push(`RSN ${rsn}`);
  if (collected.unresolved.length > 0) {
    descriptionParts.push(
      `${collected.unresolved.length} task${collected.unresolved.length === 1 ? "" : "s"} without a plugin ID`
    );
  }

  return {
    id: routeId,
    name: `KatServices ${order.id}`,
    taskType: TASKS_TRACKER_TASK_TYPE,
    author: "KatServices",
    description: descriptionParts.join(" · ").slice(0, 1000),
    sections,
  };
}

function buildTaskData(
  collected: CollectedPluginTasks,
  nowMs: number
): TasksTrackerTaskData {
  const rsn = collected.packs.find((pack) => pack.rsn)?.rsn ?? "";
  const tasks: Record<string, TasksTrackerTaskSave> = {};

  collected.tasks.forEach((task, index) => {
    // TasksTrackerPlugin.importTaskDataJson() builds `tasksById` using
    // task.getIntParam("id") (the CA varbit index == wiki_ca_id), unlike
    // routes which use getTaskId() (structId).
    tasks[String(task.wikiCaId)] = {
      completed: PRESERVE_COMPLETED,
      todo: nowMs,
      ignored: 0,
      order: index + 1,
      notes: "",
      lastUpdated: nowMs,
    };
  });

  return {
    taskTypeName: TASKS_TRACKER_TASK_TYPE,
    version: 1,
    rsn,
    tasks,
  };
}

export function buildTasksTrackerExport(
  order: OrderRecord,
  nowMs: number = Date.now()
): TasksTrackerExport {
  const collected = collectPluginTasks(order);
  const taskCount = collected.tasks.length + collected.unresolved.length;

  if (collected.tasks.length === 0) {
    return {
      taskCount,
      mappedCount: 0,
      unresolvedCount: collected.unresolved.length,
      duplicateCount: collected.duplicateCount,
      unresolved: collected.unresolved,
      route: null,
      taskData: null,
    };
  }

  return {
    taskCount,
    mappedCount: collected.tasks.length,
    unresolvedCount: collected.unresolved.length,
    duplicateCount: collected.duplicateCount,
    unresolved: collected.unresolved,
    route: buildRoute(order, collected),
    taskData: buildTaskData(collected, nowMs),
  };
}

export interface TasksTrackerExportSummary {
  taskCount: number;
  mappedCount: number;
  unresolvedCount: number;
}

/** Lightweight summary for rendering the admin dashboard without building JSON. */
export function summarizeTasksTrackerExport(
  order: OrderRecord
): TasksTrackerExportSummary {
  const collected = collectPluginTasks(order);
  return {
    taskCount: collected.tasks.length + collected.unresolved.length,
    mappedCount: collected.tasks.length,
    unresolvedCount: collected.unresolved.length,
  };
}

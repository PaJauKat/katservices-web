#!/usr/bin/env node
/**
 * Regenerates data/ca-plugin-map.json.
 *
 * The Tasks Tracker RuneLite plugin identifies Combat Achievement tasks by
 * their OSRS cache `structId` (not by the OSRS Wiki `wiki_ca_id` used by the
 * store). This script resolves wikiCaId -> structId from the same two public
 * sources the plugin uses, so the app never has to hit the network or depend
 * on stale hand-written IDs at runtime:
 *
 *   1. abextm/osrs-cache (2.flatcache): enum 3981..3986 list the CA task
 *      struct IDs by tier; each struct has params 1306 (wiki CA id) and
 *      1308 (name).
 *   2. osrs-reldo/task-json-store (tasks/COMBAT.min.json): the exact set of
 *      struct IDs the current plugin knows about.
 *
 * Usage:
 *   npm run ca:sync-plugin-map
 *
 * Run it whenever new Combat Achievements are released (after the plugin
 * store has been updated). The script validates the result against
 * data/final_data.json and prints any task that is still missing.
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCacheProvider, Struct, Enum } from "@abextm/cache2";
import { NodeFSFileProvider } from "@abextm/cache2/node";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FINAL_DATA_PATH = path.join(ROOT, "data", "final_data.json");
const OUTPUT_PATH = path.join(ROOT, "data", "ca-plugin-map.json");

const CACHE_URL =
  "https://raw.githubusercontent.com/abextm/osrs-cache/master/2.flatcache";
const PLUGIN_TASKS_URL =
  "https://raw.githubusercontent.com/osrs-reldo/task-json-store/refs/heads/main/tasks/COMBAT.min.json";

/** Difficulty enums in task-json-store's cache scraper, easy -> grandmaster. */
const TIER_ENUMS = [3981, 3982, 3983, 3984, 3985, 3986];

/** OSRS cache struct params for Combat Achievements. */
const PARAM_CA_VARBIT_INDEX = 1306; // equals the wiki's data-ca-task-id
const PARAM_CA_NAME = 1308;

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  return res.json();
}

async function downloadFile(url, destination) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  await writeFile(destination, new Uint8Array(await res.arrayBuffer()));
}

async function main() {
  const [pluginTasks, finalData] = await Promise.all([
    fetchJson(PLUGIN_TASKS_URL),
    readFile(FINAL_DATA_PATH, "utf8").then(JSON.parse),
  ]);

  if (!Array.isArray(pluginTasks)) {
    throw new Error("Unexpected COMBAT.min.json: expected an array.");
  }

  const pluginStructIds = new Set(
    pluginTasks
      .map((task) => task?.structId)
      .filter((id) => Number.isInteger(id) && id > 0)
  );

  const cacheDir = await mkdtemp(path.join(tmpdir(), "katservices-ca-cache-"));
  try {
    await downloadFile(CACHE_URL, path.join(cacheDir, "2.flatcache"));
    const provider = new FlatCacheProvider(new NodeFSFileProvider(cacheDir));

    const wikiToStruct = new Map();
    const names = new Map();
    const skippedStructIds = [];

    for (const enumId of TIER_ENUMS) {
      const enumComposition = await Enum.load(provider, enumId);
      const entries = [...enumComposition.map.entries()].sort(
        ([a], [b]) => a - b
      );
      for (const [, structId] of entries) {
        if (!Number.isInteger(structId) || structId <= 0) continue;
        if (!pluginStructIds.has(structId)) {
          skippedStructIds.push(structId);
          continue;
        }
        const struct = await Struct.load(provider, structId);
        const wikiCaId = struct.params.get(PARAM_CA_VARBIT_INDEX);
        const name = struct.params.get(PARAM_CA_NAME);
        if (!Number.isInteger(wikiCaId) || wikiCaId < 0) continue;
        wikiToStruct.set(wikiCaId, structId);
        if (typeof name === "string") names.set(wikiCaId, name);
      }
    }

    // Validate names against the wiki-sourced catalog used by the store.
    const finalById = new Map(finalData.map((task) => [task.wiki_ca_id, task]));
    const mismatches = [];
    const missingInMap = [];
    for (const [wikiCaId, structId] of wikiToStruct) {
      const finalTask = finalById.get(wikiCaId);
      if (!finalTask) continue;
      const cacheName = names.get(wikiCaId);
      if (
        cacheName &&
        cacheName.trim().toLowerCase() !== finalTask.name.trim().toLowerCase()
      ) {
        mismatches.push({ wikiCaId, structId, final: finalTask.name, cache: cacheName });
      }
    }
    for (const finalTask of finalData) {
      if (!wikiToStruct.has(finalTask.wiki_ca_id)) {
        missingInMap.push({ wikiCaId: finalTask.wiki_ca_id, name: finalTask.name });
      }
    }

    const sortedEntries = [...wikiToStruct.entries()].sort(
      ([a], [b]) => a - b
    );
    const tasksObject = Object.fromEntries(
      sortedEntries.map(([wikiCaId, structId]) => [String(wikiCaId), structId])
    );

    const output = {
      schema: "katservices.ca-plugin-map.v1",
      generatedAt: new Date().toISOString(),
      sources: {
        cache: CACHE_URL,
        pluginTasks: PLUGIN_TASKS_URL,
      },
      tasks: tasksObject,
    };
    await writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, "utf8");

    console.log(`Wrote ${OUTPUT_PATH}`);
    console.log(`  mapped tasks: ${sortedEntries.length}`);
    console.log(`  plugin structIds skipped (not in cache enums): ${skippedStructIds.length}`);
    if (mismatches.length > 0) {
      console.warn(`  name mismatches: ${mismatches.length}`);
      for (const item of mismatches.slice(0, 20)) {
        console.warn(
          `    [${item.wikiCaId}] store="${item.final}" cache="${item.cache}" structId=${item.structId}`
        );
      }
    }
    if (missingInMap.length > 0) {
      console.warn(`  store tasks missing in plugin map: ${missingInMap.length}`);
      for (const item of missingInMap.slice(0, 20)) {
        console.warn(`    [${item.wikiCaId}] ${item.name}`);
      }
      console.warn(
        "  They will be omitted from plugin exports until the plugin/cache supports them."
      );
    }
    if (mismatches.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

# Tasks Tracker (RuneLite plugin) exports

KatServices orders containing Combat Achievements (individual CA tasks and/or
CA tier packs) expose data compatible with
[osrs-reldo/tasks-tracker-plugin](https://github.com/osrs-reldo/tasks-tracker-plugin).

## Where to get it

- **Discord:** new order notifications attach both JSON files.

Both formats contain the same resolved tasks, but the plugin identifies tasks
differently in each importer:

- **Custom Route** uses `sections[].items[].taskId` = OSRS cache `structId`
  (from `data/ca-plugin-map.json`).
- **Task Data** uses `tasks` keys = `ITask.getIntParam("id")` = CA varbit
  index / `wiki_ca_id` (not `structId`).
- **Admin panel:** each order card has download/copy buttons for both formats:
  - `GET /api/admin/orders/[id]/export?format=route` (default for CA orders)
  - `GET /api/admin/orders/[id]/export?format=task-data`
  - `GET /api/admin/orders/[id]/export?format=order` (general order summary)
  - Add `&download=1` to download instead of viewing inline.

## How to import in the plugin

1. Open **Tasks Tracker** in RuneLite and select the **Combat Achievements**
   task type.
2. Click **Import**.
3. Choose one of:
   - **Custom Route** (recommended): paste `katservices-<order>-tasks-tracker-route.json`.
     It activates Route Mode with the order's tasks grouped by boss
     (alphabetical) and ordered within each boss by the CA tier calculator
     preference (`custom_score` descending, ties by `wiki_ca_id`), deduplicated.
     Re-importing the same order replaces the same route instead of creating
     duplicates.
   - **Task Data**: paste `katservices-<order>-tasks-tracker-data.json`. It
     marks the order's tasks as tracked (`todo`) while preserving existing
     completions/ignores. Note that the plugin's task-data format overwrites
     notes for the tasks included in the file.

## Maintaining the ID mapping

The plugin identifies CA tasks by OSRS cache `structId`, while our catalog uses
the OSRS Wiki `wiki_ca_id`. `data/ca-plugin-map.json` maps one to the other and
is generated from the same public sources the plugin uses:

```bash
npm run ca:sync-plugin-map
```

Run it after new Combat Achievements are added to the game and the plugin's
[task-json-store](https://github.com/osrs-reldo/task-json-store) has been
updated. The script:

- reads CA task struct IDs from `abextm/osrs-cache` (`2.flatcache`, enums
  3981–3986) and resolves their `wiki_ca_id` / name from struct params;
- keeps only struct IDs present in the plugin's `tasks/COMBAT.min.json`;
- validates the mapping against `data/final_data.json` and reports missing or
  mismatched tasks.

Tasks not present in the map are omitted from plugin exports (and counted as
unresolved in the admin/Discord warning) instead of emitting invalid task IDs.

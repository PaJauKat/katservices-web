import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { isValidOrderId, readOrder } from "@/lib/reviews";
import { buildOrderExport } from "@/lib/order-export";
import {
  orderExportFilename,
  tasksTrackerDataFilename,
  tasksTrackerRouteFilename,
} from "@/lib/export-filenames";
import { buildTasksTrackerExport } from "@/lib/tasks-tracker-export";

type ExportFormat = "route" | "task-data" | "order";

function parseFormat(raw: string | null): ExportFormat | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "route" || normalized === "plugin") return "route";
  if (
    normalized === "task-data" ||
    normalized === "taskdata" ||
    normalized === "tasks"
  ) {
    return "task-data";
  }
  if (normalized === "order" || normalized === "summary") return "order";
  return null;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const { id } = await params;
  if (!isValidOrderId(id)) {
    return NextResponse.json(
      { ok: false, error: "Invalid order id." },
      { status: 400 }
    );
  }

  const order = await readOrder(id);
  if (!order) {
    return NextResponse.json(
      { ok: false, error: "Order not found." },
      { status: 404 }
    );
  }

  const url = new URL(req.url);
  const requestedFormat = url.searchParams.get("format");
  const parsedFormat = parseFormat(requestedFormat);
  if (requestedFormat && !parsedFormat) {
    return NextResponse.json(
      { ok: false, error: "Invalid export format." },
      { status: 400 }
    );
  }

  const pluginExport = buildTasksTrackerExport(order);
  // Default for CA orders is the plugin route (the most useful import);
  // non-CA orders keep the general order summary export.
  const format: ExportFormat =
    parsedFormat ?? (pluginExport.route ? "route" : "order");

  let payload: unknown;
  let filename: string;

  if (format === "route") {
    if (!pluginExport.route) {
      return NextResponse.json(
        {
          ok: false,
          error:
            pluginExport.taskCount > 0
              ? "These Combat Achievement tasks have no Tasks Tracker plugin ID yet. Refresh data/ca-plugin-map.json."
              : "This order has no Combat Achievement tasks.",
        },
        { status: 404 }
      );
    }
    payload = pluginExport.route;
    filename = tasksTrackerRouteFilename(order.id);
  } else if (format === "task-data") {
    if (!pluginExport.taskData) {
      return NextResponse.json(
        {
          ok: false,
          error:
            pluginExport.taskCount > 0
              ? "These Combat Achievement tasks have no Tasks Tracker plugin ID yet. Refresh data/ca-plugin-map.json."
              : "This order has no Combat Achievement tasks.",
        },
        { status: 404 }
      );
    }
    payload = pluginExport.taskData;
    filename = tasksTrackerDataFilename(order.id);
  } else {
    payload = buildOrderExport(order);
    filename = orderExportFilename(order.id);
  }

  const json = JSON.stringify(payload, null, 2);
  const download = url.searchParams.get("download") === "1";

  return new NextResponse(json, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

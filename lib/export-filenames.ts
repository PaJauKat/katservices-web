/** Shared export filenames (safe to import from client components). */

export function orderExportFilename(orderId: string): string {
  return `katservices-order-${orderId}.json`;
}

export function tasksTrackerRouteFilename(orderId: string): string {
  return `katservices-${orderId}-tasks-tracker-route.json`;
}

export function tasksTrackerDataFilename(orderId: string): string {
  return `katservices-${orderId}-tasks-tracker-data.json`;
}

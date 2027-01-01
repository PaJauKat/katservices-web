import type { Metadata } from "next";
import AdminLogin from "@/components/AdminLogin";
import AdminDashboard from "@/components/AdminDashboard";
import { isAdmin, isAdminConfigured } from "@/lib/admin-auth";
import { getTiers } from "@/lib/loyalty";
import { listOrders } from "@/lib/reviews";
import { summarizeTasksTrackerExport } from "@/lib/tasks-tracker-export";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin | KatServices",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const configured = isAdminConfigured();
  if (!configured) {
    return <AdminLogin configured={false} />;
  }
  const authed = await isAdmin();
  if (!authed) {
    return <AdminLogin configured={true} />;
  }
  const [orders, tiers] = await Promise.all([listOrders(), getTiers()]);
  const tasksTrackerExports = Object.fromEntries(
    orders.map((order) => [order.id, summarizeTasksTrackerExport(order)])
  );
  return (
    <AdminDashboard
      orders={orders}
      tiers={tiers}
      tasksTrackerExports={tasksTrackerExports}
    />
  );
}

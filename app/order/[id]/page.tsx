import type { Metadata } from "next";
import Link from "next/link";
import { STORE } from "@/lib/config";
import { isValidOrderId, readOrder } from "@/lib/reviews";
import { PAYMENT_METHOD_LABELS } from "@/lib/payment-types";
import { formatGP } from "@/lib/review-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Order status | ${STORE.name}`,
  robots: { index: false, follow: false },
};

export default async function OrderStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string; pending?: string; cancelled?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const order = isValidOrderId(id) ? await readOrder(id) : null;

  if (!order) {
    return (
      <>
        <Link href="/" className="back-link">
          <span>←</span> Back to store
        </Link>
        <div className="cart-page-empty">
          <div className="cart-empty-icon">🔎</div>
          <h1 className="section-title">Order not found</h1>
          <p className="cart-page-done-text">
            Check the order ID or contact us if you need help.
          </p>
          <Link href="/" className="btn btn-primary">
            <span>Back to store</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </>
    );
  }

  const paid = order.paymentStatus === "paid";
  const methodLabel =
    PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod;
  const confirming = !paid && sp.paid === "1";

  return (
    <>
      <Link href="/" className="back-link">
        <span>←</span> Back to store
      </Link>
      <div className="cart-page-done checkout-success">
        <div
          className={`checkout-success-icon${paid ? "" : " pending"}`}
          aria-hidden="true"
        >
          {paid ? "✓" : "…"}
        </div>
        <h1 className="section-title">
          {paid
            ? "Payment received!"
            : confirming
              ? "Confirming payment..."
              : "Complete your payment"}
        </h1>
        <p className="cart-page-done-text">
          Order <b>#{order.id}</b> · {formatGP(order.totalGP)} GP
        </p>

        <div className="payment-panel">
          <div className="payment-panel-head">
            <span>{methodLabel}</span>
            <span className={`payment-panel-tag${paid ? " paid" : ""}`}>
              {paid ? "Paid" : "Pending"}
            </span>
          </div>
          <ul className="payment-lines">
            {order.items.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                {item.name}
                {item.qty > 1 ? ` ×${item.qty}` : ""} —{" "}
                {formatGP(item.lineGP)} GP
              </li>
            ))}
          </ul>
          {!paid && order.paymentUrl && (
            <a
              href={order.paymentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
            >
              <span>Pay with {methodLabel}</span>
              <span aria-hidden="true">↗</span>
            </a>
          )}
          {!paid && (
            <p className="payment-note">
              {confirming
                ? "Your payment is being confirmed. Refresh this page in a few seconds."
                : sp.cancelled === "1"
                  ? "Payment was cancelled. You can try again whenever you're ready."
                  : "We'll confirm your order as soon as the payment is received."}
            </p>
          )}
          {!paid && confirming && (
            <Link href={`/order/${order.id}`} className="btn btn-secondary">
              Refresh status
            </Link>
          )}
        </div>

        <Link href="/" className="btn btn-secondary">
          Back to store
        </Link>
      </div>
    </>
  );
}

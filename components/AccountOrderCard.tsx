import Link from "next/link";
import GpConversion from "@/components/GpConversion";
import OrderItemsList from "@/components/OrderItemsList";
import PaymentMethodIcon from "@/components/PaymentMethodIcon";
import PendingOrderActions from "@/components/PendingOrderActions";
import Stars from "@/components/Stars";
import { countOrderTasks } from "@/lib/ca-bundles";
import { PAYMENT_METHOD_LABELS } from "@/lib/payment-types";
import { isFiatCurrency, parseCurrency } from "@/lib/exchange";
import {
  formatDiscountPercent,
  formatGP,
  getOrderState,
  orderStateLabel,
  type OrderRecord,
  type ReviewStatus,
} from "@/lib/review-types";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return iso.slice(0, 10);
  }
}

function reviewStatusLabel(status: ReviewStatus): string {
  if (status === "approved") return "Review published";
  if (status === "hidden") return "Review hidden";
  return "Review pending approval";
}

export default function AccountOrderCard({
  order,
  tierColor,
}: {
  order: OrderRecord;
  tierColor: string;
}) {
  const state = getOrderState(order);
  const completed = state === "completed";
  const cancelled = state === "cancelled";
  const pendingPayment = state === "pending_payment";
  const token = order.reviewToken || "";
  const tokenValid = Boolean(
    token &&
      order.reviewTokenExpiresAt &&
      new Date(order.reviewTokenExpiresAt).getTime() > Date.now()
  );
  const review = order.review;
  const hasDiscount = order.discountBps > 0 && order.discountGP > 0;
  const paymentMethodLabel = order.paymentMethod
    ? PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod
    : null;
  const orderCurrency = parseCurrency(order.currency);
  const displayFiat = isFiatCurrency(orderCurrency) ? orderCurrency : null;
  const paymentFiat = isFiatCurrency(order.paymentCurrency)
    ? order.paymentCurrency
    : null;
  const hasPaymentSnapshot = Boolean(paymentFiat && order.paymentAmount != null);
  // One GP total + at most one fiat figure per order: prefer the exact amount
  // fixed for the chosen payment, otherwise fall back to the display-currency
  // estimate. OSRS GP payments don't need a fiat conversion at all.
  const shownFiat =
    order.paymentMethod === "osrsgp"
      ? null
      : hasPaymentSnapshot
        ? paymentFiat
        : displayFiat;
  const { tasks: itemCount, hasPack } = countOrderTasks(order.items);
  const paymentStateLabel = cancelled
    ? "No payment required"
    : order.paymentMethod && paymentMethodLabel
      ? order.paymentStatus === "paid" || completed
        ? "Payment received"
        : "Awaiting payment"
      : "No method chosen yet";
  const badgeClass = cancelled
    ? "cancelled"
    : completed
      ? "completed"
      : state === "paid"
        ? "paid"
        : "pending";

  return (
    <article className={`account-order-card state-${state}`}>
      <div className="account-order-glow" aria-hidden="true" />
      <header className="account-order-head">
        <div className="account-order-head-main">
          <div className="account-order-title-row">
            <span className="account-order-id">
              <span className="account-order-id-hash" aria-hidden="true">
                #
              </span>
              {order.id}
            </span>
            <span className={`account-badge ${badgeClass}`}>
              <span className="account-badge-dot" aria-hidden="true" />
              {orderStateLabel(state)}
            </span>
          </div>
          <div className="account-order-date">
            <span>{formatDate(order.createdAt)}</span>
            {itemCount > 0 && (
              <>
                <span className="account-order-date-sep" aria-hidden="true">
                  •
                </span>
                <span>
                  {itemCount} {hasPack ? "tasks" : itemCount === 1 ? "item" : "items"}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="account-order-total">
          <span className="account-order-total-label">Total</span>
          <span className="account-order-total-value">
            {formatGP(order.totalGP)}
            <span className="account-order-total-unit">GP</span>
          </span>
          {shownFiat && !cancelled && (
            <GpConversion
              totalGP={order.totalGP}
              currency={shownFiat}
              amount={hasPaymentSnapshot ? order.paymentAmount : undefined}
              ratePerMillion={
                hasPaymentSnapshot ? (order.paymentRate ?? undefined) : undefined
              }
              mode="fiat"
              className="account-order-conversion"
            />
          )}
        </div>
      </header>

      <div className="account-order-body">
        <OrderItemsList items={order.items} variant="account" />

        {hasDiscount && (
          <div className="account-order-discount-row">
            <span className="account-order-discount-part">
              Subtotal <b>{formatGP(order.subtotalGP)} GP</b>
            </span>
            <span
              className="account-order-discount-part discount"
              style={{ color: tierColor }}
            >
              Loyalty discount ({formatDiscountPercent(order.discountBps)}){" "}
              <b>−{formatGP(order.discountGP)} GP</b>
            </span>
          </div>
        )}

        <div className="account-order-payment-card">
          <span className="account-order-payment-label">Payment</span>
          <div className="account-order-payment-value">
            {cancelled ? (
              <span className="account-order-payment-empty">
                No payment was required for this order.
              </span>
            ) : order.paymentMethod && paymentMethodLabel ? (
              <>
                <span className="account-order-payment-icon">
                  <PaymentMethodIcon method={order.paymentMethod} size="xs" />
                </span>
                <span className="account-order-payment-text">
                  <b>{paymentMethodLabel}</b>
                  <small>{paymentStateLabel}</small>
                </span>
              </>
            ) : (
              <span className="account-order-payment-empty">
                No method chosen yet — pick one below.
              </span>
            )}
          </div>
        </div>
      </div>

      <footer className="account-order-foot">
        {pendingPayment && (
          <>
            <p className="account-order-note">
              Choose a payment method below, or cancel if you no longer need
              this order. Completed orders count toward your lifetime spend.
            </p>
            <PendingOrderActions
              orderId={order.id}
              initialMethod={order.paymentMethod}
              initialPaymentUrl={order.paymentUrl}
              initialPaymentCurrency={order.paymentCurrency}
              initialPaymentAmount={order.paymentAmount}
              initialPaymentRate={order.paymentRate}
              totalGP={order.totalGP}
              orderCurrency={orderCurrency}
              signedIn
              canCancel
            />
          </>
        )}

        {state === "paid" && (
          <p className="account-order-note">
            Payment received — we&apos;ll get started on your order. Paid
            orders can&apos;t be cancelled.
          </p>
        )}

        {cancelled && (
          <p className="account-order-note">
            This order was cancelled. No payment is required.
          </p>
        )}

        {completed && review && (
          <div className="account-order-review">
            <div className="account-order-review-top">
              <Stars rating={review.rating} size="sm" />
              <span className={`account-review-pill ${review.status}`}>
                {reviewStatusLabel(review.status)}
              </span>
            </div>
            <p className="account-order-review-text">
              &ldquo;{review.feedback}&rdquo;
            </p>
            {tokenValid && (
              <Link
                href={`/review/${encodeURIComponent(token)}`}
                className="btn btn-secondary btn-sm"
              >
                View review page
              </Link>
            )}
          </div>
        )}

        {completed && !review && tokenValid && (
          <div className="account-order-review-cta">
            <p className="account-order-note">
              Your order is complete! Share your experience to help other
              players.
            </p>
            <Link
              href={`/review/${encodeURIComponent(token)}`}
              className="btn btn-primary btn-sm"
            >
              <span>Leave a review</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}

        {completed && !review && !tokenValid && (
          <p className="account-order-note">Your order is complete.</p>
        )}
      </footer>
    </article>
  );
}

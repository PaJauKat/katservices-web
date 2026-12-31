import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AccountSignOut from "@/components/AccountSignOut";
import AccountDiscordSync from "@/components/AccountDiscordSync";
import AccountLinkProvider from "@/components/AccountLinkProvider";
import PaymentMethodIcon from "@/components/PaymentMethodIcon";
import PendingOrderActions from "@/components/PendingOrderActions";
import GpConversion from "@/components/GpConversion";
import Stars from "@/components/Stars";
import TierShowcase from "@/components/TierShowcase";
import { STORE } from "@/lib/config";
import { getSessionUser } from "@/lib/auth/session";
import { listUserOrders } from "@/lib/reviews";
import { getAccountSummary } from "@/lib/users";
import {
  formatDiscountPercent,
  formatGP,
  getOrderState,
  orderStateLabel,
  type OrderRecord,
  type ReviewStatus,
} from "@/lib/review-types";
import { PAYMENT_METHOD_LABELS } from "@/lib/payment-types";
import { isFiatCurrency, parseCurrency } from "@/lib/exchange";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `My account | ${STORE.name}`,
  robots: { index: false, follow: false },
};

type AccountSearchParams = {
  linked?: string;
  link?: string;
  error?: string;
};

function providerLabel(provider: string | undefined): string {
  if (provider === "discord") return "Discord";
  if (provider === "google") return "Google";
  return "That sign-in method";
}

function mapLinkError(
  code: string | undefined,
  provider: string | undefined
): string | null {
  if (!code) return null;
  const label = providerLabel(provider);
  switch (code) {
    case "access_denied":
      return `${label} linking was cancelled. You can try again whenever you are ready.`;
    case "email_does_not_match":
      return `${label} uses a different email than this account. Use a ${label} account with the same email as your KatServices account, or contact us on Discord.`;
    case "email_not_found":
      return `${label} did not share an email address. Make sure it has a verified email and try again.`;
    case "email_not_verified":
      return `Verify your email with ${label} and try again.`;
    case "account_already_linked_to_different_user":
      return `That ${label} account is already linked to a different KatServices account. Sign in with ${label} instead.`;
    case "unable_to_link_account":
      return `Could not link ${label}. Make sure its email is verified and that it isn't linked to another account.`;
    default:
      return `Could not link ${label}. Please try again.`;
  }
}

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

function OrderCard({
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

  return (
    <article className="account-order-card">
      <header className="account-order-head">
        <div>
          <div className="account-order-title-row">
            <span className="account-order-id">#{order.id}</span>
            <span
              className={`account-badge ${
                completed
                  ? "completed"
                  : cancelled
                    ? "cancelled"
                    : state === "paid"
                      ? "paid"
                      : "pending"
              }`}
            >
              {orderStateLabel(state)}
            </span>
          </div>
          <div className="account-order-date">{formatDate(order.createdAt)}</div>
        </div>
        <div className="account-order-total">
          <span className="account-order-total-label">Total</span>
          <span className="account-order-total-value">
            {formatGP(order.totalGP)} GP
          </span>
          {displayFiat && (
            <GpConversion
              totalGP={order.totalGP}
              currency={displayFiat}
              className="account-order-conversion"
            />
          )}
        </div>
      </header>

      <ul className="account-order-items">
        {order.items.map((item, idx) => (
          <li key={`${item.name}-${idx}`} className="account-order-item">
            <div className="account-order-item-main">
              <span className="account-order-item-name">{item.name}</span>
              {item.meta && (
                <span className="account-order-item-meta">{item.meta}</span>
              )}
            </div>
            <span className="account-order-item-qty">x{item.qty}</span>
            <span className="account-order-item-price">
              {formatGP(item.lineGP ?? 0)} GP
            </span>
          </li>
        ))}
      </ul>

      <div className="account-order-totals">
        {hasDiscount && (
          <>
            <div className="account-order-total-line">
              <span>Subtotal</span>
              <span>{formatGP(order.subtotalGP)} GP</span>
            </div>
            <div
              className="account-order-total-line discount"
              style={{ color: tierColor }}
            >
              <span>
                Loyalty discount ({formatDiscountPercent(order.discountBps)})
              </span>
              <span>-{formatGP(order.discountGP)} GP</span>
            </div>
          </>
        )}
        <div className="account-order-total-line strong">
          <span>Total</span>
          <span>{formatGP(order.totalGP)} GP</span>
        </div>
      </div>

      <div className="account-order-payment">
        <span>Payment</span>
        {cancelled ? (
          <span className="account-order-payment-value">
            <span>
              <b>Cancelled</b>
            </span>
          </span>
        ) : order.paymentMethod && paymentMethodLabel ? (
          <span className="account-order-payment-value">
            <PaymentMethodIcon method={order.paymentMethod} size="xs" />
            <span>
              <b>{paymentMethodLabel}</b> ·{" "}
              {order.paymentStatus === "paid"
                ? "Paid"
                : completed
                  ? "Completed"
                  : "Pending payment"}
            </span>
          </span>
        ) : (
          <span className="account-order-payment-value">
            <span>
              <b>Pending payment</b> · choose a method
            </span>
          </span>
        )}
      </div>

      {paymentFiat && order.paymentAmount != null && (
        <div className="account-order-payment-conversion">
          <GpConversion
            totalGP={order.totalGP}
            currency={paymentFiat}
            amount={order.paymentAmount}
            ratePerMillion={order.paymentRate ?? undefined}
          />
        </div>
      )}

      <footer className="account-order-foot">
        {pendingPayment && (
          <>
            <p className="account-order-note">
              This order is pending payment. Choose a payment method to pay, or
              cancel it if you no longer want it. This order counts toward your
              lifetime spend once completed.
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
            Payment received. We&apos;ll get started on your order. Paid orders
            can&apos;t be cancelled. This order counts toward your lifetime
            spend once completed.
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

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<AccountSearchParams>;
}) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/auth/sign-in?redirectTo=/account");

  const params = await searchParams;
  const linkedProvider =
    params.linked === "discord" || params.linked === "google"
      ? params.linked
      : null;
  const linkedNotice = linkedProvider
    ? `${providerLabel(linkedProvider)} is now linked to your account. You can use either sign-in method to open it.`
    : null;
  const linkError = mapLinkError(params.error, params.link);

  const { account, userRow } = await getAccountSummary(sessionUser);
  const orders = await listUserOrders(userRow.id);
  const { user, tier, tiers } = account;

  const displayName = user.name || user.email?.split("@")[0] || "Player";
  const firstName = displayName.split(/\s+/)[0];
  const initial = displayName.slice(0, 1).toUpperCase();
  const completedOrders = orders.filter((o) => o.status === "completed").length;

  return (
    <div className="account-page">
      {user.discordLinked && !user.discordUsername && <AccountDiscordSync />}
      <Link href="/" className="back-link">
        <span>←</span> Back to store
      </Link>

      <div className="account-hero">
        <div>
          <div className="header-badge">ACCOUNT DASHBOARD</div>
          <h1 className="account-title">
            Welcome back, <span className="highlight-red">{firstName}</span>.
          </h1>
          <p className="account-sub">
            Track your purchases, check your loyalty discounts and manage your
            reviews.
          </p>
        </div>
      </div>

      <section className="account-card account-profile-card">
        <div className="account-profile-top">
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.image}
              alt=""
              className="account-avatar account-avatar-img"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="account-avatar" aria-hidden="true">
              {initial}
            </span>
          )}
          <div className="account-profile-info">
            <h2 className="account-profile-name">{displayName}</h2>
            {user.email && (
              <p className="account-profile-email">{user.email}</p>
            )}
            <p className="account-profile-since">
              Member since {formatDate(user.createdAt)}
            </p>
          </div>
          <div className="account-profile-actions">
            <Link href="/cart" className="btn btn-primary btn-sm">
              Open cart
            </Link>
            <AccountSignOut />
          </div>
        </div>

        {(linkedNotice || linkError) && (
          <div
            className={`account-link-notice${linkError ? " error" : ""}`}
            role={linkError ? "alert" : "status"}
          >
            {linkError ?? linkedNotice}
          </div>
        )}

        <div className="account-profile-details">
          <div className="account-profile-row">
            <span className="account-profile-label">Discord</span>
            <div className="account-profile-link-row">
              {user.discordUsername ? (
                <span className="account-profile-value linked">
                  @{user.discordUsername} · linked
                </span>
              ) : user.discordLinked ? (
                <span className="account-profile-value linked">Linked</span>
              ) : (
                <>
                  <span className="account-profile-value muted">
                    Not linked yet
                  </span>
                  <AccountLinkProvider provider="discord" />
                </>
              )}
            </div>
          </div>
          <div className="account-profile-row">
            <span className="account-profile-label">Google</span>
            <div className="account-profile-link-row">
              {user.googleLinked ? (
                <span className="account-profile-value linked">Linked</span>
              ) : (
                <>
                  <span className="account-profile-value muted">
                    Not linked yet
                  </span>
                  <AccountLinkProvider provider="google" />
                </>
              )}
            </div>
          </div>
          <div className="account-profile-row">
            <span className="account-profile-label">Completed orders</span>
            <span className="account-profile-value">{completedOrders}</span>
          </div>
          <div className="account-profile-row">
            <span className="account-profile-label">Total orders</span>
            <span className="account-profile-value">{orders.length}</span>
          </div>
        </div>

        {(!user.discordLinked || !user.googleLinked) && (
          <p className="account-profile-hint">
            Link the sign-in methods you use so Discord and Google open this
            same account, orders and loyalty progress. Linking Discord also
            verifies your username and automatically claims any past guest
            orders placed with it.
          </p>
        )}
      </section>

      <TierShowcase tier={tier} tiers={tiers} />

      <section className="account-orders-section">
        <div className="account-section-head">
          <div>
            <span className="account-card-kicker">PURCHASE HISTORY</span>
            <h2 className="account-section-title">
              Your orders{" "}
              <span className="account-section-count">({orders.length})</span>
            </h2>
          </div>
          {orders.length > 0 && (
            <p className="account-section-sub">
              Lifetime spend:{" "}
              <strong>{formatGP(tier.lifetimeGP)} GP</strong>
            </p>
          )}
        </div>

        {orders.length === 0 ? (
          <div className="account-empty">
            <div className="empty-icon">🛒</div>
            <h3>No orders yet</h3>
            <p>
              When you send an order while signed in, it will show up here with
              its status, discount and review link.
            </p>
            <Link href="/combat-achievements" className="btn btn-primary">
              <span>Browse services</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        ) : (
          <div className="account-orders">
            {orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                tierColor={tier.current.color}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

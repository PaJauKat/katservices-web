import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AccountSignOut from "@/components/AccountSignOut";
import AccountDiscordSync from "@/components/AccountDiscordSync";
import Stars from "@/components/Stars";
import { STORE } from "@/lib/config";
import { getSessionUser } from "@/lib/auth/session";
import { listUserOrders } from "@/lib/reviews";
import { getAccountSummary } from "@/lib/users";
import {
  formatDiscountPercent,
  formatGP,
  type OrderRecord,
  type OrderStatus,
  type ReviewStatus,
  type TierSummary,
} from "@/lib/review-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `My account | ${STORE.name}`,
  robots: { index: false, follow: false },
};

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

function withAlpha(hex: string, alpha: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${alpha}` : hex;
}

function statusLabel(status: OrderStatus): string {
  return status === "completed" ? "Completed" : "Pending";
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
  const completed = order.status === "completed";
  const token = order.reviewToken || "";
  const tokenValid = Boolean(
    token &&
      order.reviewTokenExpiresAt &&
      new Date(order.reviewTokenExpiresAt).getTime() > Date.now()
  );
  const review = order.review;
  const hasDiscount = order.discountBps > 0 && order.discountGP > 0;

  return (
    <article className="account-order-card">
      <header className="account-order-head">
        <div>
          <div className="account-order-title-row">
            <span className="account-order-id">#{order.id}</span>
            <span className={`account-badge ${completed ? "completed" : "pending"}`}>
              {statusLabel(order.status)}
            </span>
          </div>
          <div className="account-order-date">{formatDate(order.createdAt)}</div>
        </div>
        <div className="account-order-total">
          <span className="account-order-total-label">Total</span>
          <span className="account-order-total-value">
            {formatGP(order.totalGP)} GP
          </span>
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
          <span>Total paid</span>
          <span>{formatGP(order.totalGP)} GP</span>
        </div>
      </div>

      <footer className="account-order-foot">
        {!completed && (
          <p className="account-order-note">
            We&apos;ll contact you on Discord to arrange payment in game. This
            order counts toward your lifetime spend once completed.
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
          <p className="account-order-note">
            Your order is complete. Message us on Discord if you&apos;d like to
            leave feedback.
          </p>
        )}
      </footer>
    </article>
  );
}

function TierCard({ tier }: { tier: TierSummary }) {
  const color = tier.current.color;
  return (
    <section
      className="account-card account-tier-card"
      style={{ borderColor: withAlpha(color, "44") }}
    >
      <div className="account-card-head">
        <span className="account-card-kicker">LOYALTY TIER</span>
        <span
          className="account-tier-name"
          style={{
            color,
            backgroundColor: withAlpha(color, "1f"),
            borderColor: withAlpha(color, "55"),
          }}
        >
          {tier.current.name}
        </span>
      </div>
      <div className="account-tier-discount">
        {tier.current.discountBps > 0
          ? `${formatDiscountPercent(tier.current.discountBps)} off every order`
          : "No discount yet"}
      </div>
      <p className="account-tier-desc">
        {tier.current.description ||
          "Your tier is based on your lifetime spend on completed orders."}
      </p>

      <div className="account-tier-stats">
        <div>
          <span className="account-tier-stat-label">Lifetime spend</span>
          <span className="account-tier-stat-value">
            {formatGP(tier.lifetimeGP)} GP
          </span>
        </div>
        {tier.next ? (
          <div>
            <span className="account-tier-stat-label">Next tier</span>
            <span className="account-tier-stat-value">
              {tier.next.name} · {formatDiscountPercent(tier.next.discountBps)}
            </span>
          </div>
        ) : (
          <div>
            <span className="account-tier-stat-label">Status</span>
            <span className="account-tier-stat-value">Top tier unlocked</span>
          </div>
        )}
      </div>

      {tier.next ? (
        <>
          <div className="account-tier-progress">
            <div
              className="account-tier-progress-fill"
              style={{
                width: `${tier.progressPercent}%`,
                backgroundColor: color,
              }}
            />
          </div>
          <p className="account-tier-progress-text">
            <strong>{formatGP(tier.gpToNext)} GP</strong> more to reach{" "}
            {tier.next.name} ({formatDiscountPercent(tier.next.discountBps)} off)
          </p>
        </>
      ) : (
        <>
          <div className="account-tier-progress">
            <div
              className="account-tier-progress-fill"
              style={{ width: "100%", backgroundColor: color }}
            />
          </div>
          <p className="account-tier-progress-text">
            You unlocked the highest loyalty tier. Thank you for your support!
          </p>
        </>
      )}

      <p className="account-tier-foot">
        Lifetime spend counts completed orders only. Your discount is applied
        automatically at checkout.
      </p>
    </section>
  );
}

export default async function AccountPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/auth/sign-in?redirectTo=/account");

  const { account, userRow } = await getAccountSummary(sessionUser);
  const orders = await listUserOrders(userRow.id);
  const { user, tier, tiers } = account;

  const displayName = user.name || user.email?.split("@")[0] || "Player";
  const firstName = displayName.split(/\s+/)[0];
  const initial = displayName.slice(0, 1).toUpperCase();
  const activeTiers = tiers.filter((t) => t.active);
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

      <div className="account-grid">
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
          </div>

          <div className="account-profile-details">
            <div className="account-profile-row">
              <span className="account-profile-label">Discord</span>
              {user.discordUsername ? (
                <span className="account-profile-value linked">
                  @{user.discordUsername} · linked
                </span>
              ) : user.discordLinked ? (
                <span className="account-profile-value linked">
                  Linked
                </span>
              ) : (
                <span className="account-profile-value muted">
                  Not linked yet
                </span>
              )}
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

          {!user.discordLinked && (
            <p className="account-profile-hint">
              Signing in with Discord verifies your username and automatically
              links any past guest orders placed with it.
            </p>
          )}

          <div className="account-profile-actions">
            <Link href="/cart" className="btn btn-primary btn-sm">
              Open cart
            </Link>
            <AccountSignOut />
          </div>
        </section>

        <TierCard tier={tier} />
      </div>

      {activeTiers.length > 1 && (
        <section className="account-tiers-ladder-wrap">
          <div className="account-section-head">
            <div>
              <span className="account-card-kicker">REWARDS</span>
              <h2 className="account-section-title">Loyalty tiers</h2>
            </div>
            <p className="account-section-sub">
              Based on lifetime GP spent on completed orders.
            </p>
          </div>
          <div className="account-tier-ladder">
            {activeTiers.map((t) => {
              const isCurrent = t.key === tier.current.key;
              return (
                <div
                  key={t.key}
                  className={`account-tier-step${isCurrent ? " current" : ""}`}
                  style={{
                    borderColor: withAlpha(t.color, isCurrent ? "88" : "33"),
                    backgroundColor: withAlpha(t.color, isCurrent ? "18" : "08"),
                  }}
                >
                  <div className="account-tier-step-top">
                    <span
                      className="account-tier-step-name"
                      style={{ color: t.color }}
                    >
                      {t.name}
                    </span>
                    {isCurrent && (
                      <span className="account-tier-step-badge">Your tier</span>
                    )}
                  </div>
                  <span className="account-tier-step-discount">
                    {formatDiscountPercent(t.discountBps)} off
                  </span>
                  <span className="account-tier-step-min">
                    from {formatGP(t.minLifetimeGp)} GP
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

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

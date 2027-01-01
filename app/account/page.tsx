import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AccountOrderCard from "@/components/AccountOrderCard";
import AccountSignOut from "@/components/AccountSignOut";
import AccountDiscordSync from "@/components/AccountDiscordSync";
import AccountLinkProvider from "@/components/AccountLinkProvider";
import AccountRankingSettings from "@/components/AccountRankingSettings";
import TierShowcase from "@/components/TierShowcase";
import { STORE } from "@/lib/config";
import { getSessionUser } from "@/lib/auth/session";
import { getRankingAlias, getRankingProgress } from "@/lib/ranking";
import { listUserOrders } from "@/lib/reviews";
import { getAccountSummary } from "@/lib/users";
import { formatGP } from "@/lib/review-types";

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
  const [orders, rankingProgress] = await Promise.all([
    listUserOrders(userRow.id),
    getRankingProgress(userRow.id, account.tier.lifetimeGP),
  ]);
  const { user, tier, tiers } = account;
  const rankingAlias = getRankingAlias(userRow.id);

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

      <AccountRankingSettings
        initialUsername={userRow.username ?? ""}
        initialAnonymous={userRow.rankingAnonymous}
        hiddenFromRanking={userRow.rankingHidden}
        alias={rankingAlias}
        lifetimeGP={tier.lifetimeGP}
        rankingProgress={rankingProgress}
      />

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
              <AccountOrderCard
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

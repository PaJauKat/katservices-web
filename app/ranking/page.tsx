import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { STORE } from "@/lib/config";
import { getSessionUser } from "@/lib/auth/session";
import {
  formatGP,
  formatGPExact,
  type LoyaltyTier,
} from "@/lib/review-types";
import {
  getRankingUserIdForAuthUser,
  listPublicRanking,
  type PublicRankingEntry,
} from "@/lib/ranking";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `GP Ranking | ${STORE.name}`,
  description:
    "Public leaderboard of OSRS GP spent on completed KatServices orders. Anonymous players are shown with private codenames.",
};

function withAlpha(hex: string, alpha: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${alpha}` : hex;
}

function tierBadgeStyle(tier: LoyaltyTier) {
  return {
    color: tier.color,
    backgroundColor: withAlpha(tier.color, "1a"),
    borderColor: withAlpha(tier.color, "4d"),
  };
}

function EntryAvatar({
  entry,
  className,
}: {
  entry: PublicRankingEntry;
  className?: string;
}) {
  return (
    <span
      className={`ranking-avatar${entry.anonymous ? " anonymous" : " public"}${
        className ? ` ${className}` : ""
      }`}
      aria-hidden="true"
    >
      {entry.anonymous
        ? "🎭"
        : entry.displayName.slice(0, 1).toUpperCase() || "★"}
    </span>
  );
}

export default async function RankingPage() {
  const sessionUser = await getSessionUser();
  const [ranking, viewerId] = await Promise.all([
    listPublicRanking(),
    sessionUser
      ? getRankingUserIdForAuthUser(sessionUser.id)
      : Promise.resolve(null),
  ]);

  const { entries, totalGP, rankedPlayers } = ranking;
  const topThree = entries.slice(0, 3);
  const rest = entries.slice(3);
  const topPlayer = entries[0] ?? null;

  return (
    <div className="ranking-page">
      <Link href="/" className="back-link">
        <span>←</span> Back to store
      </Link>

      <section className="ranking-hero">
        <div className="ranking-hero-glow" aria-hidden="true" />
        <div className="ranking-hero-content">
          <div className="ranking-hero-badge">
            <span aria-hidden="true">🏆</span>
            <span>GP RANKING</span>
          </div>
          <h1 className="ranking-hero-title">
            Top <span className="highlight-red">GP spenders</span>
          </h1>
          <p className="ranking-hero-sub">
            Players ranked by OSRS GP spent on completed {STORE.name} orders.
            Cute anonymous codenames keep private players private — accounts
            with 0 GP spent are never shown.
          </p>

          <div className="ranking-hero-stats">
            <div className="ranking-hero-stat">
              <span className="ranking-hero-stat-value gold">
                {formatGP(totalGP)}
              </span>
              <span className="ranking-hero-stat-label">GP spent overall</span>
            </div>
            <div className="ranking-hero-stat">
              <span className="ranking-hero-stat-value">
                {rankedPlayers}
              </span>
              <span className="ranking-hero-stat-label">
                Ranked {rankedPlayers === 1 ? "player" : "players"}
              </span>
            </div>
            <div className="ranking-hero-stat">
              <span className="ranking-hero-stat-value">
                {topPlayer ? formatGP(topPlayer.totalGP) : "0"}
              </span>
              <span className="ranking-hero-stat-label">
                Top spender{topPlayer ? ` · #1` : ""}
              </span>
            </div>
          </div>
        </div>

        <div className="ranking-hero-art" aria-hidden="true">
          <span className="ranking-sparkle sparkle-1">✦</span>
          <span className="ranking-sparkle sparkle-2">♡</span>
          <span className="ranking-sparkle sparkle-3">✦</span>
          <div className="ranking-hero-frame">
            <Image
              src="/images/tiers/legend.webp"
              alt=""
              width={300}
              height={300}
              className="ranking-hero-mascot"
              priority
            />
          </div>
        </div>
      </section>

      <div className="ranking-info-grid">
        <div className="ranking-info-card">
          <span className="ranking-info-icon" aria-hidden="true">
            ✅
          </span>
          <div>
            <h3>Completed orders count</h3>
            <p>
              Your total grows with every completed order. Pending or
              unpaid orders are not included.
            </p>
          </div>
        </div>
        <div className="ranking-info-card">
          <span className="ranking-info-icon" aria-hidden="true">
            🫧
          </span>
          <div>
            <h3>0 GP stays private</h3>
            <p>
              Players without completed GP spend do not appear on the
              leaderboard at all.
            </p>
          </div>
        </div>
        <div className="ranking-info-card">
          <span className="ranking-info-icon" aria-hidden="true">
            🎭
          </span>
          <div>
            <h3>You choose your name</h3>
            <p>
              Show your username or stay anonymous with a random codename,
              right from your account.
            </p>
          </div>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="ranking-empty">
          <Image
            src="/images/tiers/adventurer.webp"
            alt=""
            width={128}
            height={128}
            className="ranking-empty-mascot"
          />
          <h2>No ranked players yet</h2>
          <p>
            Be the first legend on the board! Once your first order is
            completed, your GP total will appear here automatically.
          </p>
          <div className="ranking-empty-actions">
            <Link href="/combat-achievements" className="btn btn-primary">
              <span>Browse services</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/account" className="btn btn-secondary">
              Ranking settings
            </Link>
          </div>
        </div>
      ) : (
        <>
          <section className="ranking-podium-section" aria-label="Top players">
            <div className="ranking-section-head">
              <div>
                <span className="account-card-kicker">HALL OF KATS</span>
                <h2 className="ranking-section-title">
                  Top <span className="highlight-red">GP legends</span>
                </h2>
              </div>
              <p className="ranking-section-sub">
                Lifetime GP spent on completed orders
              </p>
            </div>

            <div className="ranking-podium">
              {topThree.map((entry, index) => {
                const isMe = viewerId === entry.userId;
                const podiumPosition = index + 1;
                return (
                  <article
                    key={entry.userId}
                    className={`ranking-podium-card podium-${podiumPosition}${
                      isMe ? " is-me" : ""
                    }`}
                    style={{
                      borderColor: withAlpha(
                        podiumPosition === 1 ? "#ffd166" : entry.tier.color,
                        podiumPosition === 1 ? "66" : "38"
                      ),
                    }}
                  >
                    <div className="ranking-podium-medal" aria-hidden="true">
                      {podiumPosition === 1
                        ? "👑"
                        : podiumPosition === 2
                          ? "🥈"
                          : "🥉"}
                    </div>
                    <span className="ranking-podium-rank">
                      #{entry.rank}
                      {isMe && <span className="ranking-me-pill">You</span>}
                    </span>
                    <EntryAvatar entry={entry} className="ranking-podium-avatar" />
                    <div className="ranking-podium-name-row">
                      <h3
                        className="ranking-podium-name"
                        title={
                          entry.anonymous
                            ? "Private anonymous codename"
                            : entry.displayName
                        }
                      >
                        {entry.displayName}
                      </h3>
                      {entry.anonymous && (
                        <span
                          className="ranking-anon-mark"
                          title="Anonymous codename — hides the player's identity"
                          aria-label="Anonymous codename"
                        >
                          🎭
                        </span>
                      )}
                    </div>
                    <span
                      className="ranking-tier-badge"
                      style={tierBadgeStyle(entry.tier)}
                    >
                      {entry.tier.name}
                    </span>
                    <div
                      className="ranking-podium-gp"
                      title={formatGPExact(entry.totalGP)}
                    >
                      <span className="ranking-podium-gp-value">
                        {formatGP(entry.totalGP)}
                      </span>
                      <span className="ranking-podium-gp-unit">GP</span>
                    </div>
                    <span className="ranking-podium-orders">
                      {entry.ordersCount}{" "}
                      {entry.ordersCount === 1 ? "completed order" : "completed orders"}
                    </span>
                  </article>
                );
              })}
            </div>
          </section>

          {rest.length > 0 && (
            <section className="ranking-list-section" aria-label="Full ranking">
              <div className="ranking-section-head">
                <div>
                  <span className="account-card-kicker">LEADERBOARD</span>
                  <h2 className="ranking-section-title">
                    More <span className="highlight-red">GP legends</span>
                  </h2>
                </div>
                <p className="ranking-section-sub">
                  {rankedPlayers} ranked {rankedPlayers === 1 ? "player" : "players"} in total
                </p>
              </div>

              <div className="ranking-table-card">
                <div className="ranking-table-head" aria-hidden="true">
                  <span>Rank</span>
                  <span>Player</span>
                  <span>Tier</span>
                  <span className="ranking-table-orders-col">Orders</span>
                  <span className="ranking-table-gp-col">GP spent</span>
                </div>
                <div className="ranking-table-body">
                  {rest.map((entry) => {
                    const isMe = viewerId === entry.userId;
                    return (
                      <article
                        key={entry.userId}
                        className={`ranking-row${isMe ? " is-me" : ""}`}
                      >
                        <span className="ranking-row-rank">
                          #{entry.rank}
                          {isMe && <span className="ranking-me-pill">You</span>}
                        </span>
                        <div className="ranking-row-player">
                          <EntryAvatar entry={entry} className="ranking-row-avatar" />
                          <div className="ranking-row-player-text">
                            <span className="ranking-row-name">
                              {entry.displayName}
                              {entry.anonymous && (
                                <span
                                  className="ranking-anon-mark"
                                  title="Anonymous codename — hides the player's identity"
                                  aria-label="Anonymous codename"
                                >
                                  🎭
                                </span>
                              )}
                            </span>
                            <span className="ranking-row-mobile-meta">
                              {entry.ordersCount}{" "}
                              {entry.ordersCount === 1 ? "order" : "orders"}
                            </span>
                          </div>
                        </div>
                        <span
                          className="ranking-tier-badge"
                          style={tierBadgeStyle(entry.tier)}
                        >
                          {entry.tier.name}
                        </span>
                        <span className="ranking-row-orders ranking-table-orders-col">
                          {entry.ordersCount}
                        </span>
                        <span
                          className="ranking-row-gp ranking-table-gp-col"
                          title={formatGPExact(entry.totalGP)}
                        >
                          {formatGP(entry.totalGP)}{" "}
                          <small>GP</small>
                        </span>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>
          )}
        </>
      )}

      <section className="ranking-cta-card">
        <div>
          <span className="account-card-kicker">YOUR TURN</span>
          <h2 className="ranking-cta-title">
            Want to appear as a cute codename?
          </h2>
          <p className="ranking-cta-sub">
            Open your account to pick a public username or stay anonymous with
            a random codename. It&apos;s easy to change whenever you want.
          </p>
        </div>
        <Link href="/account" className="btn btn-primary">
          <span>Manage my ranking name</span>
          <span aria-hidden="true">→</span>
        </Link>
      </section>
    </div>
  );
}
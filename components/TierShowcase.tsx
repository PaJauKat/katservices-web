import Image from "next/image";
import {
  formatDiscountPercent,
  formatGP,
  type LoyaltyTier,
  type TierSummary,
} from "@/lib/review-types";

function withAlpha(hex: string, alpha: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${alpha}` : hex;
}

const TIER_EMOTES: Record<string, string> = {
  adventurer: "/images/tiers/adventurer.webp",
  veteran: "/images/tiers/veteran.webp",
  elite: "/images/tiers/elite.webp",
  master: "/images/tiers/master.webp",
  legend: "/images/tiers/legend.webp",
};

function tierEmote(key: string): string {
  return TIER_EMOTES[key] ?? TIER_EMOTES.adventurer;
}

export default function TierShowcase({
  tier,
  tiers,
}: {
  tier: TierSummary;
  tiers: LoyaltyTier[];
}) {
  const color = tier.current.color;
  const nextColor = tier.next?.color ?? color;
  const activeTiers = tiers.filter((t) => t.active);
  const hasNext = Boolean(tier.next);
  const progress = hasNext ? tier.progressPercent : 100;

  return (
    <section
      className="account-card account-tier-showcase"
      style={{ borderColor: withAlpha(color, "44") }}
    >
      <div
        className="tier-showcase-glow"
        aria-hidden="true"
        style={{
          background: `radial-gradient(circle, ${withAlpha(
            color,
            "26"
          )} 0%, transparent 68%)`,
        }}
      />

      <div className="tier-hero">
        <div
          className="tier-mascot"
          style={{
            borderColor: withAlpha(color, "66"),
            boxShadow: `0 18px 46px ${withAlpha(
              color,
              "30"
            )}, inset 0 0 0 4px rgba(255, 255, 255, 0.04)`,
          }}
        >
          <Image
            src={tierEmote(tier.current.key)}
            alt={`Katarina as the ${tier.current.name} tier mascot`}
            width={132}
            height={132}
            className="tier-mascot-img"
            priority
          />
          <span
            className="tier-mascot-sparkle"
            aria-hidden="true"
            style={{ color }}
          >
            ✦
          </span>
        </div>

        <div className="tier-hero-info">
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
              ? `${formatDiscountPercent(
                  tier.current.discountBps
                )} off every order`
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
                <span className="account-tier-stat-value tier-stat-next">
                  <Image
                    src={tierEmote(tier.next.key)}
                    alt=""
                    width={24}
                    height={24}
                    className="tier-stat-mini"
                  />
                  {tier.next.name} ·{" "}
                  {formatDiscountPercent(tier.next.discountBps)}
                </span>
              </div>
            ) : (
              <div>
                <span className="account-tier-stat-label">Status</span>
                <span className="account-tier-stat-value">
                  Top tier unlocked
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="tier-progress-panel">
        <div className="tier-progress-head">
          <span className="tier-progress-title">
            {tier.next ? (
              <>
                Progress to{" "}
                <strong style={{ color: nextColor }}>
                  {tier.next.name}
                </strong>
              </>
            ) : (
              "Maximum tier reached"
            )}
          </span>
          <span className="tier-progress-percent" style={{ color: nextColor }}>
            {progress}%
          </span>
        </div>

        <div
          className="tier-progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label={
            tier.next
              ? `Progress to ${tier.next.name} tier`
              : "Top loyalty tier unlocked"
          }
        >
          <div
            className="tier-progress-fill"
            style={{
              width: `${progress}%`,
              background: `linear-gradient(90deg, ${color} 0%, ${nextColor} 100%)`,
              boxShadow: `0 0 18px ${withAlpha(nextColor, "66")}`,
            }}
          >
            <span className="tier-progress-shine" aria-hidden="true" />
          </div>
        </div>

        <div className="tier-progress-ends">
          <span>
            {tier.current.name} · {formatGP(tier.current.minLifetimeGp)} GP
          </span>
          <span
            style={{ color: hasNext ? withAlpha(nextColor, "dd") : color }}
          >
            {tier.next
              ? `${tier.next.name} · ${formatGP(tier.next.minLifetimeGp)} GP`
              : `${tier.current.name} · top tier`}
          </span>
        </div>

        <p className="account-tier-progress-text">
          {tier.next ? (
            <>
              <strong>{formatGP(tier.gpToNext)} GP</strong> more to reach{" "}
              {tier.next.name} and unlock{" "}
              {formatDiscountPercent(tier.next.discountBps)} off every order.
            </>
          ) : (
            <>
              You unlocked the highest loyalty tier. Thank you for your
              support!
            </>
          )}
        </p>
      </div>

      {activeTiers.length > 1 && (
        <div className="tier-path">
          <div className="tier-path-head">
            <span className="tier-path-title">Tier path</span>
            <span className="tier-path-sub">
              Rewards grow with your lifetime spend
            </span>
          </div>
          <div className="account-tier-ladder">
            {activeTiers.map((t) => {
              const isCurrent = t.key === tier.current.key;
              const unlocked = tier.lifetimeGP >= t.minLifetimeGp;
              return (
                <div
                  key={t.key}
                  className={`account-tier-step${isCurrent ? " current" : ""}${
                    unlocked ? " unlocked" : ""
                  }`}
                  style={{
                    borderColor: withAlpha(t.color, isCurrent ? "99" : "2e"),
                    backgroundColor: withAlpha(t.color, isCurrent ? "18" : "06"),
                    boxShadow: isCurrent
                      ? `0 12px 30px ${withAlpha(t.color, "22")}`
                      : undefined,
                  }}
                >
                  <div
                    className="account-tier-step-emote"
                    style={{
                      borderColor: withAlpha(t.color, isCurrent ? "88" : "3a"),
                      boxShadow: isCurrent
                        ? `0 0 22px ${withAlpha(t.color, "44")}`
                        : undefined,
                    }}
                  >
                    <Image
                      src={tierEmote(t.key)}
                      alt=""
                      width={52}
                      height={52}
                      className="account-tier-step-img"
                    />
                    {unlocked && (
                      <span
                        className="account-tier-step-check"
                        style={{ backgroundColor: t.color }}
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="account-tier-step-body">
                    <div className="account-tier-step-top">
                      <span
                        className="account-tier-step-name"
                        style={{
                          color: unlocked ? t.color : withAlpha(t.color, "aa"),
                        }}
                      >
                        {t.name}
                      </span>
                      {isCurrent && (
                        <span className="account-tier-step-badge">
                          Your tier
                        </span>
                      )}
                    </div>
                    <span className="account-tier-step-discount">
                      {formatDiscountPercent(t.discountBps)} off
                    </span>
                    <span className="account-tier-step-min">
                      from {formatGP(t.minLifetimeGp)} GP
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="account-tier-foot">
        Lifetime spend counts completed orders only. Your discount is applied
        automatically at checkout.
      </p>
    </section>
  );
}

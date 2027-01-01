"use client";

import { useMemo, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { maskRankingName } from "@/lib/ranking-name";
import { formatGP } from "@/lib/review-types";

interface AccountRankingSettingsProps {
  initialUsername: string;
  initialAnonymous: boolean;
  hiddenFromRanking: boolean;
  fallbackName: string;
  lifetimeGP: number;
  rankingProgress: { rank: number; totalRanked: number } | null;
}

interface ProfileResponse {
  ok?: boolean;
  username?: string | null;
  rankingAnonymous?: boolean;
  error?: string;
}

export default function AccountRankingSettings({
  initialUsername,
  initialAnonymous,
  hiddenFromRanking,
  fallbackName,
  lifetimeGP,
  rankingProgress,
}: AccountRankingSettingsProps) {
  const router = useRouter();
  const [username, setUsername] = useState(initialUsername);
  const [anonymous, setAnonymous] = useState(initialAnonymous);
  const [savedUsername, setSavedUsername] = useState(initialUsername);
  const [savedAnonymous, setSavedAnonymous] = useState(initialAnonymous);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const previewUsername = useMemo(
    () => username.replace(/\s+/g, " ").trim(),
    [username]
  );
  const showUsername = !anonymous && previewUsername.length > 0;
  const maskedUsername = maskRankingName(
    previewUsername || fallbackName || "Player"
  );
  const previewName = showUsername ? previewUsername : maskedUsername;
  const dirty =
    username.trim() !== savedUsername.trim() || anonymous !== savedAnonymous;
  const hasSpend = lifetimeGP > 0;
  const previewAvatarClass = hiddenFromRanking
    ? "hidden"
    : showUsername
      ? "public"
      : "anonymous";
  const previewBadgeClass = hiddenFromRanking
    ? "hidden"
    : showUsername
      ? "public"
      : "anonymous";
  const previewBadgeLabel = hiddenFromRanking
    ? "Hidden from ranking"
    : showUsername
      ? "Public username"
      : "Anonymous · masked name";

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !dirty) return;
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          rankingAnonymous: anonymous,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | ProfileResponse
        | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? "Could not save your ranking profile.");
        setSaving(false);
        return;
      }
      const nextUsername = data.username ?? "";
      const nextAnonymous = data.rankingAnonymous ?? anonymous;
      setUsername(nextUsername);
      setSavedUsername(nextUsername);
      setAnonymous(nextAnonymous);
      setSavedAnonymous(nextAnonymous);
      setSaved(true);
      setSaving(false);
      router.refresh();
    } catch {
      setError("Could not save your ranking profile. Please try again.");
      setSaving(false);
    }
  };

  return (
    <section className="account-card ranking-settings-card">
      <div className="ranking-settings-glow" aria-hidden="true" />
      <div className="ranking-settings-head">
        <div>
          <span className="account-card-kicker">PUBLIC RANKING PROFILE</span>
          <h2 className="account-section-title">
            Your name on the{" "}
            <span className="highlight-red">GP ranking</span>
          </h2>
          <p className="ranking-settings-intro">
            The public ranking shows how much OSRS GP each player has spent on
            completed orders. You are always in control of how your name
            appears — your email, Discord and RuneScape name are never shown.
          </p>
        </div>
        <Image
          src="/images/tiers/adventurer.webp"
          alt=""
          width={88}
          height={88}
          className="ranking-settings-mascot"
        />
      </div>

      <div className="ranking-settings-body">
        <form className="ranking-settings-form" onSubmit={save}>
          <div className="ranking-field">
            <div className="ranking-field-top">
              <label htmlFor="ranking-username" className="ranking-label">
                Public username
              </label>
              <span className="ranking-char-count">
                {previewUsername.length}/20
              </span>
            </div>
            <input
              id="ranking-username"
              type="text"
              className="ranking-input"
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                setSaved(false);
              }}
              maxLength={20}
              autoComplete="off"
              spellCheck={false}
              placeholder="Pick a username..."
              disabled={saving}
            />
            <p className="ranking-hint">
              3–20 characters: letters, numbers, spaces, _ or -. You can change
              it whenever you want.
            </p>
          </div>

          <fieldset className="ranking-privacy-fieldset">
            <legend className="ranking-label">How you appear on the ranking</legend>
            <div className="ranking-privacy-options">
              <label
                className={`ranking-privacy-option${
                  anonymous ? " selected" : ""
                }`}
              >
                <input
                  type="radio"
                  name="ranking-privacy"
                  value="anonymous"
                  checked={anonymous}
                  onChange={() => {
                    setAnonymous(true);
                    setSaved(false);
                  }}
                  disabled={saving}
                />
                <span className="ranking-privacy-icon" aria-hidden="true">
                  🎭
                </span>
                <span className="ranking-privacy-copy">
                  <span className="ranking-privacy-title">
                    Stay anonymous
                    <span className="ranking-privacy-pill">
                      Recommended · private
                    </span>
                  </span>
                  <span className="ranking-privacy-desc">
                    You appear as <strong>{maskedUsername}</strong>. Only the
                    first letter of your username is shown; the rest is hidden
                    with asterisks. Your email, Discord and RuneScape name stay
                    private.
                  </span>
                </span>
              </label>

              <label
                className={`ranking-privacy-option${
                  !anonymous ? " selected" : ""
                }`}
              >
                <input
                  type="radio"
                  name="ranking-privacy"
                  value="public"
                  checked={!anonymous}
                  onChange={() => {
                    setAnonymous(false);
                    setSaved(false);
                  }}
                  disabled={saving}
                />
                <span className="ranking-privacy-icon" aria-hidden="true">
                  ✨
                </span>
                <span className="ranking-privacy-copy">
                  <span className="ranking-privacy-title">
                    Show my username
                  </span>
                  <span className="ranking-privacy-desc">
                    You appear as{" "}
                    <strong>{previewUsername || "your chosen username"}</strong>{" "}
                    on the public ranking. Only this username is shown.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          {error && (
            <p className="ranking-save-error" role="alert">
              {error}
            </p>
          )}
          {saved && (
            <p className="ranking-save-success" role="status">
              Saved! Your ranking card is up to date.
            </p>
          )}

          <div className="ranking-form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || !dirty}
            >
              {saving ? "Saving..." : "Save changes"}
            </button>
            <Link href="/ranking" className="btn btn-secondary">
              <span>View public ranking</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </form>

        <div className="ranking-preview-wrap">
          <span className="ranking-preview-kicker">LIVE PREVIEW</span>
          <div className="ranking-preview-card">
            <div className="ranking-preview-top">
              <div
                className={`ranking-preview-avatar ${previewAvatarClass}`}
                aria-hidden="true"
              >
                {hiddenFromRanking
                  ? "🙈"
                  : showUsername
                    ? previewUsername.slice(0, 1).toUpperCase() || "?"
                    : "🎭"}
              </div>
              <div className="ranking-preview-id">
                <span className="ranking-preview-name">{previewName}</span>
                <span
                  className={`ranking-preview-badge ${previewBadgeClass}`}
                >
                  {previewBadgeLabel}
                </span>
              </div>
            </div>

            <div className="ranking-preview-stats">
              <div>
                <span className="ranking-preview-stat-label">GP spent</span>
                <span className="ranking-preview-stat-value gold">
                  {formatGP(lifetimeGP)} GP
                </span>
              </div>
              <div>
                <span className="ranking-preview-stat-label">Rank</span>
                <span className="ranking-preview-stat-value">
                  {hiddenFromRanking
                    ? "Hidden"
                    : rankingProgress
                      ? `#${rankingProgress.rank}`
                      : "Not ranked yet"}
                </span>
              </div>
            </div>

            {hiddenFromRanking ? (
              <p className="ranking-preview-note">
                Your profile is hidden from the public ranking. Other players
                cannot see your name or GP total.
              </p>
            ) : rankingProgress ? (
              <p className="ranking-preview-note">
                {showUsername
                  ? "This is exactly how other players see you on the ranking."
                  : "Only the first letter of your username is shown, followed by asterisks. This is exactly how other players see you on the ranking."}
                {rankingProgress.totalRanked > 1 && (
                  <>
                    {" "}
                    You are #{rankingProgress.rank} of{" "}
                    {rankingProgress.totalRanked} ranked players.
                  </>
                )}
              </p>
            ) : (
              <p className="ranking-preview-note">
                You are not on the ranking yet. Complete your first order to
                join — accounts with 0 GP spent are never shown publicly.
              </p>
            )}
          </div>
          <p className="ranking-preview-tip">
            💡 Tip: in anonymous mode only the first letter of your username is
            shown, followed by asterisks. You can switch between anonymous and
            public anytime.
          </p>
        </div>
      </div>
    </section>
  );
}
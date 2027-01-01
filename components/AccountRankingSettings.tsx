"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { maskRankingName } from "@/lib/ranking-name";

interface AccountRankingSettingsProps {
  username: string;
  initialAnonymous: boolean;
  hiddenFromRanking: boolean;
  fallbackName: string;
}

interface ProfileResponse {
  ok?: boolean;
  username?: string | null;
  rankingAnonymous?: boolean;
  error?: string;
}

export default function AccountRankingSettings({
  username,
  initialAnonymous,
  hiddenFromRanking,
  fallbackName,
}: AccountRankingSettingsProps) {
  const router = useRouter();
  const [anonymous, setAnonymous] = useState(initialAnonymous);
  const [savedAnonymous, setSavedAnonymous] = useState(initialAnonymous);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const publicPreview = username.trim() || fallbackName.trim() || "Player";
  const maskedPreview = maskRankingName(publicPreview);
  const dirty = anonymous !== savedAnonymous;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !dirty) return;
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const payload: { rankingAnonymous: boolean; username?: string } = {
        rankingAnonymous: anonymous,
      };
      if (!anonymous && !username.trim()) {
        payload.username = fallbackName;
      }
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as
        | ProfileResponse
        | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? "Could not save your ranking profile.");
        setSaving(false);
        return;
      }
      const nextAnonymous = data.rankingAnonymous ?? anonymous;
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
        <h2 className="account-section-title">Ranking profile</h2>
        <Image
          src="/images/tiers/iron.webp"
          alt=""
          width={88}
          height={88}
          className="ranking-settings-mascot"
        />
      </div>

      <div className="ranking-settings-body">
        <form className="ranking-settings-form" onSubmit={save}>
          <fieldset className="ranking-privacy-fieldset">
            <legend className="ranking-label">How you appear on the ranking</legend>
            <div className="ranking-privacy-options">
              <label
                className={`ranking-privacy-option${
                  anonymous ? " selected" : ""
                }`}
                title="Stay anonymous (masked username)"
              >
                <input
                  type="radio"
                  name="ranking-privacy"
                  value="anonymous"
                  aria-label="Stay anonymous (masked username)"
                  checked={anonymous}
                  onChange={() => {
                    setAnonymous(true);
                    setSaved(false);
                  }}
                  disabled={saving}
                />
                <span className="ranking-privacy-preview anonymous">
                  {maskedPreview}
                </span>
              </label>

              <label
                className={`ranking-privacy-option${
                  !anonymous ? " selected" : ""
                }`}
                title="Show my username"
              >
                <input
                  type="radio"
                  name="ranking-privacy"
                  value="public"
                  aria-label="Show my username"
                  checked={!anonymous}
                  onChange={() => {
                    setAnonymous(false);
                    setSaved(false);
                  }}
                  disabled={saving}
                />
                <span className="ranking-privacy-preview public">
                  {publicPreview}
                </span>
              </label>
            </div>
          </fieldset>

          {hiddenFromRanking && (
            <p className="ranking-hidden-note">
              Your profile is hidden from the public ranking.
            </p>
          )}

          {error && (
            <p className="ranking-save-error" role="alert">
              {error}
            </p>
          )}
          {saved && (
            <p className="ranking-save-success" role="status">
              Saved! Your ranking profile is up to date.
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
      </div>
    </section>
  );
}
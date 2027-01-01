"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { maskRankingName } from "@/lib/ranking-name";

interface AccountUsernameEditorProps {
  initialUsername: string;
  displayName: string;
  initialAnonymous: boolean;
}

interface ProfileResponse {
  ok?: boolean;
  username?: string | null;
  rankingAnonymous?: boolean;
  error?: string;
}

export default function AccountUsernameEditor({
  initialUsername,
  displayName,
  initialAnonymous,
}: AccountUsernameEditorProps) {
  const router = useRouter();
  const [usernameOverride, setUsernameOverride] = useState<{
    value: string | null;
  } | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [censored, setCensored] = useState(initialAnonymous);
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const username = usernameOverride
    ? usernameOverride.value
    : initialUsername || null;
  const shownName = username || displayName;
  const maskedPreview = maskRankingName(shownName);

  const startEdit = () => {
    setDraft(username || displayName);
    setError(null);
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
    setError(null);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: draft }),
      });
      const data = (await res.json().catch(() => null)) as
        | ProfileResponse
        | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? "Could not save your username.");
        setSaving(false);
        return;
      }
      setUsernameOverride({ value: data.username ?? null });
      setEditing(false);
      setSaving(false);
      router.refresh();
    } catch {
      setError("Could not save your username. Please try again.");
      setSaving(false);
    }
  };

  const toggleCensor = async () => {
    if (toggling) return;
    setToggleError(null);
    setToggling(true);
    const nextCensored = !censored;
    try {
      const payload: { rankingAnonymous: boolean; username?: string } = {
        rankingAnonymous: nextCensored,
      };
      if (!nextCensored && !username) {
        payload.username = displayName;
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
        setToggleError(data?.error ?? "Could not update your ranking privacy.");
        setToggling(false);
        return;
      }
      setCensored(data.rankingAnonymous ?? nextCensored);
      if (data.username !== undefined) {
        setUsernameOverride({ value: data.username });
      }
      setToggling(false);
      router.refresh();
    } catch {
      setToggleError("Could not update your ranking privacy. Please try again.");
      setToggling(false);
    }
  };

  if (editing) {
    return (
      <form className="account-name-form" onSubmit={save}>
        <div className="account-name-form-row">
          <input
            type="text"
            className="account-name-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={20}
            autoComplete="off"
            spellCheck={false}
            placeholder="Choose a username..."
            aria-label="Username"
            disabled={saving}
            autoFocus
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={saving}
          >
            {saving ? "Saving..." : "Save"}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={cancel}
            disabled={saving}
          >
            Cancel
          </button>
        </div>
        {error && (
          <p className="account-name-error" role="alert">
            {error}
          </p>
        )}
      </form>
    );
  }

  return (
    <div className="account-name-display-wrap">
      <div className="account-name-display-row">
        <h2 className="account-profile-name">{shownName}</h2>
        <button
          type="button"
          className="account-name-edit-btn"
          onClick={startEdit}
          aria-label="Change username"
          title="Change username"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </button>

        <span className="account-censor-wrap">
          <button
            type="button"
            className={`account-censor-btn${censored ? " active" : ""}`}
            onClick={toggleCensor}
            disabled={toggling}
            aria-pressed={censored}
            aria-describedby="account-censor-tooltip"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {censored ? (
                <>
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                  <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                  <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                  <path d="m1 1 22 22" />
                </>
              ) : (
                <>
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
                  <circle cx="12" cy="12" r="3" />
                </>
              )}
            </svg>
            <span>
              {toggling ? "Saving..." : "Censor username for public"}
            </span>
          </button>
          <span
            id="account-censor-tooltip"
            role="tooltip"
            className="account-censor-tooltip"
          >
            Your username will be shown as{" "}
            <strong>{censored ? maskedPreview : shownName}</strong> in public
            uses.
          </span>
        </span>
      </div>
      {toggleError && (
        <p className="account-name-error" role="alert">
          {toggleError}
        </p>
      )}
    </div>
  );
}
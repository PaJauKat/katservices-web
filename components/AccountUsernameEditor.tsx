"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

interface AccountUsernameEditorProps {
  initialUsername: string;
  displayName: string;
}

interface ProfileResponse {
  ok?: boolean;
  username?: string | null;
  error?: string;
}

export default function AccountUsernameEditor({
  initialUsername,
  displayName,
}: AccountUsernameEditorProps) {
  const router = useRouter();
  const [usernameOverride, setUsernameOverride] = useState<{
    value: string | null;
  } | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const username = usernameOverride
    ? usernameOverride.value
    : initialUsername || null;
  const shownName = username || displayName;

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
    </div>
  );
}
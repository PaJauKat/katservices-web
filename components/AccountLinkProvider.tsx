"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";

type Provider = "discord" | "google";

const PROVIDER_LABELS: Record<Provider, string> = {
  discord: "Discord",
  google: "Google",
};

/**
 * Starts Neon Auth's OAuth link flow so the provider account is attached to
 * the currently signed-in auth user instead of creating a separate account.
 */
export default function AccountLinkProvider({
  provider,
}: {
  provider: Provider;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = PROVIDER_LABELS[provider];

  const link = async () => {
    setError(null);
    setLoading(true);
    try {
      const result = await authClient.linkSocial({
        provider,
        callbackURL: `/account?linked=${provider}`,
        errorCallbackURL: `/account?link=${provider}`,
      });

      if (result?.error) {
        const err = result.error as {
          status?: number;
          message?: string;
          code?: string;
        };
        const message = err.message ?? "";
        if (
          err.status === 409 ||
          err.code === "SOCIAL_ACCOUNT_ALREADY_LINKED" ||
          /already linked/i.test(message)
        ) {
          setError(
            `That ${label} account is already linked to a different account. Sign in with ${label} instead.`
          );
        } else if (err.status === 401) {
          setError("Your session expired. Refresh the page and sign in again.");
        } else {
          setError(`Could not start linking ${label}. Please try again.`);
        }
        setLoading(false);
        return;
      }

      if (result?.data?.url && !result.data.redirect) {
        window.location.href = result.data.url;
      }
    } catch {
      setError(`Could not start linking ${label}. Please try again.`);
      setLoading(false);
    }
  };

  return (
    <span className="account-link-control">
      <button
        type="button"
        className="btn btn-secondary btn-sm account-link-btn"
        onClick={link}
        disabled={loading}
      >
        {loading ? "Redirecting..." : `Link ${label}`}
      </button>
      {error && (
        <span className="account-link-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

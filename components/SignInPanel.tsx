"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { STORE } from "@/lib/config";

type Provider = "discord" | "google";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29A11.96 11.96 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function DiscordIcon() {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
      <path
        fill="currentColor"
        d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"
      />
    </svg>
  );
}

export default function SignInPanel({
  redirectTo,
  initialError,
}: {
  redirectTo: string;
  initialError: string | null;
}) {
  const [loading, setLoading] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(initialError);

  const signIn = async (provider: Provider) => {
    setError(null);
    setLoading(provider);
    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: redirectTo,
        errorCallbackURL: "/auth/sign-in?error=oauth",
      });
      if (result?.error) {
        setError(
          result.error.message ||
            `Could not start ${provider === "discord" ? "Discord" : "Google"} sign in.`
        );
        setLoading(null);
        return;
      }
      if (result?.data?.url && !result.data.redirect) {
        window.location.href = result.data.url;
      }
    } catch {
      setError("Could not start sign in. Please try again.");
      setLoading(null);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <Image
            src="/images/kat-services-logo.png"
            alt={`${STORE.name} logo`}
            width={64}
            height={64}
            className="auth-logo"
          />
          <span className="auth-kicker">CUSTOMER ACCOUNT</span>
          <h1 className="auth-title">
            Welcome to <span className="highlight-red">{STORE.name}</span>
          </h1>
          <p className="auth-sub">
            Sign in to track your orders, unlock loyalty discounts based on
            your lifetime spend, and manage your reviews.
          </p>
        </div>

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <div className="auth-buttons">
          <button
            type="button"
            className="auth-provider-btn discord"
            onClick={() => signIn("discord")}
            disabled={loading !== null}
          >
            <span className="auth-provider-icon">
              <DiscordIcon />
            </span>
            <span className="auth-provider-label">
              {loading === "discord" ? "Redirecting..." : "Continue with Discord"}
            </span>
          </button>
          <button
            type="button"
            className="auth-provider-btn google"
            onClick={() => signIn("google")}
            disabled={loading !== null}
          >
            <span className="auth-provider-icon">
              <GoogleIcon />
            </span>
            <span className="auth-provider-label">
              {loading === "google" ? "Redirecting..." : "Continue with Google"}
            </span>
          </button>
        </div>

        <div className="auth-perks">
          <div className="auth-perk">
            <span aria-hidden="true">✦</span>
            <div>
              <b>Purchase history</b>
              <small>All your orders in one place, up to date.</small>
            </div>
          </div>
          <div className="auth-perk">
            <span aria-hidden="true">%</span>
            <div>
              <b>Loyalty discounts</b>
              <small>Automatic savings that grow with every completed order.</small>
            </div>
          </div>
          <div className="auth-perk">
            <span aria-hidden="true">★</span>
            <div>
              <b>Verified reviews</b>
              <small>Leave feedback for completed orders in one click.</small>
            </div>
          </div>
        </div>

        <p className="auth-note">
          Discord sign-in requires a verified email on your Discord account. By
          continuing you agree to us storing your basic profile (name, email and
          avatar) to manage your orders.
        </p>

        <Link href="/" className="auth-back">
          <span aria-hidden="true">←</span> Back to store
        </Link>
      </div>
    </div>
  );
}

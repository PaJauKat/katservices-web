"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth/client";

interface SessionNavUser {
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

export default function AccountNav() {
  const { data: session, isPending } = authClient.useSession();

  if (isPending) {
    return (
      <span
        className="nav-action nav-account-placeholder"
        aria-hidden="true"
      />
    );
  }

  if (session?.user) {
    const user = session.user as SessionNavUser;
    const displayName =
      user.name?.trim() || user.email?.split("@")[0] || "Account";
    const firstName = displayName.split(/\s+/)[0];
    const initial = displayName.slice(0, 1).toUpperCase() || "A";
    const avatar = user.image?.trim() || null;

    return (
      <Link
        href="/account"
        className="nav-action nav-account"
        title={`Account · ${displayName}`}
      >
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatar}
            alt=""
            className="nav-account-avatar"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span
            className="nav-account-avatar nav-account-initial"
            aria-hidden="true"
          >
            {initial}
          </span>
        )}
        <span className="nav-action-label nav-account-name">{firstName}</span>
      </Link>
    );
  }

  return (
    <Link href="/auth/sign-in" className="nav-action nav-signin">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
      <span className="nav-action-label">Sign in</span>
    </Link>
  );
}

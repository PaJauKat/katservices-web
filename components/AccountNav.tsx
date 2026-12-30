"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth/client";

export default function AccountNav() {
  const { data: session, isPending } = authClient.useSession();

  if (isPending) {
    return <span className="nav-account-placeholder" aria-hidden="true" />;
  }

  if (session?.user) {
    const firstName = session.user.name?.trim().split(/\s+/)[0] || "Account";
    return (
      <Link href="/account" className="nav-link nav-account">
        <span className="nav-account-dot" aria-hidden="true" />
        {firstName}
      </Link>
    );
  }

  return (
    <Link href="/auth/sign-in" className="nav-link nav-signin">
      Sign in
    </Link>
  );
}

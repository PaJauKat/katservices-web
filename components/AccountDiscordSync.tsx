"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * The Discord profile lookup needs the auth server's get-access-token route,
 * which requires a browser request context (Origin/Referer headers). When a
 * linked Discord account does not have its verified username stored yet, this
 * client helper triggers the sync through the API route and refreshes the page.
 */
export default function AccountDiscordSync() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    fetch("/api/account/me", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          ok?: boolean;
          account?: { user?: { discordUsername?: string | null } };
        };
      })
      .then((data) => {
        if (active && data?.ok && data.account?.user?.discordUsername) {
          router.refresh();
        }
      })
      .catch(() => {
        /* non-blocking: the account works without the username */
      });
    return () => {
      active = false;
    };
  }, [router]);

  return null;
}

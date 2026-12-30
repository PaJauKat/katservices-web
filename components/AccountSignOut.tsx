"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

export default function AccountSignOut() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const signOut = async () => {
    setLoading(true);
    try {
      await authClient.signOut();
    } catch {
      /* ignore and continue to the store */
    }
    router.push("/");
    router.refresh();
  };

  return (
    <button
      type="button"
      className="btn btn-secondary"
      onClick={signOut}
      disabled={loading}
    >
      {loading ? "Signing out..." : "Sign out"}
    </button>
  );
}

import { auth } from "@/lib/auth/server";
import type { SessionUserInput } from "@/lib/users";

/**
 * Returns the current Neon Auth user, or null when signed out / unavailable.
 * Call this in Server Components, Route Handlers and Server Actions.
 */
export async function getSessionUser(): Promise<SessionUserInput | null> {
  try {
    const { data } = await auth.getSession();
    const user = data?.user;
    if (!user?.id) return null;
    return {
      id: user.id,
      email: user.email ?? null,
      name: user.name ?? null,
      image: user.image ?? null,
    };
  } catch (err) {
    console.error(
      "Could not read auth session",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

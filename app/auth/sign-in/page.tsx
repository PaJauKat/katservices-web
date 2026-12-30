import type { Metadata } from "next";
import { redirect } from "next/navigation";
import SignInPanel from "@/components/SignInPanel";
import { STORE } from "@/lib/config";
import { getSessionUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Sign in | ${STORE.name}`,
  robots: { index: false, follow: false },
};

function safeRedirectTo(value: string | undefined): string {
  if (!value) return "/account";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/account";
  }
  return value;
}

function mapAuthError(code: string | undefined): string | null {
  if (!code) return null;
  switch (code) {
    case "email_not_found":
      return "Discord did not share an email address for your account. Make sure your Discord email is verified and try again, or use Google.";
    case "account_not_linked":
      return "This sign-in method is not linked to that account. Try the provider you originally used.";
    case "access_denied":
      return "Sign in was cancelled. You can try again whenever you are ready.";
    default:
      return "We could not complete sign in. Please try again or use the other provider.";
  }
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; redirectTo?: string }>;
}) {
  const params = await searchParams;
  const redirectTo = safeRedirectTo(
    typeof params.redirectTo === "string" ? params.redirectTo : undefined
  );

  const user = await getSessionUser();
  if (user) redirect(redirectTo);

  const initialError = mapAuthError(
    typeof params.error === "string" ? params.error : undefined
  );

  return <SignInPanel redirectTo={redirectTo} initialError={initialError} />;
}

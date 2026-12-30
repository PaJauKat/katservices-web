import { auth } from "@/lib/auth/server";

export default auth.middleware({
  loginUrl: "/auth/sign-in",
  // /cart is public, but it must still run through the middleware so the
  // OAuth callback (`?neon_auth_session_verifier=...`) can exchange the
  // verifier for a session cookie before the cart renders.
  publicRoutes: ["/cart"],
});

export const config = {
  matcher: ["/account", "/account/:path*", "/cart"],
};

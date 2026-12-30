import { createNeonAuth } from "@neon/auth/next/server";

const baseUrl = process.env.NEON_AUTH_BASE_URL;
const secret = process.env.NEON_AUTH_COOKIE_SECRET;

if (!baseUrl) {
  throw new Error(
    "NEON_AUTH_BASE_URL is missing. Run `neon env pull` and restart the server."
  );
}
if (!secret || secret.length < 32) {
  throw new Error(
    "NEON_AUTH_COOKIE_SECRET is missing or too short (minimum 32 characters)."
  );
}

export const auth = createNeonAuth({
  baseUrl,
  cookies: {
    secret,
  },
});

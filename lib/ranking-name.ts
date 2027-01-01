/**
 * Anonymous ranking display: keep only the first letter of the username and
 * replace the rest with asterisks (for example "KatPlayer" -> "K********").
 */
export function maskRankingName(input: string): string {
  const clean = input.replace(/\s+/g, " ").trim();
  const chars = Array.from(clean);
  if (chars.length === 0) return "P******";
  const first = chars[0]!.toUpperCase();
  const stars = "*".repeat(Math.max(1, chars.length - 1));
  return `${first}${stars}`;
}

export function resolveRankingDisplayName(input: {
  username: string | null;
  rankingAnonymous: boolean;
  fallbackName?: string | null;
}): { displayName: string; anonymous: boolean } {
  if (!input.rankingAnonymous && input.username) {
    return { displayName: input.username, anonymous: false };
  }
  const base = input.username || input.fallbackName || "Player";
  return { displayName: maskRankingName(base), anonymous: true };
}
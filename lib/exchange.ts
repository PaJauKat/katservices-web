import type { CurrencyCode } from "@/lib/types";

export type FiatCurrency = Exclude<CurrencyCode, "GP">;

/**
 * Exchange configuration.
 * Prices in the catalog are stored in OSRS GP (integer amounts).
 *
 * `perMillion` is how many units of each currency a single 1M GP is worth.
 * These are editable fallbacks; the live values are fetched from the
 * kat-data repo (exchange_rate file) and override them once loaded.
 */
export const EXCHANGE = {
  perMillion: {
    USD: 0.18,
    CLP: 170,
    EUR: 0.15,
  } as Record<FiatCurrency, number>,
};

/** @see https://github.com/PaJauKat/kat-data/blob/main/exchange_rate */
const RATE_URL = "https://raw.githubusercontent.com/PaJauKat/kat-data/main/exchange_rate";

export interface LiveRates {
  usdPerMillion: number | null;
  clpPerMillion: number | null;
  eurPerMillion: number | null;
}

function parseRateFile(raw: string): LiveRates {
  const out: LiveRates = { usdPerMillion: null, clpPerMillion: null, eurPerMillion: null };
  for (const line of raw.split(/\r?\n/)) {
    const idx = line.indexOf("=");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = Number(line.slice(idx + 1).trim().replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) continue;
    if (key === "usd") out.usdPerMillion = value;
    else if (key === "clp") out.clpPerMillion = value;
    else if (key === "eur") out.eurPerMillion = value;
  }
  return out;
}

export async function fetchLiveRates(timeoutMs = 5000): Promise<LiveRates> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${RATE_URL}?t=${Date.now()}`, {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error("bad rate response");
    return parseRateFile(await res.text());
  } catch {
    return { usdPerMillion: null, clpPerMillion: null, eurPerMillion: null };
  }
}

const LIVE_KEY = {
  USD: "usdPerMillion",
  CLP: "clpPerMillion",
  EUR: "eurPerMillion",
} as const;

export function isFiatCurrency(value: unknown): value is FiatCurrency {
  return value === "USD" || value === "CLP" || value === "EUR";
}

export function parseCurrency(value: unknown): CurrencyCode {
  const upper = typeof value === "string" ? value.trim().toUpperCase() : "GP";
  if (upper === "USD" || upper === "CLP" || upper === "EUR") return upper;
  return "GP";
}

/**
 * Returns the conversion rate used for a fiat currency: how many units of
 * that currency a single 1M OSRS GP is worth, plus whether it came from the
 * live kat-data feed or from the offline fallback table.
 */
export function getRatePerMillion(
  currency: FiatCurrency,
  live?: LiveRates
): { rate: number; live: boolean } {
  const liveValue = live?.[LIVE_KEY[currency]] ?? null;
  if (liveValue != null) return { rate: liveValue, live: true };
  return { rate: EXCHANGE.perMillion[currency], live: false };
}

export function gpToCurrency(gp: number, currency: CurrencyCode, live?: LiveRates): number {
  if (currency === "GP") return gp;
  const { rate } = getRatePerMillion(currency, live);
  return (gp / 1_000_000) * rate;
}

const fmt = (n: number, digitsMax: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: digitsMax });

/** Formats a raw fiat amount, e.g. `$22.50` or `CLP 1,234`. */
export function formatMoney(value: number, currency: FiatCurrency): string {
  switch (currency) {
    case "USD":
      return `$${fmt(value, 2)}`;
    case "CLP":
      return `CLP ${fmt(value, 0)}`;
    case "EUR":
      return `€${fmt(value, 2)}`;
  }
}

/** Formats a raw fiat amount including its currency code for clarity. */
export function formatMoneyWithCode(value: number, currency: FiatCurrency): string {
  switch (currency) {
    case "USD":
      return `$${fmt(value, 2)} USD`;
    case "CLP":
      return `CLP ${fmt(value, 0)}`;
    case "EUR":
      return `€${fmt(value, 2)} EUR`;
  }
}

export function formatCurrency(gp: number, currency: CurrencyCode, live?: LiveRates): string {
  if (currency === "GP") {
    if (Math.abs(gp) >= 1_000_000_000) {
      return `${fmt(gp / 1_000_000_000, 2)}B gp`;
    }
    return `${fmt(gp / 1_000_000, 1)}M gp`;
  }
  return formatMoney(gpToCurrency(gp, currency, live), currency);
}

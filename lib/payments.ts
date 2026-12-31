import {
  fetchLiveRates,
  formatCurrency,
  formatMoneyWithCode,
  getRatePerMillion,
  gpToCurrency,
  parseCurrency,
  type FiatCurrency,
  type LiveRates,
} from "@/lib/exchange";
import type { CurrencyCode } from "@/lib/types";
import {
  PAYMENT_METHOD_LABELS,
  paymentCurrencyForMethod,
  type PaymentConversion,
  type PaymentInstructions,
  type PaymentMethodId,
  type PaymentMethodOption,
} from "@/lib/payment-types";
import {
  createFlowPayment,
  createMercadoPagoPreference,
  createPaypalOrder,
  isFlowApiConfigured,
  isMercadoPagoApiConfigured,
  isPaypalApiConfigured,
} from "@/lib/payment-gateways";

/**
 * Registro de metodos de pago.
 *
 * Cada metodo se activa con variables de entorno para que el checkout muestre
 * solo los que realmente estan disponibles. Los metodos manuales (OSRS GP,
 * transferencia, crypto) funcionan sin cuenta; las pasarelas se pueden dejar
 * como solo-cuenta por defecto (o abrir a invitados con `<PREFIX>_GUEST=true`).
 *
 * Para agregar una pasarela nueva:
 * 1. Agrega su id en `lib/payment-types.ts`.
 * 2. Agrega su configuracion en `methodConfigs()` y sus instrucciones/URL en
 *    `buildPaymentInstructions()`.
 * 3. Si mas adelante integras una API (PayPal Orders, Mercado Pago Checkout
 *    Pro, etc.), reemplaza la construccion de `payUrl` por la llamada al
 *    proveedor: el checkout ya redirige a cualquier `payUrl` devuelta.
 */

const METHOD_ORDER: PaymentMethodId[] = [
  "osrsgp",
  "bank_transfer",
  "crypto",
  "paypal",
  "mercadopago",
  "binance",
  "flow",
];

interface MethodMeta {
  hint: string | null;
  badge: string;
  requiresAccount: boolean;
  configured: boolean;
}

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

function envFlag(name: string): boolean {
  const value = env(name).toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

function methodConfigs(): Record<PaymentMethodId, MethodMeta> {
  return {
    osrsgp: {
      hint: "In-game gold",
      badge: "GP",
      requiresAccount: false,
      configured: true,
    },
    bank_transfer: {
      hint: null,
      badge: "BANK",
      requiresAccount: false,
      configured: Boolean(env("PAYMENT_BANK_DETAILS")),
    },
    crypto: {
      hint: null,
      badge: "₿",
      requiresAccount: false,
      configured: Boolean(
        env("PAYMENT_CRYPTO_ADDRESS") || env("PAYMENT_CRYPTO_LINK")
      ),
    },
    paypal: {
      hint: null,
      badge: "PP",
      requiresAccount: !envFlag("PAYMENT_PAYPAL_GUEST"),
      configured: Boolean(
        isPaypalApiConfigured() ||
          env("PAYMENT_PAYPAL_LINK") ||
          env("PAYMENT_PAYPAL_ME")
      ),
    },
    mercadopago: {
      hint: null,
      badge: "MP",
      requiresAccount: !envFlag("PAYMENT_MERCADOPAGO_GUEST"),
      configured: Boolean(
        isMercadoPagoApiConfigured() || env("PAYMENT_MERCADOPAGO_LINK")
      ),
    },
    binance: {
      hint: null,
      badge: "BNB",
      requiresAccount: !envFlag("PAYMENT_BINANCE_GUEST"),
      configured: Boolean(
        env("PAYMENT_BINANCE_LINK") || env("PAYMENT_BINANCE_PAY_ID")
      ),
    },
    flow: {
      hint: null,
      badge: "FLOW",
      requiresAccount: !envFlag("PAYMENT_FLOW_GUEST"),
      configured: Boolean(
        isFlowApiConfigured() || env("PAYMENT_FLOW_LINK")
      ),
    },
  };
}

export function getPaymentMethods(): PaymentMethodOption[] {
  const configs = methodConfigs();
  return METHOD_ORDER.filter((id) => configs[id].configured).map((id) => ({
    id,
    label: PAYMENT_METHOD_LABELS[id],
    hint: configs[id].hint,
    badge: configs[id].badge,
    requiresAccount: configs[id].requiresAccount,
  }));
}

export function getPaymentMethodOption(
  id: PaymentMethodId
): PaymentMethodOption | null {
  return getPaymentMethods().find((method) => method.id === id) ?? null;
}

export function normalizeCurrency(value: unknown): CurrencyCode {
  return parseCurrency(value);
}

export interface PaymentContext {
  orderId: string;
  totalGP: number;
  currency: CurrencyCode;
  origin?: string;
  email?: string;
}

export function defaultOrigin(): string {
  return (process.env.APP_URL ?? "https://services.pajau.cl")
    .trim()
    .replace(/\/+$/, "");
}

export function defaultPaymentEmail(): string {
  return env("PAYMENT_CONTACT_EMAIL") || "orders@services.pajau.cl";
}

function buildPlaceholderValues(
  ctx: PaymentContext,
  live: LiveRates,
  payCurrency: CurrencyCode,
  conversion: PaymentConversion | null
): Record<string, string> {
  const totalGP = Math.max(0, Math.round(ctx.totalGP));
  const currency = ctx.currency;
  const usd = gpToCurrency(totalGP, "USD", live);
  const eur = gpToCurrency(totalGP, "EUR", live);
  const clp = gpToCurrency(totalGP, "CLP", live);
  const displayValue = gpToCurrency(totalGP, currency, live);
  const fiatCurrency: FiatCurrency = currency === "GP" ? "USD" : currency;

  const gpFormatted = `${totalGP.toLocaleString("en-US")} GP`;
  const amount =
    currency === "GP"
      ? String(totalGP)
      : currency === "CLP"
        ? String(Math.round(displayValue))
        : displayValue.toFixed(2);
  const fiatAmount =
    fiatCurrency === "CLP"
      ? String(Math.round(clp))
      : fiatCurrency === "EUR"
        ? eur.toFixed(2)
        : usd.toFixed(2);

  const paymentAmount =
    payCurrency === "GP"
      ? String(totalGP)
      : payCurrency === "CLP"
        ? String(Math.round(gpToCurrency(totalGP, "CLP", live)))
        : gpToCurrency(totalGP, payCurrency, live).toFixed(2);
  const paymentFormatted =
    payCurrency === "GP"
      ? gpFormatted
      : formatMoneyWithCode(
          conversion?.amount ?? gpToCurrency(totalGP, payCurrency, live),
          payCurrency
        );

  return {
    orderId: ctx.orderId,
    totalGP: String(totalGP),
    gpAmount: String(totalGP),
    gpFormatted,
    currency,
    amount,
    amountFormatted:
      currency === "GP" ? gpFormatted : formatCurrency(totalGP, currency, live),
    fiatAmount,
    fiatFormatted: formatCurrency(totalGP, fiatCurrency, live),
    amountUSD: usd.toFixed(2),
    amountEUR: eur.toFixed(2),
    amountCLP: String(Math.round(clp)),
    usdFormatted: `$${usd.toFixed(2)}`,
    eurFormatted: `€${eur.toFixed(2)}`,
    clpFormatted: `CLP ${Math.round(clp).toLocaleString("en-US")}`,
    paymentCurrency: payCurrency,
    paymentAmount,
    paymentFormatted,
  };
}

function fillPlaceholders(
  template: string,
  values: Record<string, string>,
  encode: boolean
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return match;
    return encode ? encodeURIComponent(values[key]) : values[key];
  });
}

function safeHttpUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function fillLines(
  raw: string,
  values: Record<string, string>
): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => fillPlaceholders(line.trim(), values, false))
    .filter(Boolean);
}

export async function buildPaymentInstructions(
  methodId: PaymentMethodId,
  ctx: PaymentContext
): Promise<PaymentInstructions> {
  // Tasas en vivo con timeout corto; si fallan se usan las de respaldo.
  const live = await fetchLiveRates(2000);
  const totalGP = Math.max(0, Math.round(ctx.totalGP));
  const payCurrency = paymentCurrencyForMethod(methodId, ctx.currency);
  let conversion: PaymentConversion | null = null;
  if (payCurrency !== "GP") {
    const rateInfo = getRatePerMillion(payCurrency, live);
    conversion = {
      currency: payCurrency,
      amount: gpToCurrency(totalGP, payCurrency, live),
      ratePerMillion: rateInfo.rate,
      rateLive: rateInfo.live,
    };
  }
  const values = buildPlaceholderValues(ctx, live, payCurrency, conversion);
  const label = PAYMENT_METHOD_LABELS[methodId];
  const origin = (ctx.origin || defaultOrigin()).replace(/\/+$/, "");
  const email = ctx.email || defaultPaymentEmail();

  let lines: string[] = [];
  let payUrl: string | null = null;
  let payLabel: string | null = null;

  switch (methodId) {
    case "osrsgp": {
      lines.push(`Send ${values.gpFormatted} in OSRS GP.`);
      const rsn = env("PAYMENT_OSRS_RSN");
      if (rsn) {
        lines.push(`Trade RSN: ${fillPlaceholders(rsn, values, false)}`);
      } else {
        lines.push("We'll reach out to arrange the trade.");
      }
      lines.push(`Reference: #${values.orderId}`);
      break;
    }

    case "bank_transfer": {
      lines.push(`Transfer ${values.paymentFormatted}.`);
      const details = env("PAYMENT_BANK_DETAILS");
      if (details) lines.push(...fillLines(details, values));
      lines.push(`Reference: #${values.orderId}`);
      break;
    }

    case "crypto": {
      lines.push(`Send ${values.paymentFormatted} in crypto.`);
      const network = env("PAYMENT_CRYPTO_NETWORK");
      if (network) {
        lines.push(`Network: ${fillPlaceholders(network, values, false)}`);
      }
      const address = env("PAYMENT_CRYPTO_ADDRESS");
      if (address) {
        lines.push(`Wallet: ${fillPlaceholders(address, values, false)}`);
      }
      const link = env("PAYMENT_CRYPTO_LINK");
      if (link) {
        payUrl = safeHttpUrl(fillPlaceholders(link, values, true));
        payLabel = "Pay with crypto";
      }
      lines.push(`Reference: #${values.orderId}`);
      break;
    }

    case "paypal": {
      lines.push(`Pay ${values.paymentFormatted}.`);
      if (isPaypalApiConfigured()) {
        payUrl = await createPaypalOrder({
          orderId: values.orderId,
          amountUSD: values.amountUSD,
          origin,
        });
        if (!payUrl) {
          throw new Error("Could not create PayPal payment.");
        }
        payLabel = "Pay with PayPal";
      } else {
        const link = env("PAYMENT_PAYPAL_LINK");
        if (link) {
          payUrl = safeHttpUrl(fillPlaceholders(link, values, true));
          payLabel = "Pay with PayPal";
        } else {
          const handle = env("PAYMENT_PAYPAL_ME")
            .replace(/^@+/, "")
            .replace(/^https?:\/\/(www\.)?paypal\.me\//i, "")
            .replace(/\/+$/, "");
          if (handle) {
            payUrl = safeHttpUrl(
              `https://paypal.me/${encodeURIComponent(handle)}/${values.amountUSD}USD`
            );
            payLabel = "Pay with PayPal";
          }
        }
      }
      lines.push(`Reference: #${values.orderId}`);
      break;
    }

    case "mercadopago": {
      lines.push(`Pay ${values.paymentFormatted}.`);
      if (isMercadoPagoApiConfigured()) {
        payUrl = await createMercadoPagoPreference({
          orderId: values.orderId,
          amountCLP: values.amountCLP,
          origin,
          email,
        });
        if (!payUrl) {
          throw new Error("Could not create Mercado Pago payment.");
        }
        payLabel = "Pay with Mercado Pago";
      } else {
        const link = env("PAYMENT_MERCADOPAGO_LINK");
        if (link) {
          payUrl = safeHttpUrl(fillPlaceholders(link, values, true));
          payLabel = "Pay with Mercado Pago";
        }
      }
      lines.push(`Reference: #${values.orderId}`);
      break;
    }

    case "binance": {
      lines.push(`Pay ${values.paymentFormatted}.`);
      const payId = env("PAYMENT_BINANCE_PAY_ID");
      if (payId) {
        lines.push(
          `Binance Pay ID: ${fillPlaceholders(payId, values, false)}`
        );
      }
      const link = env("PAYMENT_BINANCE_LINK");
      if (link) {
        payUrl = safeHttpUrl(fillPlaceholders(link, values, true));
        payLabel = "Pay with Binance Pay";
      }
      lines.push(`Reference: #${values.orderId}`);
      break;
    }

    case "flow": {
      lines.push(`Pay ${values.paymentFormatted}.`);
      if (isFlowApiConfigured()) {
        payUrl = await createFlowPayment({
          orderId: values.orderId,
          amountCLP: values.amountCLP,
          origin,
          email,
        });
        if (!payUrl) {
          throw new Error("Could not create Flow payment.");
        }
        payLabel = "Pay with Flow";
      } else {
        const link = env("PAYMENT_FLOW_LINK");
        if (link) {
          payUrl = safeHttpUrl(fillPlaceholders(link, values, true));
          payLabel = "Pay with Flow";
        }
      }
      lines.push(`Reference: #${values.orderId}`);
      break;
    }
  }

  return { methodId, label, lines, payUrl, payLabel, conversion };
}

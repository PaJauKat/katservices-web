import type { CurrencyCode } from "@/lib/types";

export type PaymentMethodId =
  | "osrsgp"
  | "bank_transfer"
  | "crypto"
  | "paypal"
  | "mercadopago"
  | "binance"
  | "flow";

export type PaymentStatus = "unpaid" | "paid";

export interface PaymentMethodOption {
  id: PaymentMethodId;
  label: string;
  hint: string | null;
  badge: string;
  requiresAccount: boolean;
}

/**
 * Snapshot of the OSRS GP -> fiat conversion used to build a payment.
 * `ratePerMillion` is how many units of `currency` one 1M GP is worth.
 */
export interface PaymentConversion {
  currency: Exclude<CurrencyCode, "GP">;
  amount: number;
  ratePerMillion: number;
  rateLive: boolean;
}

export interface PaymentInstructions {
  methodId: PaymentMethodId;
  label: string;
  lines: string[];
  payUrl: string | null;
  payLabel: string | null;
  conversion: PaymentConversion | null;
}

/**
 * Currency a payment method actually charges. Prices are always defined in
 * OSRS GP; fiat methods convert from GP using the current exchange rate.
 */
export function paymentCurrencyForMethod(
  methodId: PaymentMethodId,
  orderCurrency: CurrencyCode
): CurrencyCode {
  switch (methodId) {
    case "osrsgp":
      return "GP";
    case "paypal":
      return "USD";
    case "mercadopago":
    case "flow":
      return "CLP";
    case "bank_transfer":
    case "crypto":
    case "binance":
      return orderCurrency === "GP" ? "USD" : orderCurrency;
  }
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodId, string> = {
  osrsgp: "OSRS GP",
  bank_transfer: "Bank transfer",
  crypto: "Crypto",
  paypal: "PayPal",
  mercadopago: "Mercado Pago",
  binance: "Binance Pay",
  flow: "Flow",
};

export function isPaymentMethodId(value: unknown): value is PaymentMethodId {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(PAYMENT_METHOD_LABELS, value)
  );
}

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return value === "paid" || value === "unpaid";
}

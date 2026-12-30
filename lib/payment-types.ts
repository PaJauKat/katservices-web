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

export interface PaymentInstructions {
  methodId: PaymentMethodId;
  label: string;
  lines: string[];
  payUrl: string | null;
  payLabel: string | null;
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

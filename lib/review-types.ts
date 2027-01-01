import type { PaymentMethodId, PaymentStatus } from "@/lib/payment-types";
import type { CurrencyCode } from "@/lib/types";

export type OrderStatus = "pending" | "completed";

/**
 * Customer-facing lifecycle derived from `status` + `paymentStatus`:
 * pending_payment -> paid -> completed. Cancelling a pending order deletes it.
 */
export type OrderLifecycleState = "pending_payment" | "paid" | "completed";

export function getOrderState(
  order: Pick<OrderRecord, "status" | "paymentStatus">
): OrderLifecycleState {
  if (order.status === "completed") return "completed";
  if (order.paymentStatus === "paid") return "paid";
  return "pending_payment";
}

export function orderStateLabel(state: OrderLifecycleState): string {
  switch (state) {
    case "pending_payment":
      return "Pending payment";
    case "paid":
      return "Paid";
    case "completed":
      return "Completed";
  }
}

export type ReviewStatus = "pending" | "approved" | "hidden";

export interface OrderItemSnapshot {
  name: string;
  meta?: string | null;
  qty: number;
  lineGP: number;
}

export interface OrderImage {
  id: string;
  /** Ruta dentro del almacenamiento privado (nunca se expone al cliente). */
  pathname: string;
  contentType: string;
  size: number;
  alt: string;
  uploadedAt: string;
}

export interface ReviewRecord {
  id: string;
  rating: number;
  feedback: string;
  displayName: string | null;
  anonymous: boolean;
  createdAt: string;
  status: ReviewStatus;
}

export interface OrderAccountInfo {
  id: string;
  email: string | null;
  name: string | null;
  discordUsername: string | null;
}

export interface OrderRecord {
  id: string;
  createdAt: string;
  discord: string;
  currency: string;
  /** Chosen after placing the order; null while the customer hasn't picked one. */
  paymentMethod: PaymentMethodId | null;
  paymentStatus: PaymentStatus;
  paymentUrl?: string | null;
  /** Snapshot of the fiat conversion used for the last generated payment. */
  paymentCurrency?: CurrencyCode | null;
  paymentAmount?: number | null;
  paymentRate?: number | null;
  items: OrderItemSnapshot[];
  /** Subtotal before the loyalty discount, in GP. */
  subtotalGP: number;
  /** Loyalty discount snapshot in basis points (1% = 100 bps). */
  discountBps: number;
  /** Loyalty discount amount, in GP. */
  discountGP: number;
  /** Final total after the loyalty discount, in GP. */
  totalGP: number;
  tierKey?: string | null;
  status: OrderStatus;
  completedAt?: string | null;
  /** Token en claro: solo se usa en el panel privado de administración y en la cuenta del cliente. */
  reviewToken?: string | null;
  reviewTokenHash?: string | null;
  reviewTokenCreatedAt?: string | null;
  reviewTokenExpiresAt?: string | null;
  images: OrderImage[];
  review?: ReviewRecord | null;
  userId?: string | null;
  /** Datos de la cuenta vinculada al pedido (solo admin / dueño). */
  account?: OrderAccountInfo | null;
}

export interface PublicReviewImage {
  id: string;
  url: string;
  alt: string;
}

export interface PublicReview {
  orderId: string;
  rating: number;
  feedback: string;
  displayName: string;
  anonymous: boolean;
  createdAt: string;
  serviceNames: string[];
  images: PublicReviewImage[];
}

export interface ReviewStats {
  count: number;
  average: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface LoyaltyTier {
  key: string;
  name: string;
  minLifetimeGp: number;
  /** Discount in basis points (1% = 100 bps). */
  discountBps: number;
  color: string;
  description: string | null;
  sortOrder: number;
  active: boolean;
}

export interface TierSummary {
  lifetimeGP: number;
  current: LoyaltyTier;
  next: LoyaltyTier | null;
  progressPercent: number;
  gpToNext: number;
  discountPercent: number;
}

export interface AccountSummary {
  user: {
    id: string;
    email: string | null;
    name: string | null;
    image: string | null;
    discordUsername: string | null;
    discordId: string | null;
    /** Public ranking username chosen by the customer (optional). */
    username: string | null;
    /** Whether the customer appears with an anonymous masked username in the ranking. */
    rankingAnonymous: boolean;
    /** Whether the customer is completely hidden from the public ranking. */
    rankingHidden: boolean;
    /** Whether a Discord identity is linked to the auth account. */
    discordLinked: boolean;
    /** Whether a Google identity is linked to the auth account. */
    googleLinked: boolean;
    createdAt: string;
  };
  tier: TierSummary;
  tiers: LoyaltyTier[];
}

export function formatGP(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n < 1_000_000) {
    return `${Math.round(n / 1_000).toLocaleString("en-US")}K`;
  }
  if (n >= 1_000_000_000) {
    const billions = Math.round((n / 1_000_000_000) * 10) / 10;
    return `${Number.isInteger(billions) ? billions.toFixed(0) : billions.toFixed(1)}B`;
  }
  const millions = Math.round((n / 1_000_000) * 10) / 10;
  return `${Number.isInteger(millions) ? millions.toFixed(0) : millions.toFixed(1)}M`;
}

export function formatGPExact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  return `${Math.round(n).toLocaleString("en-US")} GP`;
}

export function formatDiscountPercent(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

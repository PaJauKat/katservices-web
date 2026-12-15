export type OrderStatus = "pending" | "completed";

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

export interface OrderRecord {
  id: string;
  createdAt: string;
  discord: string;
  currency: string;
  items: OrderItemSnapshot[];
  totalGP: number;
  status: OrderStatus;
  completedAt?: string | null;
  /** Token en claro: solo se usa en el panel privado de administración. */
  reviewToken?: string | null;
  reviewTokenHash?: string | null;
  reviewTokenCreatedAt?: string | null;
  reviewTokenExpiresAt?: string | null;
  images: OrderImage[];
  review?: ReviewRecord | null;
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

export function formatGP(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n < 1_000_000) {
    return `${Math.round(n / 1_000).toLocaleString("en-US")}K`;
  }
  const millions = Math.round((n / 1_000_000) * 10) / 10;
  return `${Number.isInteger(millions) ? millions.toFixed(0) : millions.toFixed(1)}M`;
}

import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import Stars from "@/components/Stars";
import ReviewForm from "@/components/ReviewForm";
import ReviewGallery from "@/components/ReviewGallery";
import DiscordButton from "@/components/DiscordButton";
import { STORE } from "@/lib/config";
import { getOrderByReviewToken } from "@/lib/reviews";
import { bundleRangeLabel, decodeBundleMeta } from "@/lib/ca-bundles";
import {
  formatDiscountPercent,
  formatGP,
  type OrderRecord,
} from "@/lib/review-types";

export const dynamic = "force-dynamic";

async function resolveBaseUrl(): Promise<string> {
  const configured = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return "";
  const proto =
    h.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https");
  return `${proto}://${host}`;
}

function itemMetaLabel(meta: string | null | undefined): string | null {
  const bundle = decodeBundleMeta(meta);
  if (bundle) {
    return `${bundle.taskCount} tasks · ${bundleRangeLabel(
      bundle.fromTier,
      bundle.toTier
    )}`;
  }
  return meta ?? null;
}

function reviewMetaDescription(order: OrderRecord): string {
  const items = order.items
    .slice(0, 8)
    .map((item) => {
      const meta = itemMetaLabel(item.meta);
      return `${item.name}${meta ? ` (${meta})` : ""} x${item.qty}`;
    });
  if (order.items.length > 8) items.push(`+${order.items.length - 8} more`);
  const description = [
    `Order #${order.id} completed`,
    items.length > 0 ? `Services: ${items.join(", ")}` : null,
    `Total: ${formatGP(order.totalGP)} GP`,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");
  return description.length > 420
    ? `${description.slice(0, 417)}...`
    : description;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const lookup = await getOrderByReviewToken(token).catch(() => null);
  const available = Boolean(
    lookup &&
      (lookup.order.review ||
        (lookup.order.status === "completed" &&
          new Date(lookup.tokenRecord.expiresAt).getTime() > Date.now()))
  );

  if (!lookup || !available) {
    return {
      title: `Review link unavailable | ${STORE.name}`,
      description: "This review link is invalid or has expired.",
      robots: { index: false, follow: false },
    };
  }

  const order = lookup.order;
  const baseUrl = await resolveBaseUrl();
  const title = `Order #${order.id} completed | ${STORE.name}`;
  const description = reviewMetaDescription(order);
  const images = order.images.slice(0, 4).map((img) => ({
    url: `${baseUrl}/api/review/${encodeURIComponent(token)}/media/${img.id}`,
    alt: img.alt || `Order #${order.id} proof of completion`,
  }));

  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title,
      description,
      type: "website",
      siteName: STORE.name,
      images: images.length > 0 ? images : undefined,
    },
    twitter: {
      card: images.length > 0 ? "summary_large_image" : "summary",
      title,
      description,
      images: images.length > 0 ? images.map((img) => img.url) : undefined,
    },
  };
}

function KatarinaThanks({ alt }: { alt: string }) {
  return (
    <div className="review-hero-art">
      <div className="review-hero-glow" aria-hidden="true" />
      <div className="review-hero-frame">
        <Image
          src="/images/katarina-thanks.jpg"
          alt={alt}
          width={420}
          height={420}
          className="review-hero-img"
          priority
        />
      </div>
      <span className="review-float-heart heart-1" aria-hidden="true">
        ♥
      </span>
      <span className="review-float-heart heart-2" aria-hidden="true">
        ♥
      </span>
      <span className="review-float-sparkle sparkle-1" aria-hidden="true">
        ✦
      </span>
    </div>
  );
}

function Unavailable({ title, message }: { title: string; message: string }) {
  return (
    <div className="review-page">
      <div className="review-unavailable">
        <div className="review-unavailable-art">
          <Image
            src="/images/kat-services-logo.png"
            alt={`${STORE.name} logo`}
            width={96}
            height={96}
          />
        </div>
        <h1 className="review-unavailable-title">{title}</h1>
        <p className="review-unavailable-text">{message}</p>
        <div className="review-unavailable-actions">
          <Link href="/" className="btn btn-primary">
            <span>Back to store</span>
            <span aria-hidden="true">→</span>
          </Link>
          <DiscordButton className="btn btn-discord" label="Contact on Discord" />
        </div>
      </div>
    </div>
  );
}

function OrderSummaryCard({ order }: { order: OrderRecord }) {
  return (
    <section className="review-panel">
      <div className="review-panel-heading">
        <span className="review-panel-kicker">YOUR ORDER</span>
        <h2 className="review-panel-title">What you bought</h2>
      </div>
      <ul className="review-order-items">
        {order.items.map((item, idx) => {
          const meta = itemMetaLabel(item.meta);
          return (
            <li className="review-order-item" key={`${item.name}-${idx}`}>
              <div className="review-item-main">
                <span className="review-item-name">{item.name}</span>
                {meta && <span className="review-item-meta">{meta}</span>}
              </div>
              <div className="review-item-right">
                <span className="review-item-qty">x{item.qty}</span>
                <span className="review-item-price">{formatGP(item.lineGP)} GP</span>
              </div>
            </li>
          );
        })}
      </ul>
      {order.discountGP > 0 && (
        <>
          <div className="review-total-row review-total-subtle">
            <span>Subtotal</span>
            <span>{formatGP(order.subtotalGP)} GP</span>
          </div>
          <div className="review-total-row review-total-discount">
            <span>
              Loyalty discount ({formatDiscountPercent(order.discountBps)})
            </span>
            <span>-{formatGP(order.discountGP)} GP</span>
          </div>
        </>
      )}
      <div className="review-total-row">
        <span>Total</span>
        <strong>{formatGP(order.totalGP)} GP</strong>
      </div>
    </section>
  );
}

export default async function ReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const lookup = await getOrderByReviewToken(token);

  if (!lookup) {
    return (
      <Unavailable
        title="This link isn't valid"
        message="We couldn't find a review page for this link. Double-check the URL or message us on Discord and we'll help you out."
      />
    );
  }

  const { order, tokenRecord } = lookup;

  const images = (order.images || []).map((img) => ({
    id: img.id,
    url: `/api/review/${encodeURIComponent(token)}/media/${img.id}`,
    alt: img.alt,
  }));

  // Ya dejo su feedback: mostramos la confirmacion en modo lectura.
  if (order.review) {
    const review = order.review;
    return (
      <div className="review-page">
        <section className="review-hero">
          <div className="review-hero-copy">
            <div className="review-hero-badge">
              <span className="pulse-dot"></span>
              FEEDBACK RECEIVED
            </div>
            <h1 className="review-hero-title">
              Thank you for your <span className="highlight">feedback!</span>
            </h1>
            <p className="review-hero-sub">
              We truly appreciate you taking the time to share your experience
              with {STORE.name}. Order <strong>#{order.id}</strong>.
            </p>
          </div>
          <KatarinaThanks alt="Katarina thanking you for your feedback" />
        </section>

        <div className="review-layout review-layout-single">
          <section className="review-panel review-submitted-card">
            <div className="review-submitted-top">
              <Stars rating={review.rating} size="lg" />
              <span className={`review-status-pill ${review.status}`}>
                {review.status === "approved"
                  ? "Published"
                  : review.status === "hidden"
                  ? "Hidden"
                  : "Pending approval"}
              </span>
            </div>
            <p className="review-submitted-text">
              &ldquo;{review.feedback}&rdquo;
            </p>
            <p className="review-submitted-author">
              — {review.anonymous ? "Anonymous" : review.displayName}
            </p>
            {review.status === "pending" && (
              <p className="review-note">
                Your review was received and will appear on our public reviews
                page after a quick check. Thank you! 💖
              </p>
            )}
            {images.length > 0 && (
              <div className="review-submitted-gallery">
                <span className="review-panel-kicker">PROOF OF COMPLETION</span>
                <ReviewGallery images={images} />
              </div>
            )}
            <div className="review-submitted-actions">
              <Link href="/" className="btn btn-primary">
                <span>Back to store</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link href="/reviews" className="btn btn-secondary">
                See reviews
              </Link>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const expired =
    new Date(tokenRecord.expiresAt).getTime() <= Date.now() ||
    order.status !== "completed";

  if (expired) {
    return (
      <Unavailable
        title="This review link has expired"
        message="Review links are private and expire after a while. If you still want to leave feedback, message us on Discord and we'll send you a fresh link."
      />
    );
  }

  return (
    <div className="review-page">
      <section className="review-hero">
        <div className="review-hero-copy">
          <div className="review-hero-badge">
            <span className="pulse-dot"></span>
            ORDER COMPLETED
          </div>
          <h1 className="review-hero-title">
            Thank you for your <span className="highlight">purchase!</span>
          </h1>
          <p className="review-hero-sub">
            Your order <strong>#{order.id}</strong> is all done
            {order.discord ? `, ${order.discord}` : ""}. We gave it our best —
            now we&apos;d love to hear what you think! 💖
          </p>
          <div className="review-hero-tags">
            <span className="review-tag">✓ Verified order</span>
            <span className="review-tag">🔒 Private link</span>
            <span className="review-tag">✦ {formatGP(order.totalGP)} GP</span>
          </div>
        </div>
        <KatarinaThanks alt="Katarina thanking you for your purchase" />
      </section>

      <div className="review-layout">
        <div className="review-main">
          {images.length > 0 && (
            <section className="review-panel">
              <div className="review-panel-heading">
                <span className="review-panel-kicker">PROOF OF COMPLETION</span>
                <h2 className="review-panel-title">What we did for you</h2>
              </div>
              <ReviewGallery images={images} />
            </section>
          )}
          <OrderSummaryCard order={order} />
        </div>

        <aside className="review-side">
          <section className="review-panel review-feedback-card">
            <div className="review-panel-heading">
              <span className="review-panel-kicker">YOUR FEEDBACK</span>
              <h2 className="review-panel-title">How did we do?</h2>
              <p className="review-panel-sub">
                Your review will appear right away on our public reviews page
                with a Verified order badge.
              </p>
            </div>
            <ReviewForm
              token={token}
              defaultName={
                order.account?.discordUsername ||
                order.account?.name ||
                order.discord ||
                ""
              }
            />
          </section>
        </aside>
      </div>
    </div>
  );
}

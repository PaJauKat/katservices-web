import type { Metadata } from "next";
import Link from "next/link";
import Stars from "@/components/Stars";
import ReviewCard from "@/components/ReviewCard";
import DiscordButton from "@/components/DiscordButton";
import { STORE } from "@/lib/config";
import { computeReviewStats, listPublicReviews } from "@/lib/reviews";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Reviews | ${STORE.name}`,
  description:
    "Verified reviews from KatServices customers. Every review comes from a completed OSRS service order.",
};

export default async function ReviewsPage() {
  const reviews = await listPublicReviews();
  const stats = computeReviewStats(reviews);

  const jsonLd =
    reviews.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "Organization",
          name: STORE.name,
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: stats.average,
            reviewCount: stats.count,
            bestRating: 5,
            worstRating: 1,
          },
          review: reviews.slice(0, 20).map((r) => ({
            "@type": "Review",
            reviewRating: {
              "@type": "Rating",
              ratingValue: r.rating,
              bestRating: 5,
              worstRating: 1,
            },
            author: { "@type": "Person", name: r.displayName },
            reviewBody: r.feedback,
            datePublished: r.createdAt,
          })),
        }
      : null;

  return (
    <div className="reviews-page">
      <Link href="/" className="back-link">
        <span>←</span> Back to store
      </Link>

      <div className="section-header">
        <div className="header-badge">VERIFIED REVIEWS</div>
        <h1 className="section-title">
          What our <span className="highlight-red">clients say</span>
        </h1>
        <p className="section-sub">
          Every review below comes from a completed order with a private,
          one-time feedback link. No fake reviews, ever.
        </p>
      </div>

      {reviews.length === 0 ? (
        <div className="empty-state reviews-empty">
          <div className="empty-icon">🦊</div>
          <h3>No reviews yet</h3>
          <p>
            Completed orders receive a private thank-you link to leave feedback.
            Verified reviews will show up here soon!
          </p>
          <div style={{ marginTop: 18 }}>
            <DiscordButton className="btn btn-discord" label="Ask us on Discord" />
          </div>
        </div>
      ) : (
        <>
          <div className="reviews-overview">
            <div className="reviews-overview-score">
              <span className="reviews-score-num">
                {stats.average.toFixed(1)}
              </span>
              <Stars rating={stats.average} size="lg" />
              <span className="reviews-score-count">
                {stats.count} verified {stats.count === 1 ? "review" : "reviews"}
              </span>
            </div>
            <div className="rating-bars">
              {([5, 4, 3, 2, 1] as const).map((n) => {
                const pct =
                  stats.count > 0
                    ? Math.round((stats.distribution[n] / stats.count) * 100)
                    : 0;
                return (
                  <div className="rating-bar-row" key={n}>
                    <span className="rating-bar-label">{n} ★</span>
                    <div className="rating-bar-track">
                      <div
                        className="rating-bar-fill"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="rating-bar-pct">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="reviews-grid reviews-grid-public">
            {reviews.map((review) => (
              <ReviewCard key={review.orderId} review={review} />
            ))}
          </div>
        </>
      )}

      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
          }}
        />
      )}
    </div>
  );
}

import Stars from "@/components/Stars";
import ReviewGallery from "@/components/ReviewGallery";
import type { PublicReview } from "@/lib/review-types";

function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function ReviewCard({ review }: { review: PublicReview }) {
  const initial = review.displayName.trim().charAt(0).toUpperCase() || "K";
  return (
    <article className="review-card">
      <div className="review-card-head">
        <div className="review-avatar" aria-hidden="true">
          {review.anonymous ? "🦊" : initial}
        </div>
        <div className="review-identity">
          <div className="review-name-row">
            <span className="review-name">{review.displayName}</span>
            <span className="verified-badge">
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
              Verified order
            </span>
          </div>
          <span className="review-date">
            {formatReviewDate(review.createdAt)} · Order #{review.orderId}
          </span>
        </div>
      </div>

      <Stars rating={review.rating} />

      <p className="review-text">{review.feedback}</p>

      {review.serviceNames.length > 0 && (
        <div className="review-services">
          {review.serviceNames.map((name) => (
            <span className="service-chip" key={name}>
              {name}
            </span>
          ))}
        </div>
      )}

      {review.images.length > 0 && <ReviewGallery images={review.images} />}
    </article>
  );
}

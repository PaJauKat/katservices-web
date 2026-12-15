"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Stars from "@/components/Stars";
import ReviewCard from "@/components/ReviewCard";
import type { PublicReview, ReviewStats } from "@/lib/review-types";

interface ReviewsResponse {
  ok: boolean;
  reviews: PublicReview[];
  stats: ReviewStats;
}

export default function ReviewsShowcase() {
  const [data, setData] = useState<ReviewsResponse | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/reviews?limit=3")
      .then((res) => res.json())
      .then((json: ReviewsResponse) => {
        if (alive && json?.ok && Array.isArray(json.reviews)) setData(json);
      })
      .catch(() => {
        /* la seccion simplemente no se muestra */
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!data || data.reviews.length === 0) return null;

  return (
    <section id="reviews" className="section reviews-section">
      <div className="section-header">
        <div className="header-badge">VERIFIED REVIEWS</div>
        <h2 className="section-title">
          Trusted by <span className="highlight-red">real clients</span>
        </h2>
        <p className="section-sub">
          Every review comes from a completed order with a private, one-time
          link.
        </p>
      </div>

      <div className="reviews-summary">
        <div className="reviews-rating-big">
          <span className="reviews-rating-number">
            {data.stats.average.toFixed(1)}
          </span>
          <Stars rating={data.stats.average} size="md" />
          <span className="reviews-rating-count">
            from {data.stats.count} verified{" "}
            {data.stats.count === 1 ? "review" : "reviews"}
          </span>
        </div>
        <Link href="/reviews" className="btn btn-secondary">
          <span>Read all reviews</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      <div className="reviews-grid">
        {data.reviews.map((review) => (
          <ReviewCard key={review.orderId} review={review} />
        ))}
      </div>
    </section>
  );
}

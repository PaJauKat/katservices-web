"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const RATING_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Great",
  5: "Amazing!",
};

export default function ReviewForm({
  token,
  defaultName,
}: {
  token: string;
  defaultName: string;
}) {
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [anonymous, setAnonymous] = useState(false);
  const [displayName, setDisplayName] = useState(defaultName);
  const [feedback, setFeedback] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "success">(
    "idle"
  );
  const [error, setError] = useState("");

  const shown = hover || rating;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (rating < 1) {
      setError("Please select a star rating.");
      return;
    }
    const text = feedback.trim();
    if (text.length < 5) {
      setError("Please write at least 5 characters of feedback.");
      return;
    }
    if (!anonymous && displayName.trim().length < 2) {
      setError("Enter a display name (2+ characters) or choose Anonymous.");
      return;
    }

    setStatus("loading");
    try {
      const res = await fetch(`/api/review/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          feedback: text,
          displayName: anonymous ? "" : displayName.trim(),
          anonymous,
          website,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatus("error");
        setError(data.error ?? "Could not submit feedback. Please try again.");
        return;
      }
      setStatus("success");
      router.refresh();
    } catch {
      setStatus("error");
      setError("Network error. Please try again.");
    }
  };

  if (status === "success") {
    return (
      <div className="review-form-success">
        <div className="review-success-icon" aria-hidden="true">
          ✓
        </div>
        <h3>Thank you! 💖</h3>
        <p>Your feedback was sent successfully. We appreciate you!</p>
      </div>
    );
  }

  return (
    <form className="review-form" onSubmit={submit} noValidate>
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        className="hp-field"
        aria-hidden="true"
      />

      <div className="form-field">
        <label className="field-label" id="rating-label">
          How was your experience?
        </label>
        <div
          className="star-picker"
          role="radiogroup"
          aria-labelledby="rating-label"
        >
          {[1, 2, 3, 4, 5].map((i) => (
            <button
              type="button"
              key={i}
              className={`star-pick${i <= shown ? " active" : ""}`}
              onClick={() => setRating(i)}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(0)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(0)}
              role="radio"
              aria-checked={rating === i}
              aria-label={`${i} star${i === 1 ? "" : "s"}`}
            >
              ★
            </button>
          ))}
          <span className="star-caption">
            {shown ? RATING_LABELS[shown] : "Tap a star to rate"}
          </span>
        </div>
      </div>

      <div className="form-field">
        <label className="field-label" htmlFor="displayName">
          Display name
        </label>
        <input
          id="displayName"
          className="text-input"
          value={anonymous ? "" : displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          maxLength={24}
          disabled={anonymous}
          placeholder={anonymous ? "Anonymous" : "Your username"}
          autoComplete="nickname"
        />
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={anonymous}
            onChange={(e) => setAnonymous(e.target.checked)}
          />
          <span>Post as anonymous</span>
        </label>
      </div>

      <div className="form-field">
        <label className="field-label" htmlFor="feedback">
          Your feedback
        </label>
        <textarea
          id="feedback"
          className="text-input review-textarea"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          rows={5}
          maxLength={1000}
          placeholder="Tell us about the service, the communication, the results..."
        />
        <div className="review-char-count">{feedback.length}/1000</div>
      </div>

      {error && (
        <div className="order-status error" role="alert">
          {error}
        </div>
      )}

      <button
        type="submit"
        className="btn btn-primary review-submit-btn"
        disabled={status === "loading"}
      >
        {status === "loading" ? "Sending..." : "Send feedback"}
      </button>
      <p className="review-form-hint">
        🔒 Your feedback is linked to this verified order and will be published
        after a quick review.
      </p>
    </form>
  );
}

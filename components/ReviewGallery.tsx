"use client";

/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useState } from "react";
import type { PublicReviewImage } from "@/lib/review-types";

export default function ReviewGallery({
  images,
}: {
  images: PublicReviewImage[];
}) {
  const [active, setActive] = useState<number | null>(null);
  const count = images.length;

  const close = useCallback(() => setActive(null), []);
  const prev = useCallback(() => {
    setActive((cur) => (cur == null ? cur : (cur - 1 + count) % count));
  }, [count]);
  const next = useCallback(() => {
    setActive((cur) => (cur == null ? cur : (cur + 1) % count));
  }, [count]);

  useEffect(() => {
    if (active == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [active, close, prev, next]);

  if (count === 0) return null;

  return (
    <>
      <div className={`review-gallery${count === 1 ? " single" : ""}`}>
        {images.map((img, index) => (
          <button
            type="button"
            key={img.id}
            className="review-gallery-item"
            onClick={() => setActive(index)}
            aria-label={`Open photo ${index + 1} of ${count}`}
          >
            <img src={img.url} alt={img.alt} loading="lazy" />
            <span className="review-gallery-zoom" aria-hidden="true">
              ⤢
            </span>
          </button>
        ))}
      </div>

      {active != null && images[active] && (
        <div
          className="review-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Photo viewer"
          onClick={close}
        >
          <button
            type="button"
            className="review-lightbox-close"
            onClick={close}
            aria-label="Close photo viewer"
          >
            ✕
          </button>
          {count > 1 && (
            <button
              type="button"
              className="review-lightbox-nav prev"
              onClick={(e) => {
                e.stopPropagation();
                prev();
              }}
              aria-label="Previous photo"
            >
              ‹
            </button>
          )}
          <figure
            className="review-lightbox-figure"
            onClick={(e) => e.stopPropagation()}
          >
            <img src={images[active].url} alt={images[active].alt} />
            <figcaption className="review-lightbox-caption">
              {images[active].alt}
              {count > 1 ? ` · ${active + 1} / ${count}` : ""}
            </figcaption>
          </figure>
          {count > 1 && (
            <button
              type="button"
              className="review-lightbox-nav next"
              onClick={(e) => {
                e.stopPropagation();
                next();
              }}
              aria-label="Next photo"
            >
              ›
            </button>
          )}
        </div>
      )}
    </>
  );
}

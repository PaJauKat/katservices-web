"use client";

import { useEffect, useState } from "react";
import Stars from "@/components/Stars";
import type { ReviewRecord, ReviewStatus } from "@/lib/review-types";

export interface AdminReviewPatch {
  rating?: number;
  feedback?: string;
  displayName?: string | null;
  anonymous?: boolean;
}

function statusLabel(status: ReviewStatus): string {
  if (status === "approved") return "Reseña publicada";
  if (status === "hidden") return "Reseña oculta";
  return "Reseña por aprobar";
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("es-CL", {
      timeZone: "America/Santiago",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

export default function AdminReviewBox({
  orderId,
  review,
  busy,
  onStatus,
  onSave,
  onDelete,
}: {
  orderId: string;
  review: ReviewRecord;
  busy: string | null;
  onStatus: (orderId: string, status: ReviewStatus) => void | Promise<boolean>;
  onSave: (
    orderId: string,
    patch: AdminReviewPatch
  ) => void | Promise<boolean>;
  onDelete: (orderId: string) => void | Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(review.rating);
  const [feedback, setFeedback] = useState(review.feedback);
  const [displayName, setDisplayName] = useState(review.displayName ?? "");
  const [anonymous, setAnonymous] = useState(review.anonymous);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setRating(review.rating);
    setFeedback(review.feedback);
    setDisplayName(review.displayName ?? "");
    setAnonymous(review.anonymous);
  }, [review]);

  const reviewBusy = busy === `review:${orderId}`;
  const editBusy = busy === `review-edit:${orderId}`;
  const deleteBusy = busy === `review-delete:${orderId}`;
  const anyBusy = reviewBusy || editBusy || deleteBusy;

  const resetForm = () => {
    setRating(review.rating);
    setFeedback(review.feedback);
    setDisplayName(review.displayName ?? "");
    setAnonymous(review.anonymous);
    setValidationError(null);
  };

  const startEditing = () => {
    resetForm();
    setEditing(true);
  };

  const cancelEditing = () => {
    resetForm();
    setEditing(false);
  };

  const save = async () => {
    setValidationError(null);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setValidationError("Elige una puntuación de 1 a 5 estrellas.");
      return;
    }
    const trimmedFeedback = feedback.trim();
    if (trimmedFeedback.length < 5) {
      setValidationError("El comentario debe tener al menos 5 caracteres.");
      return;
    }
    const trimmedName = displayName.trim();
    if (!anonymous && trimmedName.length < 2) {
      setValidationError(
        "El nombre visible debe tener al menos 2 caracteres o marca anónimo."
      );
      return;
    }
    const ok = await onSave(orderId, {
      rating,
      feedback: trimmedFeedback,
      displayName: anonymous ? null : trimmedName,
      anonymous,
    });
    if (ok) setEditing(false);
  };

  const remove = async () => {
    if (
      !window.confirm(
        "Esto eliminará la reseña de este pedido de forma permanente. ¿Continuar?"
      )
    ) {
      return;
    }
    await onDelete(orderId);
  };

  if (editing) {
    return (
      <div className="admin-review-box admin-review-editor">
        <div className="admin-review-editor-grid">
          <label className="admin-tier-field">
            <span>Puntuación</span>
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              disabled={editBusy}
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "estrella" : "estrellas"}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-tier-field">
            <span>Nombre visible</span>
            <input
              type="text"
              value={anonymous ? "" : displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={24}
              disabled={anonymous || editBusy}
              placeholder={anonymous ? "Anónimo" : "Nombre del cliente"}
            />
          </label>
        </div>

        <label className="admin-tier-toggle admin-review-anon-toggle">
          <input
            type="checkbox"
            checked={anonymous}
            onChange={(e) => setAnonymous(e.target.checked)}
            disabled={editBusy}
          />
          <span>Publicar como anónimo</span>
        </label>

        <label className="admin-tier-field wide admin-review-feedback-field">
          <span>Comentario</span>
          <textarea
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            rows={4}
            maxLength={1000}
            disabled={editBusy}
          />
          <small>{feedback.length}/1000</small>
        </label>

        {validationError && (
          <div className="admin-tier-error" role="alert">
            {validationError}
          </div>
        )}

        <div className="admin-actions-row">
          <button
            type="button"
            className="admin-btn primary"
            onClick={save}
            disabled={anyBusy}
          >
            {editBusy ? "Guardando..." : "Guardar cambios"}
          </button>
          <button
            type="button"
            className="admin-btn ghost"
            onClick={cancelEditing}
            disabled={anyBusy}
          >
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-review-box">
      <div className="admin-review-top">
        <Stars rating={review.rating} size="md" />
        <span className={`admin-badge review-${review.status}`}>
          {statusLabel(review.status)}
        </span>
      </div>
      <p className="admin-review-text">&ldquo;{review.feedback}&rdquo;</p>
      <div className="admin-review-meta">
        — {review.anonymous ? "Anónimo" : review.displayName} ·{" "}
        {formatDate(review.createdAt)}
      </div>
      <div className="admin-actions-row">
        {review.status !== "approved" && (
          <button
            type="button"
            className="admin-btn success"
            onClick={() => onStatus(orderId, "approved")}
            disabled={anyBusy}
          >
            Aprobar y publicar
          </button>
        )}
        {review.status !== "hidden" && (
          <button
            type="button"
            className="admin-btn ghost"
            onClick={() => onStatus(orderId, "hidden")}
            disabled={anyBusy}
          >
            Ocultar
          </button>
        )}
        {review.status !== "pending" && (
          <button
            type="button"
            className="admin-btn ghost"
            onClick={() => onStatus(orderId, "pending")}
            disabled={anyBusy}
          >
            Pasar a pendiente
          </button>
        )}
        <button
          type="button"
          className="admin-btn ghost"
          onClick={startEditing}
          disabled={anyBusy}
        >
          Editar reseña
        </button>
        <button
          type="button"
          className="admin-btn ghost danger-text"
          onClick={remove}
          disabled={anyBusy}
        >
          {deleteBusy ? "Eliminando..." : "Eliminar reseña"}
        </button>
      </div>
    </div>
  );
}

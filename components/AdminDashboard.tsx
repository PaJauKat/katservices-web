"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Stars from "@/components/Stars";
import ImageRedactor from "@/components/ImageRedactor";
import {
  formatGP,
  type OrderRecord,
  type ReviewStatus,
} from "@/lib/review-types";

const MONTHS_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Santiago",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const part = (type: string) =>
      parts.find((p) => p.type === type)?.value ?? "";
    const month = Number(part("month"));
    return `${part("day")} ${MONTHS_ES[month - 1] ?? ""} ${part("year")}, ${part("hour")}:${part("minute")}`;
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

function buildThanksMessage(orderId: string, link: string): string {
  return [
    "Thank you for your purchase from KatServices! 💖",
    `Your order ${orderId} is complete. We'd love to hear your feedback:`,
    link,
  ].join("\n");
}

interface OrderCardProps {
  order: OrderRecord;
  origin: string;
  busy: string | null;
  error?: string;
  copied: string;
  onComplete: (id: string, regenerate?: boolean) => void;
  onUpload: (id: string, files: File[], existingCount: number) => void;
  onDeleteImage: (id: string, imageId: string) => void;
  onReviewStatus: (id: string, status: ReviewStatus) => void;
  onCopy: (id: string, label: "link" | "msg", text: string) => void;
}

function statusLabel(status: ReviewStatus): string {
  if (status === "approved") return "Reseña publicada";
  if (status === "hidden") return "Reseña oculta";
  return "Reseña por aprobar";
}

function OrderCard({
  order,
  origin,
  busy,
  error,
  copied,
  onComplete,
  onUpload,
  onDeleteImage,
  onReviewStatus,
  onCopy,
}: OrderCardProps) {
  const completed = order.status === "completed";
  const token = order.reviewToken || "";
  const fallbackLink = token ? `/review/${token}` : "";
  const fullLink = token ? `${origin}/review/${token}` : "";
  const displayLink = fullLink || fallbackLink;
  const copyLink = fullLink || fallbackLink;
  const tokenExpired = order.reviewTokenExpiresAt
    ? new Date(order.reviewTokenExpiresAt).getTime() <= Date.now()
    : false;

  return (
    <article className="admin-order">
      <div className="admin-order-head">
        <div>
          <div className="admin-order-id-row">
            <span className="admin-order-id">#{order.id}</span>
            <span className={`admin-badge ${completed ? "completed" : "pending"}`}>
              {completed ? "Completado" : "Pendiente"}
            </span>
            {order.review && (
              <span className={`admin-badge review-${order.review.status}`}>
                {statusLabel(order.review.status)}
              </span>
            )}
          </div>
          <div className="admin-order-meta">
            <span>{formatDate(order.createdAt)}</span>
            <span>
              Discord:{" "}
              <b>{order.discord ? `@${order.discord}` : "no indicado"}</b>
            </span>
            <span>Moneda: {order.currency}</span>
          </div>
        </div>
        <div className="admin-order-total">{formatGP(order.totalGP)} GP</div>
      </div>

      <div className="admin-items">
        {order.items.map((item, idx) => (
          <div className="admin-item-row" key={`${item.name}-${idx}`}>
            <div className="admin-item-main">
              <span className="admin-item-name">{item.name}</span>
              {item.meta && <span className="admin-item-meta">{item.meta}</span>}
            </div>
            <span className="admin-item-qty">x{item.qty}</span>
            <span className="admin-item-price">{formatGP(item.lineGP)} GP</span>
          </div>
        ))}
      </div>

      {!completed ? (
        <div className="admin-order-actions">
          <button
            type="button"
            className="admin-btn primary"
            onClick={() => onComplete(order.id)}
            disabled={busy === `complete:${order.id}`}
          >
            {busy === `complete:${order.id}`
              ? "Guardando..."
              : "Marcar como completado"}
          </button>
          <span className="admin-help">
            Al completarlo se genera un link privado de agradecimiento para el
            cliente.
          </span>
        </div>
      ) : (
        <>
          <div className="admin-section">
            <div className="admin-section-title">Link de feedback</div>
            {token ? (
              <>
                <div className="admin-link-row">
                  <input
                    className="admin-link-input"
                    readOnly
                    value={displayLink}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Link de feedback"
                  />
                  <button
                    type="button"
                    className="admin-btn primary"
                    onClick={() => onCopy(order.id, "link", copyLink)}
                  >
                    {copied === `${order.id}:link` ? "¡Copiado!" : "Copiar link"}
                  </button>
                </div>
                <div className="admin-actions-row">
                  <button
                    type="button"
                    className="admin-btn"
                    onClick={() =>
                      onCopy(
                        order.id,
                        "msg",
                        buildThanksMessage(order.id, copyLink)
                      )
                    }
                  >
                    {copied === `${order.id}:msg`
                      ? "¡Mensaje copiado!"
                      : "Copiar mensaje de agradecimiento"}
                  </button>
                  <a
                    className="admin-btn ghost"
                    href={displayLink}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir página ↗
                  </a>
                  <button
                    type="button"
                    className="admin-btn ghost danger-text"
                    onClick={() => onComplete(order.id, true)}
                    disabled={busy === `complete:${order.id}`}
                  >
                    Regenerar link
                  </button>
                </div>
                <div className="admin-help">
                  {order.reviewTokenExpiresAt
                    ? `Vence el ${formatDate(order.reviewTokenExpiresAt)}${
                        tokenExpired ? " (vencido)" : ""
                      }.`
                    : ""}
                  {order.review
                    ? " El cliente ya dejó su feedback."
                    : " Envíaselo al cliente por Discord."}
                </div>
              </>
            ) : (
              <div className="admin-help">
                Este pedido no tiene link. Usa &ldquo;Regenerar link&rdquo; para
                crear uno.
              </div>
            )}
          </div>

          <div className="admin-section">
            <div className="admin-section-title">
              Fotos del servicio ({order.images.length}/6)
            </div>
            <p className="admin-help" style={{ marginBottom: 10 }}>
              Se mostrarán en la página de agradecimiento del cliente. Cada foto
              se analiza con IA y se abre en un editor para que revises y
              ajustes la censura antes de subirla; se comprime y se limpian sus
              metadatos automáticamente.
            </p>
            <div className="admin-thumbs">
              {order.images.map((img) => (
                <div className="admin-thumb" key={img.id}>
                  <img src={`/api/media/${order.id}/${img.id}`} alt={img.alt} />
                  <button
                    type="button"
                    className="admin-thumb-remove"
                    onClick={() => onDeleteImage(order.id, img.id)}
                    disabled={busy === `delete:${order.id}:${img.id}`}
                    aria-label="Eliminar foto"
                  >
                    ×
                  </button>
                </div>
              ))}
              {order.images.length < 6 && (
                <label
                  className={`admin-upload-tile${
                    busy === `upload:${order.id}` ? " uploading" : ""
                  }`}
                >
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    disabled={busy === `upload:${order.id}`}
                    onChange={(e) => {
                      const files = Array.from(e.currentTarget.files ?? []);
                      e.currentTarget.value = "";
                      onUpload(order.id, files, order.images.length);
                    }}
                  />
                  <span className="admin-upload-icon">
                    {busy === `upload:${order.id}` ? (
                      <span className="spinner" />
                    ) : (
                      "+"
                    )}
                  </span>
                  <span>
                    {busy === `upload:${order.id}` ? "Subiendo..." : "Subir fotos"}
                  </span>
                </label>
              )}
            </div>
          </div>

          <div className="admin-section">
            <div className="admin-section-title">Feedback del cliente</div>
            {order.review ? (
              <div className="admin-review-box">
                <div className="admin-review-top">
                  <Stars rating={order.review.rating} size="md" />
                  <span className={`admin-badge review-${order.review.status}`}>
                    {statusLabel(order.review.status)}
                  </span>
                </div>
                <p className="admin-review-text">
                  &ldquo;{order.review.feedback}&rdquo;
                </p>
                <div className="admin-review-meta">
                  — {order.review.anonymous ? "Anónimo" : order.review.displayName}{" "}
                  · {formatDate(order.review.createdAt)}
                </div>
                <div className="admin-actions-row">
                  {order.review.status !== "approved" && (
                    <button
                      type="button"
                      className="admin-btn success"
                      onClick={() => onReviewStatus(order.id, "approved")}
                      disabled={busy === `review:${order.id}`}
                    >
                      Aprobar y publicar
                    </button>
                  )}
                  {order.review.status !== "hidden" && (
                    <button
                      type="button"
                      className="admin-btn ghost"
                      onClick={() => onReviewStatus(order.id, "hidden")}
                      disabled={busy === `review:${order.id}`}
                    >
                      Ocultar
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="admin-help">
                Todavía no ha dejado feedback. Envíale el link cuando tengas las
                fotos listas.
              </div>
            )}
          </div>
        </>
      )}

      {error && (
        <div className="order-status error admin-order-error" role="alert">
          {error}
        </div>
      )}
    </article>
  );
}

export default function AdminDashboard({
  orders,
}: {
  orders: OrderRecord[];
}) {
  const router = useRouter();
  const [origin, setOrigin] = useState("");
  const [filter, setFilter] = useState<
    "all" | "pending" | "completed" | "reviews"
  >("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState("");
  const [redactQueue, setRedactQueue] = useState<{
    orderId: string;
    files: File[];
    total: number;
  } | null>(null);
  const [uploadingRedacted, setUploadingRedacted] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const clearError = (orderId: string) => {
    setErrors((prev) => {
      if (!prev[orderId]) return prev;
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
  };

  const setError = (orderId: string, message: string) => {
    setErrors((prev) => ({ ...prev, [orderId]: message }));
  };

  const markCompleted = async (orderId: string, regenerate = false) => {
    if (
      regenerate &&
      !window.confirm(
        "Esto generará un link nuevo y el anterior dejará de funcionar. ¿Continuar?"
      )
    ) {
      return;
    }
    setBusy(`complete:${orderId}`);
    clearError(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "No se pudo actualizar el pedido.");
      }
      router.refresh();
    } catch (err) {
      setError(
        orderId,
        err instanceof Error ? err.message : "Error inesperado."
      );
    } finally {
      setBusy(null);
    }
  };

  const openRedactor = (orderId: string, files: File[], existingCount: number) => {
    if (files.length === 0) return;
    const remaining = Math.max(0, 6 - existingCount);
    if (remaining === 0) {
      setError(orderId, "Ya hay 6 fotos en este pedido.");
      return;
    }
    const selected = files.slice(0, remaining);
    if (selected.some((f) => !f.type.startsWith("image/"))) {
      setError(orderId, "Solo se permiten archivos de imagen.");
      return;
    }
    clearError(orderId);
    setRedactQueue({ orderId, files: selected, total: selected.length });
  };

  const cancelRedactor = () => {
    if (uploadingRedacted) return;
    setRedactQueue(null);
  };

  const uploadRedacted = async (blob: Blob, fileName: string) => {
    if (!redactQueue) return;
    const { orderId, files, total } = redactQueue;
    setUploadingRedacted(true);
    clearError(orderId);
    try {
      const form = new FormData();
      form.append("file", blob, fileName);
      const res = await fetch(`/api/admin/orders/${orderId}/images`, {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "No se pudo subir la imagen.");
      }
      const remaining = files.slice(1);
      if (remaining.length > 0) {
        setRedactQueue({ orderId, files: remaining, total });
      } else {
        setRedactQueue(null);
      }
      router.refresh();
    } catch (err) {
      throw err instanceof Error
        ? err
        : new Error("No se pudo subir la imagen.");
    } finally {
      setUploadingRedacted(false);
    }
  };

  const deleteImage = async (orderId: string, imageId: string) => {
    setBusy(`delete:${orderId}:${imageId}`);
    clearError(orderId);
    try {
      const res = await fetch(
        `/api/admin/orders/${orderId}/images/${imageId}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "No se pudo eliminar la foto.");
      }
      router.refresh();
    } catch (err) {
      setError(
        orderId,
        err instanceof Error ? err.message : "Error inesperado."
      );
    } finally {
      setBusy(null);
    }
  };

  const updateReviewStatus = async (orderId: string, status: ReviewStatus) => {
    setBusy(`review:${orderId}`);
    clearError(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "No se pudo actualizar la reseña.");
      }
      router.refresh();
    } catch (err) {
      setError(
        orderId,
        err instanceof Error ? err.message : "Error inesperado."
      );
    } finally {
      setBusy(null);
    }
  };

  const copyText = async (
    orderId: string,
    label: "link" | "msg",
    text: string
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${orderId}:${label}`);
      window.setTimeout(() => {
        setCopied((cur) => (cur === `${orderId}:${label}` ? "" : cur));
      }, 2000);
    } catch {
      setError(orderId, "No se pudo copiar al portapapeles.");
    }
  };

  const logout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    window.location.reload();
  };

  const total = orders.length;
  const pendingCount = orders.filter((o) => o.status === "pending").length;
  const completedCount = orders.filter((o) => o.status === "completed").length;
  const reviewsPending = orders.filter(
    (o) => o.review?.status === "pending"
  ).length;

  const filtered = orders.filter((o) => {
    if (filter === "pending") return o.status === "pending";
    if (filter === "completed") return o.status === "completed";
    if (filter === "reviews") return o.review?.status === "pending";
    return true;
  });

  return (
    <div className="admin-page">
      <div className="admin-top">
        <div>
          <div className="admin-kicker">PANEL PRIVADO</div>
          <h1 className="admin-title">Pedidos y reseñas</h1>
          <p className="admin-subtitle">
            Marca pedidos como completados, sube fotos del servicio y gestiona
            los links de feedback y las reseñas públicas.
          </p>
        </div>
        <div className="admin-top-actions">
          <button
            type="button"
            className="admin-btn ghost"
            onClick={() => router.refresh()}
          >
            Actualizar
          </button>
          <button type="button" className="admin-btn ghost" onClick={logout}>
            Cerrar sesión
          </button>
        </div>
      </div>

      <div className="admin-stats">
        <div className="admin-stat-card">
          <span className="admin-stat-num">{total}</span>
          <span className="admin-stat-label">Pedidos</span>
        </div>
        <div className="admin-stat-card">
          <span className="admin-stat-num gold">{pendingCount}</span>
          <span className="admin-stat-label">Pendientes</span>
        </div>
        <div className="admin-stat-card">
          <span className="admin-stat-num green">{completedCount}</span>
          <span className="admin-stat-label">Completados</span>
        </div>
        <div className="admin-stat-card">
          <span className="admin-stat-num crimson">{reviewsPending}</span>
          <span className="admin-stat-label">Reseñas por aprobar</span>
        </div>
      </div>

      <div className="admin-filters">
        {(
          [
            ["all", `Todos (${total})`],
            ["pending", `Pendientes (${pendingCount})`],
            ["completed", `Completados (${completedCount})`],
            ["reviews", `Reseñas por aprobar (${reviewsPending})`],
          ] as const
        ).map(([key, label]) => (
          <button
            type="button"
            key={key}
            className={`admin-filter${filter === key ? " active" : ""}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="admin-empty">
          {total === 0
            ? "Todavía no hay pedidos guardados. Cuando un cliente envíe su carrito aparecerá aquí."
            : "No hay pedidos en esta vista."}
        </div>
      ) : (
        <div className="admin-orders">
          {filtered.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              origin={origin}
              busy={busy}
              error={errors[order.id]}
              copied={copied}
              onComplete={markCompleted}
              onUpload={openRedactor}
              onDeleteImage={deleteImage}
              onReviewStatus={updateReviewStatus}
              onCopy={copyText}
            />
          ))}
        </div>
      )}

      {redactQueue && redactQueue.files[0] && (
        <ImageRedactor
          key={`${redactQueue.orderId}-${redactQueue.files.length}-${redactQueue.files[0].name}-${redactQueue.files[0].lastModified}`}
          file={redactQueue.files[0]}
          currentIndex={redactQueue.total - redactQueue.files.length}
          totalCount={redactQueue.total}
          onCancel={cancelRedactor}
          onConfirm={uploadRedacted}
        />
      )}
    </div>
  );
}

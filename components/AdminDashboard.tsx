"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ImageRedactor from "@/components/ImageRedactor";
import AdminReviewBox, {
  type AdminReviewPatch,
} from "@/components/AdminReviewBox";
import AdminTiers from "@/components/AdminTiers";
import OrderItemsList from "@/components/OrderItemsList";
import PaymentMethodIcon from "@/components/PaymentMethodIcon";
import GpConversion from "@/components/GpConversion";
import {
  orderExportFilename,
  tasksTrackerDataFilename,
  tasksTrackerRouteFilename,
} from "@/lib/export-filenames";
import type { TasksTrackerExportSummary } from "@/lib/tasks-tracker-export";
import {
  formatDiscountPercent,
  formatGP,
  getOrderState,
  type LoyaltyTier,
  type OrderRecord,
  type ReviewStatus,
} from "@/lib/review-types";
import {
  PAYMENT_METHOD_LABELS,
  type PaymentStatus,
} from "@/lib/payment-types";
import { isFiatCurrency } from "@/lib/exchange";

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

function buildThanksMessage(
  orderId: string,
  link: string,
  language: "en" | "es"
): string {
  if (language === "es") {
    return [
      "¡Gracias por tu compra en KatServices! 💖",
      `Tu pedido ${orderId} está completado. Nos encantaría conocer tu opinión:`,
      link,
    ].join("\n");
  }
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
  tasksTracker?: TasksTrackerExportSummary;
  onComplete: (id: string, regenerate?: boolean) => void;
  onUpload: (id: string, files: File[], existingCount: number) => void;
  onDeleteImage: (id: string, imageId: string) => void;
  onReviewStatus: (id: string, status: ReviewStatus) => void | Promise<boolean>;
  onReviewSave: (id: string, patch: AdminReviewPatch) => void | Promise<boolean>;
  onReviewDelete: (id: string) => void | Promise<void>;
  onDeleteOrder: (id: string) => void | Promise<void>;
  onCopy: (
    id: string,
    label: "link" | "msg_en" | "msg_es" | "route" | "task-data" | "order",
    text: string
  ) => void;
  onPaymentStatus: (id: string, status: PaymentStatus) => void;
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
  tasksTracker,
  onComplete,
  onUpload,
  onDeleteImage,
  onReviewStatus,
  onReviewSave,
  onReviewDelete,
  onDeleteOrder,
  onCopy,
  onPaymentStatus,
}: OrderCardProps) {
  const state = getOrderState(order);
  const completed = state === "completed";
  const cancelled = state === "cancelled";
  const paid = order.paymentStatus === "paid";
  const [exportBusy, setExportBusy] = useState<
    "route" | "task-data" | "order" | null
  >(null);
  const [jsonError, setJsonError] = useState("");
  const paymentMethodLabel = order.paymentMethod
    ? PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod
    : null;
  const paymentFiat = isFiatCurrency(order.paymentCurrency)
    ? order.paymentCurrency
    : null;
  const token = order.reviewToken || "";
  const fallbackLink = token ? `/review/${token}` : "";
  const fullLink = token ? `${origin}/review/${token}` : "";
  const displayLink = fullLink || fallbackLink;
  const copyLink = fullLink || fallbackLink;
  const tokenExpired = order.reviewTokenExpiresAt
    ? new Date(order.reviewTokenExpiresAt).getTime() <= Date.now()
    : false;

  const copyExportJson = async (
    format: "route" | "task-data" | "order"
  ) => {
    if (exportBusy) return;
    setExportBusy(format);
    setJsonError("");
    try {
      const res = await fetch(
        `/api/admin/orders/${order.id}/export?format=${format}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error ?? "No se pudo generar el JSON.");
      }
      const text = await res.text();
      onCopy(order.id, format, text);
    } catch (err) {
      setJsonError(
        err instanceof Error ? err.message : "No se pudo generar el JSON."
      );
    } finally {
      setExportBusy(null);
    }
  };

  const hasPluginTasks = (tasksTracker?.mappedCount ?? 0) > 0;
  const hasAnyCaTasks = (tasksTracker?.taskCount ?? 0) > 0;

  return (
    <article className="admin-order">
      <div className="admin-order-head">
        <div>
          <div className="admin-order-id-row">
            <span className="admin-order-id">#{order.id}</span>
            <span
              className={`admin-badge ${
                state === "pending_payment" ? "pending" : state
              }`}
            >
              {state === "pending_payment"
                ? "Pendiente de pago"
                : state === "paid"
                  ? "Pagado"
                  : state === "completed"
                    ? "Completado"
                    : "Cancelado"}
            </span>
            {completed && (
              <span className={`admin-badge payment-${order.paymentStatus}`}>
                {paid ? "Pagado" : "Pago pendiente"}
              </span>
            )}
            {order.review && (
              <span className={`admin-badge review-${order.review.status}`}>
                {statusLabel(order.review.status)}
              </span>
            )}
          </div>
          <div className="admin-order-meta">
            <span>{formatDate(order.createdAt)}</span>
            <span>
              Contacto: <b>{order.discord || "no indicado"}</b>
            </span>
            <span className="admin-order-payment">
              Pago:{" "}
              {order.paymentMethod && paymentMethodLabel ? (
                <>
                  <PaymentMethodIcon method={order.paymentMethod} size="xs" />{" "}
                  <b>{paymentMethodLabel}</b>
                </>
              ) : (
                <b>Sin método elegido</b>
              )}
            </span>
            <span>
              Cuenta:{" "}
              {order.account ? (
                <b>
                  {order.account.name || order.account.email || "Vinculada"}
                  {order.account.name && order.account.email
                    ? ` · ${order.account.email}`
                    : ""}
                </b>
              ) : (
                <b>Invitado</b>
              )}
            </span>
            {order.account?.discordUsername && (
              <span>
                Discord verificado: <b>@{order.account.discordUsername}</b>
              </span>
            )}
            <span>Moneda: {order.currency}</span>
          </div>
        </div>
        <div className="admin-order-total">{formatGP(order.totalGP)} GP</div>
      </div>

      {paymentFiat && order.paymentAmount != null && (
        <div className="admin-order-conversion">
          <GpConversion
            totalGP={order.totalGP}
            currency={paymentFiat}
            amount={order.paymentAmount}
            ratePerMillion={order.paymentRate ?? undefined}
          />
        </div>
      )}

      {order.discountGP > 0 && (
        <div className="admin-order-discount">
          <span>
            Subtotal: <b>{formatGP(order.subtotalGP)} GP</b>
          </span>
          <span>
            Descuento fidelidad
            {order.tierKey ? ` (${order.tierKey})` : ""}{" "}
            {formatDiscountPercent(order.discountBps)}:{" "}
            <b>-{formatGP(order.discountGP)} GP</b>
          </span>
          <span>
            Total cobrado: <b>{formatGP(order.totalGP)} GP</b>
          </span>
        </div>
      )}

      <OrderItemsList items={order.items} variant="admin" />

      {hasPluginTasks ? (
        <div className="admin-order-export">
          <span className="admin-export-title">Tasks Tracker (RuneLite)</span>
          <a
            className="admin-btn"
            href={`/api/admin/orders/${order.id}/export?format=route&download=1`}
            download={tasksTrackerRouteFilename(order.id)}
          >
            Descargar ruta
          </a>
          <button
            type="button"
            className="admin-btn"
            onClick={() => copyExportJson("route")}
            disabled={exportBusy !== null}
          >
            {copied === `${order.id}:route`
              ? "¡Ruta copiada!"
              : exportBusy === "route"
                ? "Generando..."
                : "Copiar ruta"}
          </button>
          <a
            className="admin-btn"
            href={`/api/admin/orders/${order.id}/export?format=task-data&download=1`}
            download={tasksTrackerDataFilename(order.id)}
          >
            Descargar datos
          </a>
          <button
            type="button"
            className="admin-btn"
            onClick={() => copyExportJson("task-data")}
            disabled={exportBusy !== null}
          >
            {copied === `${order.id}:task-data`
              ? "¡Datos copiados!"
              : exportBusy === "task-data"
                ? "Generando..."
                : "Copiar datos"}
          </button>
          <span className="admin-help">
            En RuneLite: Tasks Tracker → <b>Import → Custom Route</b> con la
            ruta (recomendado, no destructivo) o <b>Import → Task Data</b> con
            los datos (marca las tareas como tracked). También llegan adjuntos
            al aviso de Discord.
            {tasksTracker && tasksTracker.unresolvedCount > 0
              ? ` ⚠️ ${tasksTracker.unresolvedCount} tarea(s) sin ID compatible con el plugin.`
              : ""}
          </span>
        </div>
      ) : (
        <div className="admin-order-export">
          {hasAnyCaTasks && (
            <span className="admin-export-title">Tasks Tracker (RuneLite)</span>
          )}
          {hasAnyCaTasks && (
            <span className="admin-help">
              ⚠️ {tasksTracker?.taskCount} tarea(s) CA sin ID compatible con el
              plugin. Ejecuta <code>npm run ca:sync-plugin-map</code>.
            </span>
          )}
          <a
            className="admin-btn"
            href={`/api/admin/orders/${order.id}/export?format=order&download=1`}
            download={orderExportFilename(order.id)}
          >
            Descargar resumen JSON
          </a>
          <button
            type="button"
            className="admin-btn"
            onClick={() => copyExportJson("order")}
            disabled={exportBusy !== null}
          >
            {copied === `${order.id}:order`
              ? "¡Resumen copiado!"
              : exportBusy === "order"
                ? "Generando..."
                : "Copiar resumen JSON"}
          </button>
          {!hasAnyCaTasks && (
            <span className="admin-help">
              Datos completos del pedido. Los pedidos de Combat Achievements
              muestran aquí la ruta y datos para el plugin.
            </span>
          )}
        </div>
      )}
      {jsonError && (
        <div className="order-status error admin-order-error" role="alert">
          {jsonError}
        </div>
      )}

      {cancelled ? (
        <div className="admin-order-actions">
          <span className="admin-help">
            Pedido cancelado por el cliente. No requiere pago ni servicio.
          </span>
        </div>
      ) : !completed ? (
        <div className="admin-order-actions">
          <button
            type="button"
            className="admin-btn primary"
            onClick={() => onComplete(order.id)}
            disabled={busy === `complete:${order.id}` || !paid}
            title={
              !paid
                ? "Marca el pedido como pagado antes de completarlo."
                : undefined
            }
          >
            {busy === `complete:${order.id}`
              ? "Guardando..."
              : "Marcar como completado"}
          </button>
          <button
            type="button"
            className="admin-btn"
            onClick={() =>
              onPaymentStatus(order.id, paid ? "unpaid" : "paid")
            }
            disabled={busy === `payment:${order.id}`}
          >
            {busy === `payment:${order.id}`
              ? "Guardando..."
              : paid
                ? "Marcar pago pendiente"
                : "Marcar como pagado"}
          </button>
          <span className="admin-help">
            {paid
              ? "El cliente ya no puede cancelar. Al completarlo se genera un link privado de agradecimiento para el cliente."
              : "El cliente puede pagar o cancelar mientras esté pendiente de pago. Márcalo como pagado antes de completarlo."}
          </span>
        </div>
      ) : (
        <>
          <div className="admin-order-actions" style={{ marginBottom: 14 }}>
            <button
              type="button"
              className="admin-btn"
              onClick={() =>
                onPaymentStatus(order.id, paid ? "unpaid" : "paid")
              }
              disabled={busy === `payment:${order.id}`}
            >
              {busy === `payment:${order.id}`
                ? "Guardando..."
                : paid
                  ? "Marcar pago pendiente"
                  : "Marcar como pagado"}
            </button>
          </div>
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
                        "msg_en",
                        buildThanksMessage(order.id, copyLink, "en")
                      )
                    }
                  >
                    {copied === `${order.id}:msg_en`
                      ? "¡Mensaje copiado!"
                      : "Copiar mensaje (English)"}
                  </button>
                  <button
                    type="button"
                    className="admin-btn"
                    onClick={() =>
                      onCopy(
                        order.id,
                        "msg_es",
                        buildThanksMessage(order.id, copyLink, "es")
                      )
                    }
                  >
                    {copied === `${order.id}:msg_es`
                      ? "¡Mensaje copiado!"
                      : "Copiar mensaje (Español)"}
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
              <AdminReviewBox
                orderId={order.id}
                review={order.review}
                busy={busy}
                onStatus={onReviewStatus}
                onSave={onReviewSave}
                onDelete={onReviewDelete}
              />
            ) : (
              <div className="admin-help">
                Todavía no ha dejado feedback. Envíale el link cuando tengas las
                fotos listas.
              </div>
            )}
          </div>
        </>
      )}

      <div className="admin-order-actions">
        <button
          type="button"
          className="admin-btn ghost danger-text"
          onClick={() => onDeleteOrder(order.id)}
          disabled={busy === `delete-order:${order.id}`}
        >
          {busy === `delete-order:${order.id}`
            ? "Eliminando..."
            : "Eliminar pedido"}
        </button>
        <span className="admin-help">
          Elimina el pedido, sus fotos y su reseña de forma permanente.
        </span>
      </div>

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
  tiers,
  tasksTrackerExports,
}: {
  orders: OrderRecord[];
  tiers: LoyaltyTier[];
  tasksTrackerExports: Record<string, TasksTrackerExportSummary>;
}) {
  const router = useRouter();
  const [origin, setOrigin] = useState("");
  const [filter, setFilter] = useState<
    "all" | "pending_payment" | "paid" | "completed" | "cancelled" | "reviews"
  >("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState("");
  const [redactQueue, setRedactQueue] = useState<{
    orderId: string;
    files: File[];
  } | null>(null);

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
    setRedactQueue({ orderId, files: selected });
  };

  const cancelRedactor = () => {
    setRedactQueue(null);
  };

  const uploadRedactedOne = async (blob: Blob, fileName: string) => {
    if (!redactQueue) return;
    const orderId = redactQueue.orderId;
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
    clearError(orderId);
    router.refresh();
  };

  const finishRedactedBatch = () => {
    setRedactQueue(null);
    router.refresh();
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

  const updateReviewStatus = async (
    orderId: string,
    status: ReviewStatus
  ): Promise<boolean> => {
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
      return true;
    } catch (err) {
      setError(
        orderId,
        err instanceof Error ? err.message : "Error inesperado."
      );
      return false;
    } finally {
      setBusy(null);
    }
  };

  const saveReview = async (
    orderId: string,
    patch: AdminReviewPatch
  ): Promise<boolean> => {
    setBusy(`review-edit:${orderId}`);
    clearError(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "No se pudo guardar la reseña.");
      }
      router.refresh();
      return true;
    } catch (err) {
      setError(
        orderId,
        err instanceof Error ? err.message : "Error inesperado."
      );
      return false;
    } finally {
      setBusy(null);
    }
  };

  const deleteReview = async (orderId: string) => {
    setBusy(`review-delete:${orderId}`);
    clearError(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/review`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "No se pudo eliminar la reseña.");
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

  const deleteOrder = async (orderId: string) => {
    if (
      !window.confirm(
        `Esto eliminará el pedido #${orderId}, sus fotos y su reseña de forma permanente. ¿Continuar?`
      )
    ) {
      return;
    }
    setBusy(`delete-order:${orderId}`);
    clearError(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "No se pudo eliminar el pedido.");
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

  const updatePaymentStatus = async (
    orderId: string,
    status: PaymentStatus
  ) => {
    setBusy(`payment:${orderId}`);
    clearError(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/payment`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "No se pudo actualizar el pago.");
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
    label: "link" | "msg_en" | "msg_es" | "route" | "task-data" | "order",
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
  const pendingPaymentCount = orders.filter(
    (o) => getOrderState(o) === "pending_payment"
  ).length;
  const paidCount = orders.filter((o) => getOrderState(o) === "paid").length;
  const completedCount = orders.filter((o) => getOrderState(o) === "completed").length;
  const cancelledCount = orders.filter((o) => getOrderState(o) === "cancelled").length;
  const reviewsPending = orders.filter(
    (o) => o.review?.status === "pending"
  ).length;

  const filtered = orders.filter((o) => {
    const state = getOrderState(o);
    if (filter === "pending_payment") return state === "pending_payment";
    if (filter === "paid") return state === "paid";
    if (filter === "completed") return state === "completed";
    if (filter === "cancelled") return state === "cancelled";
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
            Confirma pagos, marca pedidos como completados, sube fotos del
            servicio y gestiona los links de feedback y las reseñas públicas.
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
          <span className="admin-stat-num gold">{pendingPaymentCount}</span>
          <span className="admin-stat-label">Pendientes de pago</span>
        </div>
        <div className="admin-stat-card">
          <span className="admin-stat-num crimson">{paidCount}</span>
          <span className="admin-stat-label">Pagados</span>
        </div>
        <div className="admin-stat-card">
          <span className="admin-stat-num green">{completedCount}</span>
          <span className="admin-stat-label">Completados</span>
        </div>
      </div>

      <AdminTiers tiers={tiers} />

      <div className="admin-filters">
        {(
          [
            ["all", `Todos (${total})`],
            ["pending_payment", `Pendientes de pago (${pendingPaymentCount})`],
            ["paid", `Pagados (${paidCount})`],
            ["completed", `Completados (${completedCount})`],
            ["cancelled", `Cancelados (${cancelledCount})`],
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
              tasksTracker={tasksTrackerExports[order.id]}
              onComplete={markCompleted}
              onUpload={openRedactor}
              onDeleteImage={deleteImage}
              onReviewStatus={updateReviewStatus}
              onReviewSave={saveReview}
              onReviewDelete={deleteReview}
              onDeleteOrder={deleteOrder}
              onCopy={copyText}
              onPaymentStatus={updatePaymentStatus}
            />
          ))}
        </div>
      )}

      {redactQueue && redactQueue.files.length > 0 && (
        <ImageRedactor
          key={`${redactQueue.orderId}-${redactQueue.files
            .map((f) => `${f.name}-${f.lastModified}-${f.size}`)
            .join("|")}`}
          files={redactQueue.files}
          onCancel={cancelRedactor}
          onUploadOne={uploadRedactedOne}
          onAllUploaded={finishRedactedBatch}
        />
      )}
    </div>
  );
}

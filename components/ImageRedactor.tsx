"use client";

/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type CensorMode = "black" | "pixel";
type Tool = CensorMode | "erase";

interface Region {
  id: string;
  /** Coordenadas normalizadas (0..1) relativas a la imagen original. */
  x: number;
  y: number;
  w: number;
  h: number;
  mode: CensorMode;
  label: string;
  source: "ai" | "manual";
}

interface BatchItem {
  id: string;
  file: File;
  objectUrl: string;
  img: HTMLImageElement | null;
  preview: { w: number; h: number } | null;
  loadError: string;
  aiRegions: Region[];
  manualRegions: Region[];
  aiStatus: "idle" | "analyzing" | "done" | "error";
  aiMessage: string;
  uploaded: boolean;
}

interface ImageRedactorProps {
  files: File[];
  onCancel: () => void;
  onUploadOne: (blob: Blob, fileName: string) => Promise<void>;
  onAllUploaded: () => void;
}

const PREVIEW_MAX = 1100;
const EXPORT_MAX = 1600;
const ANALYSIS_MAX = 1200;

function makeId(): string {
  return `r_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

function normalizeRect(x1: number, y1: number, x2: number, y2: number) {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

function applyRegion(
  ctx: CanvasRenderingContext2D,
  region: Region,
  width: number,
  height: number
) {
  const sx = Math.round(region.x * width);
  const sy = Math.round(region.y * height);
  const sw = Math.max(1, Math.round(region.w * width));
  const sh = Math.max(1, Math.round(region.h * height));

  if (region.mode === "black") {
    ctx.save();
    ctx.fillStyle = "#000000";
    ctx.fillRect(sx, sy, sw, sh);
    ctx.restore();
    return;
  }

  // Mosaico: reduce la zona a bloques grandes y la vuelve a escalar sin
  // suavizado. Es irreversible y suficiente para ocultar texto.
  const block = Math.max(8, Math.round(Math.min(width, height) * 0.018));
  const smallW = Math.max(1, Math.round(sw / block));
  const smallH = Math.max(1, Math.round(sh / block));
  const tmp = document.createElement("canvas");
  tmp.width = smallW;
  tmp.height = smallH;
  const tctx = tmp.getContext("2d");
  if (!tctx) return;
  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(ctx.canvas, sx, sy, sw, sh, 0, 0, smallW, smallH);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, smallW, smallH, sx, sy, sw, sh);
  ctx.restore();
}

interface AiBox {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
}

async function requestAiRegions(
  image: HTMLImageElement,
  signal: AbortSignal
): Promise<Region[]> {
  const scale = Math.min(
    1,
    ANALYSIS_MAX / Math.max(image.naturalWidth || 1, image.naturalHeight || 1)
  );
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar la imagen.");
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);

  let blob: Blob | null = null;
  for (const quality of [0.85, 0.7]) {
    const candidate = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    if (candidate && candidate.size <= 3.5 * 1024 * 1024) {
      blob = candidate;
      break;
    }
  }
  if (!blob) {
    throw new Error("La imagen es demasiado grande para analizarla con IA.");
  }

  const form = new FormData();
  form.append("file", blob, "screenshot.jpg");
  const res = await fetch("/api/admin/redact/analyze", {
    method: "POST",
    body: form,
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    boxes?: AiBox[];
    error?: string;
  };
  if (signal.aborted) return [];
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? "No se pudo analizar la imagen con IA.");
  }
  return (data.boxes ?? [])
    .filter(
      (b) =>
        typeof b.x === "number" &&
        typeof b.y === "number" &&
        typeof b.w === "number" &&
        typeof b.h === "number"
    )
    .map((b) => ({
      id: makeId(),
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      mode: "black" as const,
      label: b.label?.trim() || "Zona sensible",
      source: "ai" as const,
    }));
}

async function renderCensoredBlob(
  image: HTMLImageElement,
  regions: Region[]
): Promise<Blob> {
  const scale = Math.min(
    1,
    EXPORT_MAX / Math.max(image.naturalWidth || 1, image.naturalHeight || 1)
  );
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo procesar la imagen.");
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  for (const region of regions) {
    applyRegion(ctx, region, width, height);
  }
  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    if (blob && blob.size <= 3.5 * 1024 * 1024) return blob;
  }
  throw new Error(
    "La imagen sigue siendo demasiado grande después de comprimirla."
  );
}

export default function ImageRedactor({
  files,
  onCancel,
  onUploadOne,
  onAllUploaded,
}: ImageRedactorProps) {
  const [items, setItems] = useState<BatchItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [tool, setTool] = useState<Tool>("black");
  const [drag, setDrag] = useState<Region | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadDone, setUploadDone] = useState(0);
  const [uploadTotal, setUploadTotal] = useState(0);
  const [error, setError] = useState("");
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const updateItem = useCallback(
    (id: string, updater: (item: BatchItem) => BatchItem) => {
      setItems((prev) =>
        prev.map((item) => (item.id === id ? updater(item) : item))
      );
    },
    []
  );

  // Carga todas las imagenes y lanza el analisis IA en paralelo.
  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    const initial: BatchItem[] = files.map((file) => ({
      id: makeId(),
      file,
      objectUrl: URL.createObjectURL(file),
      img: null,
      preview: null,
      loadError: "",
      aiRegions: [],
      manualRegions: [],
      aiStatus: "idle",
      aiMessage: "",
      uploaded: false,
    }));

    setItems(initial);
    setActiveIndex(0);
    setTool("black");
    setDrag(null);
    setUploading(false);
    setUploadDone(0);
    setUploadTotal(0);
    setError("");
    dragStart.current = null;

    const loadImage = (item: BatchItem): Promise<HTMLImageElement | null> =>
      new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = item.objectUrl;
      });

    void (async () => {
      const loaded = await Promise.all(
        initial.map(async (item) => ({ item, img: await loadImage(item) }))
      );
      if (disposed) return;

      const ready: Array<{ id: string; img: HTMLImageElement }> = [];
      for (const { item, img } of loaded) {
        if (!img) {
          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    loadError:
                      "No se pudo leer esta imagen. Prueba con un archivo JPG, PNG o WEBP.",
                  }
                : it
            )
          );
          continue;
        }
        const scale = Math.min(
          1,
          PREVIEW_MAX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
        );
        const preview = {
          w: Math.max(1, Math.round(img.naturalWidth * scale)),
          h: Math.max(1, Math.round(img.naturalHeight * scale)),
        };
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id ? { ...it, img, preview } : it
          )
        );
        ready.push({ id: item.id, img });
      }

      await Promise.all(
        ready.map(async ({ id, img }) => {
          if (disposed) return;
          updateItem(id, (it) => ({
            ...it,
            aiStatus: "analyzing",
            aiMessage: "",
          }));
          try {
            const found = await requestAiRegions(img, controller.signal);
            if (disposed || controller.signal.aborted) return;
            updateItem(id, (it) => ({
              ...it,
              aiRegions: found,
              aiStatus: "done",
              aiMessage:
                found.length > 0
                  ? `La IA marcó ${found.length} ${
                      found.length === 1 ? "zona" : "zonas"
                    }. Revisa y ajusta antes de subir.`
                  : "La IA no detectó zonas sensibles. Revisa la imagen manualmente.",
            }));
          } catch (err) {
            if (disposed || controller.signal.aborted) return;
            updateItem(id, (it) => ({
              ...it,
              aiStatus: "error",
              aiMessage:
                err instanceof Error
                  ? err.message
                  : "No se pudo analizar la imagen con IA. Puedes censurarla manualmente.",
            }));
          }
        })
      );
    })();

    return () => {
      disposed = true;
      controller.abort();
      initial.forEach((item) => URL.revokeObjectURL(item.objectUrl));
    };
  }, [files, updateItem]);

  const active = items[activeIndex] ?? null;
  const allRegions = useMemo(
    () =>
      active ? [...active.aiRegions, ...active.manualRegions] : [],
    [active]
  );

  const removeRegion = useCallback(
    (itemId: string, regionId: string) => {
      updateItem(itemId, (it) => ({
        ...it,
        aiRegions: it.aiRegions.filter((r) => r.id !== regionId),
        manualRegions: it.manualRegions.filter((r) => r.id !== regionId),
      }));
    },
    [updateItem]
  );

  // Redibuja la vista previa de la foto activa.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active?.img || !active.preview) return;
    canvas.width = active.preview.w;
    canvas.height = active.preview.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, active.preview.w, active.preview.h);
    ctx.drawImage(active.img, 0, 0, active.preview.w, active.preview.h);

    for (const region of allRegions) {
      applyRegion(ctx, region, active.preview.w, active.preview.h);
    }

    if (drag && drag.id === "__drag") {
      const sx = drag.x * active.preview.w;
      const sy = drag.y * active.preview.h;
      const sw = drag.w * active.preview.w;
      const sh = drag.h * active.preview.h;
      ctx.save();
      ctx.fillStyle = "rgba(255, 42, 85, 0.28)";
      ctx.strokeStyle = "#ff2a55";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.restore();
    }
  }, [active, allRegions, drag]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !uploading) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, uploading]);

  const pointerToNorm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active?.img || uploading) return;
    const p = pointerToNorm(e);
    if (!p) return;

    if (tool === "erase") {
      const target = [...allRegions]
        .reverse()
        .find(
          (r) =>
            p.x >= r.x &&
            p.x <= r.x + r.w &&
            p.y >= r.y &&
            p.y <= r.y + r.h
        );
      if (target) removeRegion(active.id, target.id);
      setError("");
      return;
    }

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = p;
    setDrag({
      id: "__drag",
      x: p.x,
      y: p.y,
      w: 0,
      h: 0,
      mode: tool,
      label: tool === "black" ? "Bloque negro" : "Pixelado",
      source: "manual",
    });
    setError("");
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStart.current || tool === "erase") return;
    const p = pointerToNorm(e);
    if (!p) return;
    const rect = normalizeRect(
      dragStart.current.x,
      dragStart.current.y,
      p.x,
      p.y
    );
    setDrag({
      id: "__drag",
      ...rect,
      mode: tool,
      label: tool === "black" ? "Bloque negro" : "Pixelado",
      source: "manual",
    });
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStart.current || tool === "erase" || !active) return;
    const p = pointerToNorm(e) ?? dragStart.current;
    const rect = normalizeRect(
      dragStart.current.x,
      dragStart.current.y,
      p.x,
      p.y
    );
    dragStart.current = null;
    setDrag(null);
    if (rect.w > 0.008 && rect.h > 0.008) {
      const region: Region = {
        id: makeId(),
        ...rect,
        mode: tool,
        label: tool === "black" ? "Bloque negro" : "Pixelado",
        source: "manual",
      };
      updateItem(active.id, (it) => ({
        ...it,
        manualRegions: [...it.manualRegions, region],
      }));
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    finishPointer(e);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignorar */
    }
  };

  const onPointerCancel = () => {
    dragStart.current = null;
    setDrag(null);
  };

  const reanalyzeActive = async () => {
    if (!active?.img || active.aiStatus === "analyzing" || uploading) return;
    const itemId = active.id;
    const image = active.img;
    updateItem(itemId, (it) => ({
      ...it,
      aiStatus: "analyzing",
      aiMessage: "",
    }));
    try {
      const found = await requestAiRegions(image, new AbortController().signal);
      updateItem(itemId, (it) => ({
        ...it,
        aiRegions: found,
        aiStatus: "done",
        aiMessage:
          found.length > 0
            ? `La IA marcó ${found.length} ${
                found.length === 1 ? "zona" : "zonas"
              }. Revisa y ajusta antes de subir.`
            : "La IA no detectó zonas sensibles. Revisa la imagen manualmente.",
      }));
    } catch (err) {
      updateItem(itemId, (it) => ({
        ...it,
        aiStatus: "error",
        aiMessage:
          err instanceof Error
            ? err.message
            : "No se pudo analizar la imagen con IA. Puedes censurarla manualmente.",
      }));
    }
  };

  const validItems = items.filter((it) => it.img && !it.loadError);
  const pendingItems = validItems.filter((it) => !it.uploaded);
  const anyAnalyzing = items.some(
    (it) => it.img && !it.loadError && it.aiStatus === "analyzing"
  );
  const allDone = items.length > 0 && pendingItems.length === 0;

  const confirm = async () => {
    if (uploading || pendingItems.length === 0) return;
    setUploading(true);
    setError("");
    setUploadDone(0);
    setUploadTotal(pendingItems.length);
    let done = 0;
    try {
      for (const item of pendingItems) {
        if (!item.img) continue;
        const regions = [...item.aiRegions, ...item.manualRegions];
        const blob = await renderCensoredBlob(item.img, regions);
        const fileName =
          (item.file.name.replace(/\.[^.]+$/, "") || "foto") + ".jpg";
        await onUploadOne(blob, fileName);
        done += 1;
        setUploadDone(done);
        updateItem(item.id, (it) => ({ ...it, uploaded: true }));
      }
      onAllUploaded();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo subir la foto."
      );
      setUploading(false);
    }
  };

  const activeHasImage = Boolean(active?.img && active.preview && !active.loadError);
  const activeRegionsCount = allRegions.length;

  return (
    <div
      className="redactor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Censurar fotos antes de subir"
    >
      <div className="redactor-modal">
        <div className="redactor-head">
          <div>
            <div className="admin-kicker">PRIVACIDAD DE LA IMAGEN</div>
            <h3 className="redactor-title">Censura antes de subir</h3>
          </div>
          <button
            type="button"
            className="redactor-close"
            onClick={onCancel}
            disabled={uploading}
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>

        <p className="redactor-tip">
          Arrastra sobre la foto para tapar cualquier dato personal:{" "}
          <b>RSN, chat privado, clan, Discord, overlays o minimapa</b>. Los
          metadatos EXIF también se eliminan al exportar.{" "}
          <span>
            {items.length > 1
              ? `Foto ${activeIndex + 1} de ${items.length}`
              : "1 foto"}
          </span>
        </p>
        <p className="redactor-subtip">
          La <b>IA</b> analiza todas las fotos en paralelo y marca nombres/RSN,
          chat, correo, XP, niveles y kill count. Revisa cada pestaña, quita
          zonas con <b>Quitar zona</b> o con la × de la lista, añade recuadros
          con Bloque negro o Pixelar y luego sube todas de una vez.
        </p>

        {items.length > 1 && (
          <div className="redactor-tabs" role="tablist" aria-label="Fotos seleccionadas">
            {items.map((item, idx) => {
              const count = item.aiRegions.length + item.manualRegions.length;
              return (
                <button
                  type="button"
                  key={item.id}
                  role="tab"
                  aria-selected={idx === activeIndex}
                  className={`redactor-tab${idx === activeIndex ? " active" : ""}${
                    item.uploaded ? " uploaded" : ""
                  }`}
                  onClick={() => {
                    if (uploading) return;
                    setActiveIndex(idx);
                    setDrag(null);
                    dragStart.current = null;
                    setError("");
                  }}
                  disabled={uploading}
                >
                  <img src={item.objectUrl} alt={`Foto ${idx + 1}`} />
                  <span className="redactor-tab-info">
                    <span className="redactor-tab-title">
                      Foto {idx + 1}
                      {item.uploaded ? " ✓" : ""}
                    </span>
                    <span className="redactor-tab-status">
                      {item.loadError
                        ? "Error"
                        : item.uploaded
                        ? "Subida"
                        : item.aiStatus === "analyzing"
                        ? "Analizando..."
                        : item.aiStatus === "error"
                        ? `${count} zonas · IA falló`
                        : item.aiStatus === "done"
                        ? `${count} ${count === 1 ? "zona" : "zonas"}`
                        : "Cargando..."}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="redactor-toolbar">
          <button
            type="button"
            className={`redactor-tool${tool === "black" ? " active" : ""}`}
            onClick={() => setTool("black")}
            disabled={uploading}
          >
            ⬛ Bloque negro
          </button>
          <button
            type="button"
            className={`redactor-tool${tool === "pixel" ? " active" : ""}`}
            onClick={() => setTool("pixel")}
            disabled={uploading}
          >
            ▦ Pixelar
          </button>
          <button
            type="button"
            className={`redactor-tool${tool === "erase" ? " active" : ""}`}
            onClick={() => setTool("erase")}
            disabled={uploading || !activeHasImage}
            title="Haz clic sobre una zona censurada para quitarla"
          >
            🧽 Quitar zona
          </button>
          <button
            type="button"
            className="redactor-tool auto"
            onClick={() => void reanalyzeActive()}
            disabled={
              uploading || !activeHasImage || active?.aiStatus === "analyzing"
            }
            title="Volver a analizar esta foto con IA"
          >
            {active?.aiStatus === "analyzing"
              ? "Analizando..."
              : "✨ Analizar con IA"}
          </button>
          <span className="redactor-spacer" />
          <button
            type="button"
            className="admin-btn ghost"
            onClick={() => {
              if (!active) return;
              if (active.manualRegions.length > 0) {
                updateItem(active.id, (it) => ({
                  ...it,
                  manualRegions: it.manualRegions.slice(0, -1),
                }));
              } else if (active.aiRegions.length > 0) {
                updateItem(active.id, (it) => ({
                  ...it,
                  aiRegions: it.aiRegions.slice(0, -1),
                }));
              }
            }}
            disabled={activeRegionsCount === 0 || uploading}
          >
            Deshacer
          </button>
          <button
            type="button"
            className="admin-btn ghost"
            onClick={() => {
              if (!active) return;
              updateItem(active.id, (it) => ({
                ...it,
                aiRegions: [],
                manualRegions: [],
              }));
            }}
            disabled={activeRegionsCount === 0 || uploading}
          >
            Quitar todo
          </button>
        </div>

        <div className="redactor-stage">
          {!active ? (
            <div className="redactor-loading">Cargando imágenes...</div>
          ) : active.loadError ? (
            <div className="order-status error">{active.loadError}</div>
          ) : !active.img || !active.preview ? (
            <div className="redactor-loading">Cargando imagen...</div>
          ) : (
            <canvas
              ref={canvasRef}
              className={`redactor-canvas${
                tool === "erase" ? " erasing" : ""
              }`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
            />
          )}
        </div>

        {active && active.aiStatus !== "idle" && (
          <div className={`redactor-ai-status ${active.aiStatus}`} role="status">
            {active.aiStatus === "analyzing" && <span className="spinner" />}
            <span>
              {active.aiStatus === "analyzing"
                ? "Analizando la imagen con IA..."
                : active.aiMessage}
            </span>
          </div>
        )}

        {active && allRegions.length > 0 && (
          <div className="redactor-regions">
            <div className="redactor-regions-title">
              Zonas censuradas ({allRegions.length})
            </div>
            <div className="redactor-region-list">
              {allRegions.map((region) => (
                <span
                  key={region.id}
                  className={`redactor-region-chip ${region.source}`}
                >
                  <span className="redactor-region-tag">
                    {region.source === "ai" ? "IA" : "Manual"}
                  </span>
                  <span className="redactor-region-label">
                    {region.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => active && removeRegion(active.id, region.id)}
                    disabled={uploading}
                    aria-label={`Quitar zona ${region.label}`}
                    title="Quitar esta zona"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div
            className="order-status error"
            role="alert"
            style={{ marginTop: 10 }}
          >
            {error}
          </div>
        )}

        <div className="redactor-footer">
          <span className="redactor-footer-info">
            {validItems.length > 0
              ? `${validItems.length} ${
                  validItems.length === 1 ? "foto lista" : "fotos listas"
                }${
                  pendingItems.length !== validItems.length && !uploading
                    ? ` · ${validItems.length - pendingItems.length} ya subida(s)`
                    : ""
                }`
              : ""}
          </span>
          <button
            type="button"
            className="admin-btn ghost"
            onClick={onCancel}
            disabled={uploading}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="admin-btn primary"
            onClick={confirm}
            disabled={
              uploading ||
              anyAnalyzing ||
              pendingItems.length === 0 ||
              allDone
            }
          >
            {uploading
              ? `Subiendo ${Math.min(uploadDone + 1, uploadTotal)}/${uploadTotal}...`
              : anyAnalyzing
              ? "Analizando..."
              : pendingItems.length > 1
              ? `Subir las ${pendingItems.length} fotos`
              : pendingItems.length === 1
              ? "Subir foto"
              : validItems.length > 0
              ? "Fotos subidas"
              : "Subir foto"}
          </button>
        </div>
      </div>
    </div>
  );
}

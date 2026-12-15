"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type CensorMode = "black" | "pixel";

interface Region {
  /** Coordenadas normalizadas (0..1) relativas a la imagen original. */
  x: number;
  y: number;
  w: number;
  h: number;
  mode: CensorMode;
}

interface ImageRedactorProps {
  file: File;
  currentIndex: number;
  totalCount: number;
  onCancel: () => void;
  onConfirm: (blob: Blob, fileName: string) => Promise<void>;
}

const PREVIEW_MAX = 1100;
const EXPORT_MAX = 1600;

/**
 * Zonas tipicas de un screenshot de RuneLite donde aparece informacion
 * personal o del personaje: barra de titulo (RSN), overlays superiores
 * (XP tracker / kill count), minimapa con orbes y niveles, chat y panel
 * lateral (cuenta/correo, skills, XP). Es una base editable: el admin
 * puede anadir mas zonas.
 */
const RUNELITE_PRESET: Region[] = [
  { x: 0, y: 0, w: 1, h: 0.035, mode: "black" },
  { x: 0, y: 0.035, w: 0.3, h: 0.365, mode: "black" },
  { x: 0.54, y: 0, w: 0.245, h: 0.4, mode: "black" },
  { x: 0, y: 0.68, w: 0.58, h: 0.32, mode: "black" },
  { x: 0.775, y: 0, w: 0.225, h: 1, mode: "black" },
];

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

export default function ImageRedactor({
  file,
  currentIndex,
  totalCount,
  onCancel,
  onConfirm,
}: ImageRedactorProps) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState("");
  const [regions, setRegions] = useState<Region[]>([]);
  const [mode, setMode] = useState<CensorMode>("black");
  const [drag, setDrag] = useState<Region | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const baseName = file.name.replace(/\.[^.]+$/, "") || "foto";

  useEffect(() => {
    let cancelled = false;
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    setImg(null);
    setLoadError("");
    setRegions([]);
    setDrag(null);
    setMode("black");
    setUploading(false);
    setError("");
    dragStart.current = null;

    image.onload = () => {
      if (!cancelled) setImg(image);
    };
    image.onerror = () => {
      if (!cancelled) {
        setLoadError(
          "No se pudo leer esta imagen. Prueba con un archivo JPG, PNG o WEBP."
        );
      }
    };
    image.src = objectUrl;

    return () => {
      cancelled = true;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const preview = useMemo(() => {
    if (!img) return null;
    const scale = Math.min(
      1,
      PREVIEW_MAX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    );
    return {
      w: Math.max(1, Math.round(img.naturalWidth * scale)),
      h: Math.max(1, Math.round(img.naturalHeight * scale)),
    };
  }, [img]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img || !preview) return;
    canvas.width = preview.w;
    canvas.height = preview.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, preview.w, preview.h);
    ctx.drawImage(img, 0, 0, preview.w, preview.h);

    for (const region of regions) {
      applyRegion(ctx, region, preview.w, preview.h);
    }

    if (drag) {
      const sx = drag.x * preview.w;
      const sy = drag.y * preview.h;
      const sw = drag.w * preview.w;
      const sh = drag.h * preview.h;
      ctx.save();
      ctx.fillStyle = "rgba(255, 42, 85, 0.28)";
      ctx.strokeStyle = "#ff2a55";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.restore();
    }
  }, [img, preview, regions, drag]);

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
    if (!img || uploading) return;
    const p = pointerToNorm(e);
    if (!p) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = p;
    setDrag({ x: p.x, y: p.y, w: 0, h: 0, mode });
    setError("");
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStart.current) return;
    const p = pointerToNorm(e);
    if (!p) return;
    const rect = normalizeRect(
      dragStart.current.x,
      dragStart.current.y,
      p.x,
      p.y
    );
    setDrag({ ...rect, mode });
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStart.current) return;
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
      setRegions((prev) => [...prev, { ...rect, mode }]);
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

  const confirm = async () => {
    if (!img || uploading) return;
    setUploading(true);
    setError("");
    try {
      const scale = Math.min(
        1,
        EXPORT_MAX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
      );
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No se pudo procesar la imagen.");
      ctx.fillStyle = "#0b0d12";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      for (const region of regions) {
        applyRegion(ctx, region, width, height);
      }

      let blob: Blob | null = null;
      for (const quality of [0.85, 0.7, 0.55]) {
        const candidate = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality)
        );
        if (candidate && candidate.size <= 3.5 * 1024 * 1024) {
          blob = candidate;
          break;
        }
      }
      if (!blob) {
        throw new Error(
          "La imagen sigue siendo demasiado grande después de comprimirla."
        );
      }

      // Al redibujar en canvas y exportar como JPEG se eliminan los metadatos
      // EXIF/GPS del archivo original.
      await onConfirm(blob, `${baseName}.jpg`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo subir la foto."
      );
      setUploading(false);
    }
  };

  return (
    <div
      className="redactor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Censurar foto antes de subir"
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
            {currentIndex + 1} de {totalCount}
          </span>
        </p>
        <p className="redactor-subtip">
          ¿Captura de RuneLite? Usa <b>Auto RuneLite</b> para tapar de una vez
          la barra de título, overlays de XP/kill count, minimapa con niveles y
          orbes, chat y panel lateral (cuenta, skills y XP). Revisa la vista
          previa: números de XP flotantes sobre el juego, el nombre sobre tu
          personaje u overlays movidos pueden necesitar un recuadro manual.
        </p>

        <div className="redactor-toolbar">
          <button
            type="button"
            className={`redactor-tool${mode === "black" ? " active" : ""}`}
            onClick={() => setMode("black")}
            disabled={uploading}
          >
            ⬛ Bloque negro
          </button>
          <button
            type="button"
            className={`redactor-tool${mode === "pixel" ? " active" : ""}`}
            onClick={() => setMode("pixel")}
            disabled={uploading}
          >
            ▦ Pixelar
          </button>
          <button
            type="button"
            className="redactor-tool auto"
            onClick={() => {
              setRegions(RUNELITE_PRESET.map((r) => ({ ...r })));
              setError("");
            }}
            disabled={uploading || !img}
            title="Tapa barra de título, minimapa, chat y panel lateral"
          >
            ✨ Auto RuneLite
          </button>
          <span className="redactor-spacer" />
          <button
            type="button"
            className="admin-btn ghost"
            onClick={() => setRegions((prev) => prev.slice(0, -1))}
            disabled={regions.length === 0 || uploading}
          >
            Deshacer
          </button>
          <button
            type="button"
            className="admin-btn ghost"
            onClick={() => setRegions([])}
            disabled={regions.length === 0 || uploading}
          >
            Quitar todo
          </button>
        </div>

        <div className="redactor-stage">
          {loadError ? (
            <div className="order-status error">{loadError}</div>
          ) : !img || !preview ? (
            <div className="redactor-loading">Cargando imagen...</div>
          ) : (
            <canvas
              ref={canvasRef}
              className="redactor-canvas"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
            />
          )}
        </div>

        {regions.length > 0 && (
          <div className="redactor-count">
            {regions.length} {regions.length === 1 ? "zona censurada" : "zonas censuradas"}
          </div>
        )}

        {error && (
          <div className="order-status error" role="alert" style={{ marginTop: 10 }}>
            {error}
          </div>
        )}

        <div className="redactor-footer">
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
            disabled={!img || !preview || uploading}
          >
            {uploading ? "Subiendo..." : "Subir foto"}
          </button>
        </div>
      </div>
    </div>
  );
}

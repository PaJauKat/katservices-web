import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const DEFAULT_MODEL = "google/gemini-3.8-flash";

const PROMPT = `You are a privacy redaction assistant for OSRS RuneLite screenshots. Find and box ONLY these four kinds of sensitive information:

1. Player names / RSNs inside the chat box: any username in public, clan, private or system chat messages (for example "Zorrita has achieved...", "Sebaspb: ...", "Rhaegnar: ...").
2. Kill count messages or kill count numbers inside the chat box (for example "Your kill count is...", "You have killed ...", "Kills: ...", boss kill count chat messages).
3. The total XP / total experience counter displayed next to the minimap (the aggregate total XP number or overlay near the minimap). This is NOT individual skill levels, not the minimap orbs, and not XP drops elsewhere.
4. Any letters, words or tags inside square brackets "[]" in the chat box (for example "[RCH]", "[Clan]", "[CC]", "[PM]", "[Group]"). Box the bracketed token itself.

Do NOT censor anything else. In particular, do NOT censor:
- the window title bar, account panel, sidebar or plugin lists,
- the minimap itself, compass, orbs or individual skill levels,
- player names above characters or other in-game overlays unless they appear in chat,
- boss/raid timers, points, score overlays or TFA/raid stats panels,
- XP tracker overlays or XP drops elsewhere on screen,
- inventory, prayers, combat action, environment or normal gameplay UI.

Use tight boxes around only the sensitive text/numbers. For a chat line, cover only the line or part containing the name, kill count or bracketed tag (do not black out the whole chatbox unless every line needs it). Leave a small margin so the full text is hidden.

Coordinates are on a 0-1000 scale relative to image width and height: x,y = top-left corner; w,h = width and height. Return ONLY a JSON object with this exact shape:
{"boxes":[{"x":number,"y":number,"w":number,"h":number,"label":"short label"}]}
If none of these kinds of information are visible, return {"boxes":[]}.`;

interface RawBox {
  x?: unknown;
  y?: unknown;
  w?: unknown;
  h?: unknown;
  label?: unknown;
}

function toNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseJsonLoosely(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    /* intentar extraer */
  }
  const objStart = cleaned.indexOf("{");
  const objEnd = cleaned.lastIndexOf("}");
  if (objStart >= 0 && objEnd > objStart) {
    try {
      return JSON.parse(cleaned.slice(objStart, objEnd + 1));
    } catch {
      /* seguir */
    }
  }
  const arrStart = cleaned.indexOf("[");
  const arrEnd = cleaned.lastIndexOf("]");
  if (arrStart >= 0 && arrEnd > arrStart) {
    try {
      return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
    } catch {
      /* nada */
    }
  }
  return null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export async function POST(req: Request) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const apiKey = process.env.OPENROUTER_IMG_CENSOR_KEY ?? "";
  if (!apiKey) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "La censura con IA no está configurada en este despliegue. Puedes censurar la foto manualmente.",
      },
      { status: 503 }
    );
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`redact-ai:${ip}`, 80, 10 * 60 * 1000);
  if (!rl.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: `Demasiadas imágenes analizadas. Espera ${rl.retryAfterSeconds}s o censura manualmente.`,
      },
      { status: 429 }
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Solicitud inválida." },
      { status: 400 }
    );
  }

  const file = form.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json(
      { ok: false, error: "Falta la imagen a analizar." },
      { status: 400 }
    );
  }
  const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
  if (!allowedTypes.has(file.type)) {
    return NextResponse.json(
      { ok: false, error: "Formato de imagen no soportado para la IA." },
      { status: 400 }
    );
  }
  if (file.size > 4 * 1024 * 1024) {
    return NextResponse.json(
      { ok: false, error: "La imagen es demasiado grande para analizarla." },
      { status: 413 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const base64 = Buffer.from(bytes).toString("base64");
  const model = process.env.OPENROUTER_VISION_MODEL || DEFAULT_MODEL;

  let upstream: Response;
  try {
    upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://services.pajau.cl",
        "X-Title": "KatServices Admin Redactor",
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: PROMPT },
              {
                type: "image_url",
                image_url: { url: `data:${file.type};base64,${base64}` },
              },
            ],
          },
        ],
        temperature: 0.1,
        max_tokens: 2500,
      }),
      signal: AbortSignal.timeout(50000),
    });
  } catch (err) {
    console.error("AI redact request failed", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          "No se pudo contactar al servicio de IA. Puedes censurar la foto manualmente.",
      },
      { status: 502 }
    );
  }

  if (!upstream.ok) {
    const errText = await upstream.text().catch(() => "");
    console.error(
      "AI redact upstream error",
      upstream.status,
      errText.slice(0, 500)
    );
    return NextResponse.json(
      {
        ok: false,
        error:
          "El servicio de IA respondió con error. Puedes censurar la foto manualmente.",
      },
      { status: 502 }
    );
  }

  const json = (await upstream.json().catch(() => null)) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  } | null;
  const content = json?.choices?.[0]?.message?.content;
  let text = "";
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    text = content
      .map((part) =>
        part && typeof part === "object" && "text" in part
          ? String((part as { text?: unknown }).text ?? "")
          : ""
      )
      .join("\n");
  }

  const parsed = parseJsonLoosely(text);
  const rawBoxes: RawBox[] | null = Array.isArray(parsed)
    ? (parsed as RawBox[])
    : parsed &&
      typeof parsed === "object" &&
      Array.isArray((parsed as { boxes?: unknown }).boxes)
    ? ((parsed as { boxes: RawBox[] }).boxes)
    : null;

  if (!rawBoxes) {
    console.error("AI redact invalid response", text.slice(0, 500));
    return NextResponse.json(
      {
        ok: false,
        error:
          "La IA no devolvió zonas válidas. Puedes censurar la foto manualmente.",
      },
      { status: 502 }
    );
  }

  const parsedRaw = rawBoxes.slice(0, 40).map((raw) => ({
    x: toNumber(raw?.x),
    y: toNumber(raw?.y),
    w: toNumber(raw?.w),
    h: toNumber(raw?.h),
    label:
      typeof raw?.label === "string" ? raw.label.trim().slice(0, 40) : "sensitive",
  }));

  const maxCoord = parsedRaw.reduce((max, b) => {
    const values = [b.x, b.y, b.w, b.h].filter(
      (v): v is number => v != null
    );
    return Math.max(max, ...values.map((v) => Math.abs(v)));
  }, 0);
  const unit = maxCoord > 1.5 ? 1000 : 1;

  const boxes: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
  }> = [];

  for (const raw of parsedRaw) {
    if (raw.x == null || raw.y == null || raw.w == null || raw.h == null) {
      continue;
    }
    const x = clamp(raw.x / unit, 0, 1);
    const y = clamp(raw.y / unit, 0, 1);
    const w = clamp(raw.w / unit, 0, 1 - x);
    const h = clamp(raw.h / unit, 0, 1 - y);
    if (w < 0.005 || h < 0.005) continue;
    boxes.push({ x, y, w, h, label: raw.label });
  }

  return NextResponse.json(
    { ok: true, boxes, model },
    { headers: { "Cache-Control": "no-store" } }
  );
}

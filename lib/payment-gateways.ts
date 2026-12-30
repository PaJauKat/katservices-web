import { createHmac } from "node:crypto";

/**
 * Integraciones server-side con pasarelas de pago.
 * Las credenciales viven exclusivamente en variables de entorno.
 */

function paypalEnv(): "live" | "sandbox" {
  return (process.env.PAYPAL_ENV ?? "").trim().toLowerCase() === "live"
    ? "live"
    : "sandbox";
}

const PAYPAL_BASE =
  paypalEnv() === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";

const MP_BASE = "https://api.mercadopago.com";
const HTTP_UA = "KatServices/1.0 (+https://services.pajau.cl)";

const FLOW_BASE = (process.env.FLOW_API_BASE ?? "https://www.flow.cl/api")
  .trim()
  .replace(/\/+$/, "");

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

export function isPaypalApiConfigured(): boolean {
  if (!(env("PAYPAL_CLIENT_ID") && env("PAYPAL_CLIENT_SECRET"))) return false;
  // Never offer sandbox PayPal to real customers in production. Sandbox works
  // locally or in preview deployments; production requires live credentials.
  if (
    (process.env.VERCEL_ENV ?? "").trim() === "production" &&
    paypalEnv() !== "live"
  ) {
    return false;
  }
  return true;
}

export function isMercadoPagoApiConfigured(): boolean {
  return Boolean(env("MERCADOPAGO_ACCESS_TOKEN"));
}

export function isFlowApiConfigured(): boolean {
  return Boolean(env("FLOW_API_KEY") && env("FLOW_SECRET_KEY"));
}

/* ----------------------------- PayPal ----------------------------- */

async function paypalAccessToken(): Promise<string | null> {
  const clientId = env("PAYPAL_CLIENT_ID");
  const secret = env("PAYPAL_CLIENT_SECRET");
  if (!clientId || !secret) return null;
  try {
    const res = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      console.error("PayPal OAuth failed", res.status);
      return null;
    }
    const data = (await res.json()) as { access_token?: unknown };
    return typeof data.access_token === "string" ? data.access_token : null;
  } catch (err) {
    console.error(
      "PayPal OAuth request failed",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

export interface PaypalCreateInput {
  orderId: string;
  amountUSD: string;
  origin: string;
}

export async function createPaypalOrder(
  input: PaypalCreateInput
): Promise<string | null> {
  const token = await paypalAccessToken();
  if (!token) return null;
  try {
    const res = await fetch(`${PAYPAL_BASE}/v2/checkout/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [
          {
            reference_id: input.orderId,
            custom_id: input.orderId,
            description: `KatServices order ${input.orderId}`,
            amount: { currency_code: "USD", value: input.amountUSD },
          },
        ],
        application_context: {
          brand_name: "KatServices",
          user_action: "PAY_NOW",
          shipping_preference: "NO_SHIPPING",
          return_url: `${input.origin}/api/payments/return/paypal?orderId=${encodeURIComponent(input.orderId)}`,
          cancel_url: `${input.origin}/order/${encodeURIComponent(input.orderId)}?cancelled=1`,
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("PayPal create order failed", res.status, text.slice(0, 300));
      return null;
    }
    const data = (await res.json()) as {
      links?: Array<{ rel?: string; href?: string }>;
    };
    const approve = data.links?.find((l) => l.rel === "approve")?.href;
    return typeof approve === "string" ? approve : null;
  } catch (err) {
    console.error(
      "PayPal create order request failed",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

function paypalOrderMatches(
  order: {
    purchase_units?: Array<{
      reference_id?: string;
      custom_id?: string;
      payments?: {
        captures?: Array<{ custom_id?: string }>;
      };
    }>;
  },
  orderId: string
): boolean {
  const units = order.purchase_units ?? [];
  return units.some(
    (unit) =>
      unit.reference_id === orderId ||
      unit.custom_id === orderId ||
      (unit.payments?.captures ?? []).some((c) => c.custom_id === orderId)
  );
}

export async function capturePaypalOrder(
  paypalOrderId: string,
  orderId: string
): Promise<boolean> {
  const token = await paypalAccessToken();
  if (!token) return false;
  try {
    const res = await fetch(
      `${PAYPAL_BASE}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        status?: string;
        purchase_units?: Array<{
          reference_id?: string;
          custom_id?: string;
          payments?: { captures?: Array<{ custom_id?: string }> };
        }>;
      };
      return data.status === "COMPLETED" && paypalOrderMatches(data, orderId);
    }
    // If the order was already captured (for example a page reload), check
    // its current state instead of failing.
    const check = await fetch(
      `${PAYPAL_BASE}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!check.ok) {
      console.error("PayPal capture failed", res.status);
      return false;
    }
    const data = (await check.json()) as {
      status?: string;
      purchase_units?: Array<{
        reference_id?: string;
        custom_id?: string;
        payments?: { captures?: Array<{ custom_id?: string }> };
      }>;
    };
    return data.status === "COMPLETED" && paypalOrderMatches(data, orderId);
  } catch (err) {
    console.error(
      "PayPal capture request failed",
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

/* --------------------------- Mercado Pago -------------------------- */

export interface MercadoPagoCreateInput {
  orderId: string;
  amountCLP: string;
  origin: string;
  email: string;
}

export async function createMercadoPagoPreference(
  input: MercadoPagoCreateInput
): Promise<string | null> {
  const token = env("MERCADOPAGO_ACCESS_TOKEN");
  if (!token) return null;
  try {
    const res = await fetch(`${MP_BASE}/checkout/preferences`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": HTTP_UA,
        Accept: "application/json",
      },
      body: JSON.stringify({
        items: [
          {
            title: `KatServices order ${input.orderId}`,
            quantity: 1,
            currency_id: "CLP",
            unit_price: Math.max(1, Math.round(Number(input.amountCLP))),
          },
        ],
        payer: { email: input.email },
        external_reference: input.orderId,
        statement_descriptor: "KATSERVICES",
        notification_url: `${input.origin}/api/payments/webhook/mercadopago`,
        back_urls: {
          success: `${input.origin}/api/payments/return/mercadopago?orderId=${encodeURIComponent(input.orderId)}`,
          pending: `${input.origin}/api/payments/return/mercadopago?orderId=${encodeURIComponent(input.orderId)}`,
          failure: `${input.origin}/api/payments/return/mercadopago?orderId=${encodeURIComponent(input.orderId)}`,
        },
        auto_return: "approved",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("Mercado Pago preference failed", res.status, text.slice(0, 300));
      return null;
    }
    const data = (await res.json()) as {
      init_point?: unknown;
      sandbox_init_point?: unknown;
    };
    const url = token.startsWith("TEST-")
      ? data.sandbox_init_point
      : data.init_point;
    return typeof url === "string" && url ? url : null;
  } catch (err) {
    console.error(
      "Mercado Pago preference request failed",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

export interface MercadoPagoPayment {
  status: string;
  externalReference: string | null;
  transactionAmount: number;
}

export async function getMercadoPagoPayment(
  paymentId: string
): Promise<MercadoPagoPayment | null> {
  const token = env("MERCADOPAGO_ACCESS_TOKEN");
  if (!token || !paymentId) return null;
  try {
    const res = await fetch(
      `${MP_BASE}/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "User-Agent": HTTP_UA,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!res.ok) {
      console.error("Mercado Pago payment lookup failed", res.status);
      return null;
    }
    const data = (await res.json()) as {
      status?: unknown;
      external_reference?: unknown;
      transaction_amount?: unknown;
    };
    if (typeof data.status !== "string") return null;
    return {
      status: data.status,
      externalReference:
        typeof data.external_reference === "string"
          ? data.external_reference
          : null,
      transactionAmount: Number(data.transaction_amount ?? 0),
    };
  } catch (err) {
    console.error(
      "Mercado Pago payment request failed",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

/* ------------------------------ Flow ------------------------------- */

function flowSign(params: Record<string, string>, secret: string): string {
  const keys = Object.keys(params).sort();
  const toSign = keys.map((key) => `${key}${params[key]}`).join("");
  return createHmac("sha256", secret).update(toSign).digest("hex");
}

export interface FlowCreateInput {
  orderId: string;
  amountCLP: string;
  origin: string;
  email: string;
}

export async function createFlowPayment(
  input: FlowCreateInput
): Promise<string | null> {
  const apiKey = env("FLOW_API_KEY");
  const secret = env("FLOW_SECRET_KEY");
  if (!apiKey || !secret) return null;
  try {
    const params: Record<string, string> = {
      apiKey,
      commerceOrder: input.orderId,
      subject: `KatServices order ${input.orderId}`,
      currency: "CLP",
      amount: String(Math.max(1, Math.round(Number(input.amountCLP)))),
      email: input.email,
      urlConfirmation: `${input.origin}/api/payments/webhook/flow`,
      urlReturn: `${input.origin}/api/payments/return/flow`,
    };
    params.s = flowSign(params, secret);

    const res = await fetch(`${FLOW_BASE}/payment/create`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("Flow create payment failed", res.status, text.slice(0, 300));
      return null;
    }
    const data = (await res.json()) as { url?: unknown; token?: unknown };
    if (typeof data.url !== "string" || typeof data.token !== "string") {
      console.error("Flow create payment returned no url/token");
      return null;
    }
    return `${data.url}?token=${encodeURIComponent(data.token)}`;
  } catch (err) {
    console.error(
      "Flow create payment request failed",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

export interface FlowPaymentStatus {
  status: number;
  commerceOrder: string | null;
  amount: number;
}

export async function getFlowPaymentStatus(
  token: string
): Promise<FlowPaymentStatus | null> {
  const apiKey = env("FLOW_API_KEY");
  const secret = env("FLOW_SECRET_KEY");
  if (!apiKey || !secret || !token) return null;
  try {
    const params: Record<string, string> = { apiKey, token };
    params.s = flowSign(params, secret);
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${FLOW_BASE}/payment/getStatus?${query}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      console.error("Flow status lookup failed", res.status);
      return null;
    }
    const data = (await res.json()) as {
      status?: unknown;
      commerceOrder?: unknown;
      amount?: unknown;
    };
    const status = Number(data.status);
    if (!Number.isFinite(status)) return null;
    return {
      status,
      commerceOrder:
        typeof data.commerceOrder === "string" ? data.commerceOrder : null,
      amount: Number(data.amount ?? 0),
    };
  } catch (err) {
    console.error(
      "Flow status request failed",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

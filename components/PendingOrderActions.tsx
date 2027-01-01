"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import GpConversion from "@/components/GpConversion";
import PaymentMethodIcon from "@/components/PaymentMethodIcon";
import { isFiatCurrency, type FiatCurrency } from "@/lib/exchange";
import type { CurrencyCode } from "@/lib/types";
import {
  PAYMENT_METHOD_LABELS,
  paymentCurrencyForMethod,
  type PaymentInstructions,
  type PaymentMethodId,
  type PaymentMethodOption,
} from "@/lib/payment-types";

interface PaymentsResponse {
  ok?: boolean;
  methods?: PaymentMethodOption[];
}

interface PaymentUpdateResponse {
  ok?: boolean;
  error?: string;
  payment?: PaymentInstructions;
}

interface PendingOrderActionsProps {
  orderId: string;
  /** Last chosen method, used only as the initial option; customers can switch freely. */
  initialMethod: PaymentMethodId | null;
  initialPaymentUrl?: string | null;
  initialPaymentCurrency?: CurrencyCode | null;
  initialPaymentAmount?: number | null;
  initialPaymentRate?: number | null;
  totalGP: number;
  orderCurrency: CurrencyCode;
  signedIn: boolean;
  canCancel?: boolean;
  /** Open the method picker immediately (used on the public order page). */
  defaultOpen?: boolean;
  signInRedirect?: string;
  /** Where to navigate after cancelling; defaults to refreshing the current page. */
  afterCancelHref?: string;
}

export default function PendingOrderActions({
  orderId,
  initialMethod,
  initialPaymentUrl,
  initialPaymentCurrency,
  initialPaymentAmount,
  initialPaymentRate,
  totalGP,
  orderCurrency,
  signedIn,
  canCancel = true,
  defaultOpen = false,
  signInRedirect,
  afterCancelHref,
}: PendingOrderActionsProps) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [methods, setMethods] = useState<PaymentMethodOption[]>([]);
  const [methodsState, setMethodsState] = useState<
    "idle" | "loading" | "loaded" | "error"
  >("idle");
  const [methodId, setMethodId] = useState<PaymentMethodId | null>(
    initialMethod
  );
  const [methodsReloadKey, setMethodsReloadKey] = useState(0);
  const [busy, setBusy] = useState<"pay" | "cancel" | null>(null);
  const [error, setError] = useState("");
  const [payment, setPayment] = useState<PaymentInstructions | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setMethodsState("loading");
    fetch("/api/payments", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load payment methods.");
        return (await res.json()) as PaymentsResponse;
      })
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data.methods) ? data.methods : [];
        setMethods(list);
        setMethodsState("loaded");
        setMethodId((current) => {
          if (!current) return null;
          const available = list.filter((m) => !m.requiresAccount || signedIn);
          return available.some((m) => m.id === current) ? current : null;
        });
      })
      .catch(() => {
        if (!active) return;
        setMethodsState("error");
      });
    return () => {
      active = false;
    };
  }, [open, methodsReloadKey, signedIn]);

  const togglePicker = () => {
    setError("");
    setOpen((value) => !value);
  };

  const retryMethods = () => {
    setMethodsReloadKey((key) => key + 1);
  };

  const startPayment = async () => {
    if (busy || !methodId) return;
    setBusy("pay");
    setError("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(orderId)}/payment`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentMethod: methodId }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as PaymentUpdateResponse;
      if (!res.ok || !data.ok || !data.payment) {
        throw new Error(data.error ?? "Could not start the payment.");
      }
      setPayment(data.payment);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not start the payment."
      );
    } finally {
      setBusy(null);
    }
  };

  const cancelOrder = async () => {
    if (busy) return;
    if (
      !window.confirm(
        "Cancel this order? It will be permanently deleted and no payment will be required."
      )
    ) {
      return;
    }
    setBusy("cancel");
    setError("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(orderId)}/cancel`,
        { method: "POST" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Could not cancel the order.");
      }
      setPayment(null);
      if (afterCancelHref) {
        router.replace(afterCancelHref);
      } else {
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not cancel the order."
      );
    } finally {
      setBusy(null);
    }
  };

  const selectedMethod = methods.find((m) => m.id === methodId) ?? null;
  const selectedCurrency = methodId
    ? paymentCurrencyForMethod(methodId, orderCurrency)
    : null;
  const selectedFiat: FiatCurrency | null =
    selectedCurrency && selectedCurrency !== "GP" ? selectedCurrency : null;

  const savedMethod =
    initialMethod && initialPaymentUrl ? initialMethod : null;
  const savedCurrency = savedMethod
    ? isFiatCurrency(initialPaymentCurrency)
      ? initialPaymentCurrency
      : paymentCurrencyForMethod(savedMethod, orderCurrency)
    : null;
  const savedFiat: FiatCurrency | null =
    savedCurrency && savedCurrency !== "GP" ? savedCurrency : null;

  const redirectTarget = signInRedirect ?? `/order/${encodeURIComponent(orderId)}`;
  const signInHref = `/auth/sign-in?redirectTo=${encodeURIComponent(
    redirectTarget
  )}`;

  return (
    <div className="account-order-actions">
      {!defaultOpen && (
        <div className="account-order-action-buttons">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={togglePicker}
            disabled={busy !== null}
            aria-expanded={open}
          >
            <span>
              {open
                ? "Hide payment methods"
                : savedMethod || payment
                  ? "Choose another method"
                  : "Pay order"}
            </span>
            <span aria-hidden="true">{open ? "↑" : "→"}</span>
          </button>
          {canCancel && (
            <button
              type="button"
              className="btn btn-secondary btn-sm account-order-cancel"
              onClick={cancelOrder}
              disabled={busy !== null}
            >
              {busy === "cancel" ? "Cancelling..." : "Cancel order"}
            </button>
          )}
        </div>
      )}

      {savedMethod && initialPaymentUrl && !payment && (
        <div className="payment-panel account-order-payment-panel">
          <div className="payment-panel-head">
            <span className="payment-panel-title">
              <PaymentMethodIcon method={savedMethod} size="sm" />
              <span>{PAYMENT_METHOD_LABELS[savedMethod]}</span>
            </span>
            <span className="payment-panel-tag">Pending</span>
          </div>
          {savedFiat && (
            <GpConversion
              totalGP={totalGP}
              currency={savedFiat}
              amount={initialPaymentAmount ?? undefined}
              ratePerMillion={initialPaymentRate ?? undefined}
            />
          )}
          <a
            href={initialPaymentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            <span>Continue payment</span>
            <span aria-hidden="true">↗</span>
          </a>
          <p className="payment-note">
            You can continue with this link or choose another method below.
          </p>
        </div>
      )}

      {open && (
        <div className="account-order-paybox">
          {methodsState === "loading" && (
            <div className="pay-methods-loading">Loading…</div>
          )}
          {methodsState === "error" && (
            <div className="order-status error">
              Could not load payment methods.{" "}
              <button
                type="button"
                className="account-order-retry"
                onClick={retryMethods}
              >
                Try again
              </button>
            </div>
          )}
          {methodsState === "loaded" && methods.length === 0 && (
            <div className="order-status error">
              No payment methods are configured.
            </div>
          )}
          {methodsState === "loaded" && methods.length > 0 && (
            <>
              <div className="pay-methods">
                <div className="field-label">Choose a payment method</div>
                <div className="pay-methods-grid">
                  {methods.map((m) => {
                    const locked = m.requiresAccount && !signedIn;
                    if (locked) {
                      return (
                        <Link
                          key={m.id}
                          href={signInHref}
                          className="pay-method locked"
                          title="Sign in to unlock"
                        >
                          <PaymentMethodIcon method={m.id} />
                          <span className="pay-method-text">
                            <b>{m.label}</b>
                            {m.hint && <small>{m.hint}</small>}
                          </span>
                          <span className="pay-method-lock">Account</span>
                        </Link>
                      );
                    }
                    const selected = methodId === m.id;
                    return (
                      <button
                        type="button"
                        key={m.id}
                        className={`pay-method${selected ? " selected" : ""}`}
                        onClick={() => {
                          setMethodId(m.id);
                          setPayment(null);
                          setError("");
                        }}
                        aria-pressed={selected}
                      >
                        <PaymentMethodIcon method={m.id} />
                        <span className="pay-method-text">
                          <b>{m.label}</b>
                          {m.hint && <small>{m.hint}</small>}
                        </span>
                        {selected && (
                          <span className="pay-method-check" aria-hidden="true">
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedFiat && (
                <div className="pay-conversion-preview">
                  <span className="pay-conversion-label">
                    OSRS GP converted to {selectedFiat} — hover the icon for the
                    current rate
                  </span>
                  <GpConversion totalGP={totalGP} currency={selectedFiat} />
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={startPayment}
                disabled={busy === "pay" || !selectedMethod}
              >
                {busy === "pay"
                  ? "Starting payment..."
                  : selectedMethod
                    ? `Pay with ${selectedMethod.label}`
                    : "Select a payment method"}
              </button>
            </>
          )}
        </div>
      )}

      {defaultOpen && canCancel && (
        <div className="account-order-action-buttons">
          <button
            type="button"
            className="btn btn-secondary btn-sm account-order-cancel"
            onClick={cancelOrder}
            disabled={busy !== null}
          >
            {busy === "cancel" ? "Cancelling..." : "Cancel order"}
          </button>
        </div>
      )}

      {error && (
        <div className="order-status error" role="alert">
          {error}
        </div>
      )}

      {payment && (
        <div className="payment-panel account-order-payment-panel">
          <div className="payment-panel-head">
            <span className="payment-panel-title">
              <PaymentMethodIcon method={payment.methodId} size="sm" />
              <span>{payment.label}</span>
            </span>
            <span className="payment-panel-tag">Pending</span>
          </div>
          {payment.conversion && (
            <GpConversion
              totalGP={totalGP}
              currency={payment.conversion.currency}
              amount={payment.conversion.amount}
              ratePerMillion={payment.conversion.ratePerMillion}
              rateLive={payment.conversion.rateLive}
            />
          )}
          <ul className="payment-lines">
            {payment.lines.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
          {payment.payUrl && (
            <a
              href={payment.payUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
            >
              <span>{payment.payLabel ?? "Pay now"}</span>
              <span aria-hidden="true">↗</span>
            </a>
          )}
          <p className="payment-note">
            If this method doesn&apos;t work, you can choose another one
            anytime. We&apos;ll confirm your order once payment is received.
          </p>
        </div>
      )}
    </div>
  );
}

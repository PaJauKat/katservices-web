"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useShop } from "@/components/ShopProvider";
import {
  formatDiscountPercent,
  formatGP,
  type AccountSummary,
} from "@/lib/review-types";
import type {
  PaymentInstructions,
  PaymentMethodId,
  PaymentMethodOption,
} from "@/lib/payment-types";

export interface CompletedOrder {
  orderId: string;
  subtotalGP: number;
  discountBps: number;
  discountGP: number;
  totalGP: number;
  tierKey?: string | null;
  payment: PaymentInstructions;
  guest: boolean;
}

interface OrderResponse {
  ok: boolean;
  error?: string;
  orderId?: string;
  subtotalGP?: number;
  discountBps?: number;
  discountGP?: number;
  totalGP?: number;
  tierKey?: string | null;
  payment?: PaymentInstructions;
  guest?: boolean;
}

interface AccountResponse {
  ok?: boolean;
  account?: AccountSummary;
}

interface PaymentsResponse {
  ok?: boolean;
  methods?: PaymentMethodOption[];
}

interface CheckoutFormProps {
  /** Se llama tras enviar el pedido con exito. */
  onOrderDone?: (order: CompletedOrder) => void;
}

export default function CheckoutForm({ onOrderDone }: CheckoutFormProps) {
  const { cart, clearCart, cartTotalGP, currency } = useShop();

  const [contact, setContact] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [accountChecked, setAccountChecked] = useState(false);
  const [methods, setMethods] = useState<PaymentMethodOption[]>([]);
  const [methodsLoaded, setMethodsLoaded] = useState(false);
  const [methodId, setMethodId] = useState<PaymentMethodId>("osrsgp");

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      fetch("/api/account/me", { cache: "no-store" }).then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as AccountResponse;
      }),
      fetch("/api/payments", { cache: "no-store" }).then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as PaymentsResponse;
      }),
    ]).then(([accountResult, methodsResult]) => {
      if (!active) return;
      if (
        accountResult.status === "fulfilled" &&
        accountResult.value?.ok &&
        accountResult.value.account
      ) {
        setAccount(accountResult.value.account);
      }
      setAccountChecked(true);
      if (
        methodsResult.status === "fulfilled" &&
        methodsResult.value?.ok &&
        Array.isArray(methodsResult.value.methods)
      ) {
        setMethods(methodsResult.value.methods);
      }
      setMethodsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!methodsLoaded || !accountChecked) return;
    const allowed = methods.filter((m) => !m.requiresAccount || account);
    if (allowed.length === 0) return;
    if (!allowed.some((m) => m.id === methodId)) {
      setMethodId(allowed[0].id);
    }
  }, [methodsLoaded, accountChecked, account, methods, methodId]);

  const tier = account?.tier.current ?? null;
  const discountBps = tier?.discountBps ?? 0;
  const estimatedDiscountGP =
    discountBps > 0
      ? Math.min(cartTotalGP, Math.floor((cartTotalGP * discountBps) / 10_000))
      : 0;
  const estimatedTotalGP = cartTotalGP - estimatedDiscountGP;

  const submitOrder = async () => {
    if (status === "loading") return;
    setStatus("loading");
    setStatusMsg("");
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact: contact.trim(),
          currency,
          paymentMethod: methodId,
          items: cart,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as OrderResponse;
      if (data.ok && data.orderId && data.payment) {
        const completed: CompletedOrder = {
          orderId: data.orderId,
          subtotalGP: data.subtotalGP ?? cartTotalGP,
          discountBps: data.discountBps ?? 0,
          discountGP: data.discountGP ?? 0,
          totalGP: data.totalGP ?? cartTotalGP,
          tierKey: data.tierKey ?? null,
          payment: data.payment,
          guest: Boolean(data.guest),
        };
        clearCart();
        onOrderDone?.(completed);
        return;
      }
      setStatus("error");
      setStatusMsg(data.error ?? "Could not place the order. Please try again.");
    } catch {
      setStatus("error");
      setStatusMsg("Network error. Please try again.");
    }
  };

  return (
    <div className="checkout-card">
      <div className="checkout-head">
        <h4 className="checkout-title">Checkout</h4>
        {account && tier ? (
          <span
            className="checkout-account-chip"
            style={{
              color: tier.color,
              borderColor: /^#[0-9a-fA-F]{6}$/.test(tier.color)
                ? `${tier.color}66`
                : undefined,
              backgroundColor: /^#[0-9a-fA-F]{6}$/.test(tier.color)
                ? `${tier.color}1f`
                : undefined,
            }}
          >
            {tier.name}
            {discountBps > 0 ? ` · ${formatDiscountPercent(discountBps)} off` : ""}
          </span>
        ) : accountChecked ? (
          <span className="checkout-guest-chip">Guest checkout</span>
        ) : null}
      </div>

      {account && tier ? (
        <div className="checkout-account-row">
          <span className="checkout-account-text">
            {account.user.email ? `Signed in as ${account.user.email}` : "Signed in"}
          </span>
          <Link href="/account" className="checkout-tier-link">
            Account <span aria-hidden="true">→</span>
          </Link>
        </div>
      ) : accountChecked ? (
        <div className="checkout-guest-cta">
          <span className="checkout-guest-cta-text">
            <b>More payment methods?</b> Sign in for extra payment methods,
            discounts and order history.
          </span>
          <Link
            href="/auth/sign-in?redirectTo=/cart"
            className="btn btn-secondary btn-sm"
          >
            Sign in / Create account
          </Link>
        </div>
      ) : null}

      <div className="pay-methods">
        <div className="field-label">Payment method</div>
        {!methodsLoaded ? (
          <div className="pay-methods-loading">Loading…</div>
        ) : methods.length === 0 ? (
          <div className="order-status error">
            No payment methods are configured.
          </div>
        ) : (
          <div className="pay-methods-grid">
            {methods.map((m) => {
              const locked = m.requiresAccount && !account;
              const selected = methodId === m.id;
              if (locked) {
                return (
                  <Link
                    key={m.id}
                    href="/auth/sign-in?redirectTo=/cart"
                    className="pay-method locked"
                    title="Sign in to unlock"
                  >
                    <span className="pay-method-badge">{m.badge}</span>
                    <span className="pay-method-text">
                      <b>{m.label}</b>
                      {m.hint && <small>{m.hint}</small>}
                    </span>
                    <span className="pay-method-lock">Account</span>
                  </Link>
                );
              }
              return (
                <button
                  type="button"
                  key={m.id}
                  className={`pay-method${selected ? " selected" : ""}`}
                  onClick={() => setMethodId(m.id)}
                  aria-pressed={selected}
                >
                  <span className="pay-method-badge">{m.badge}</span>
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
        )}
      </div>

      {accountChecked && !account && (
        <div className="form-field">
          <label className="field-label" htmlFor="contact">
            Contact (optional)
          </label>
          <input
            id="contact"
            className="text-input"
            placeholder="Email or username"
            value={contact}
            maxLength={120}
            onChange={(e) => setContact(e.target.value)}
          />
        </div>
      )}

      {discountBps > 0 && (
        <div className="checkout-total-lines">
          <div>
            <span>Subtotal</span>
            <span>{formatGP(cartTotalGP)} GP</span>
          </div>
          <div className="discount" style={{ color: tier?.color }}>
            <span>Loyalty discount</span>
            <span>-{formatGP(estimatedDiscountGP)} GP</span>
          </div>
          <div className="total">
            <span>Your total</span>
            <span>{formatGP(estimatedTotalGP)} GP</span>
          </div>
        </div>
      )}

      <button
        className="btn btn-primary checkout-submit"
        onClick={submitOrder}
        disabled={
          status === "loading" || !methodsLoaded || methods.length === 0
        }
      >
        {status === "loading" ? "Placing order..." : "Place order"}
      </button>

      {status === "error" && statusMsg && (
        <div className="order-status error">{statusMsg}</div>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useShop } from "@/components/ShopProvider";
import CurrencySelector from "@/components/CurrencySelector";
import GpConversion from "@/components/GpConversion";
import { formatCurrency } from "@/lib/exchange";
import {
  formatDiscountPercent,
  formatGP,
  type AccountSummary,
} from "@/lib/review-types";

interface OrderResponse {
  ok: boolean;
  error?: string;
  orderId?: string;
}

interface AccountResponse {
  ok?: boolean;
  account?: AccountSummary;
}

export default function CheckoutForm() {
  const router = useRouter();
  const { cart, clearCart, cartTotalGP, currency, ratesLive, rsn } = useShop();

  const [contact, setContact] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [accountChecked, setAccountChecked] = useState(false);
  const orderPlacedRef = useRef(false);

  // Clear the cart only after the checkout page unmounts, so the customer
  // never sees the "empty cart" screen flash before the order page loads.
  useEffect(() => {
    return () => {
      if (orderPlacedRef.current) clearCart();
    };
  }, [clearCart]);

  useEffect(() => {
    let active = true;
    fetch("/api/account/me", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as AccountResponse;
      })
      .catch(() => null)
      .then((data) => {
        if (!active) return;
        if (data?.ok && data.account) setAccount(data.account);
        setAccountChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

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
          items: cart,
          rsn: rsn.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as OrderResponse;
      if (data.ok && data.orderId) {
        orderPlacedRef.current = true;
        router.push(`/order/${encodeURIComponent(data.orderId)}`);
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

      <div className="checkout-currency">
        <div className="field-label">Display currency</div>
        <CurrencySelector />
        {currency !== "GP" && (
          <p className="rates-hint">
            {ratesLive
              ? "Live rate via kat-data."
              : "Approximate conversion (offline rates)."}{" "}
            GP display: {formatCurrency(cartTotalGP, "GP")}
          </p>
        )}
      </div>

      <div className="checkout-total-lines">
        <div>
          <span>Subtotal</span>
          <span>{formatGP(cartTotalGP)} GP</span>
        </div>
        {discountBps > 0 && (
          <div className="discount" style={{ color: tier?.color }}>
            <span>Loyalty discount</span>
            <span>-{formatGP(estimatedDiscountGP)} GP</span>
          </div>
        )}
        <div className="total">
          <span>Your total</span>
          <span>{formatGP(estimatedTotalGP)} GP</span>
        </div>
        {currency !== "GP" && (
          <GpConversion
            totalGP={estimatedTotalGP}
            currency={currency}
            className="checkout-conversion"
          />
        )}
      </div>

      <button
        className="btn btn-primary checkout-submit"
        onClick={submitOrder}
        disabled={status === "loading" || cart.length === 0}
      >
        {status === "loading" ? "Placing order..." : "Place order"}
      </button>

      <p className="checkout-note">
        Next step: choose how to pay (OSRS GP, PayPal, Mercado Pago, bank
        transfer and more). You can cancel the order while it&apos;s pending
        payment.
      </p>

      {status === "error" && statusMsg && (
        <div className="order-status error">{statusMsg}</div>
      )}
    </div>
  );
}

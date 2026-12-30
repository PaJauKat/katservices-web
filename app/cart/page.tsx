"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useShop } from "@/components/ShopProvider";
import CartGroups from "@/components/CartGroups";
import CheckoutForm, { type CompletedOrder } from "@/components/CheckoutForm";
import CurrencySelector from "@/components/CurrencySelector";
import { formatCurrency } from "@/lib/exchange";
import { formatDiscountPercent } from "@/lib/review-types";
import { groupTotalGP } from "@/lib/pricing";

export default function CartPage() {
  const { cart, cartGroups, cartCount, cartTotalGP, currency, liveRates, ratesLive } =
    useShop();

  const [completed, setCompleted] = useState<CompletedOrder | null>(null);

  useEffect(() => {
    if (cart.length > 0) setCompleted(null);
  }, [cart.length]);

  if (completed) {
    const payment = completed.payment;
    return (
      <>
        <Link href="/" className="back-link">
          <span>←</span> Back to store
        </Link>
        <div className="cart-page-done checkout-success">
          <div className="checkout-success-icon" aria-hidden="true">
            ✓
          </div>
          <h1 className="section-title">Order placed!</h1>
          <p className="cart-page-done-text">
            Order <b>#{completed.orderId}</b> ·{" "}
            {formatCurrency(completed.totalGP, currency, liveRates)}
          </p>

          <div className="payment-panel">
            <div className="payment-panel-head">
              <span>Pay with {payment.label}</span>
              {completed.guest && (
                <span className="payment-panel-tag">Guest</span>
              )}
            </div>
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
              We&apos;ll confirm your order once payment is received.
            </p>
          </div>

          {completed.discountGP > 0 && (
            <p className="checkout-success-discount">
              {formatDiscountPercent(completed.discountBps)} loyalty discount
              applied · -
              {formatCurrency(completed.discountGP, currency, liveRates)}
            </p>
          )}

          {completed.guest && (
            <Link
              href="/auth/sign-in?redirectTo=/account"
              className="checkout-success-account"
            >
              Create an account to track your orders & unlock more payment
              methods →
            </Link>
          )}

          <Link href="/" className="btn btn-secondary">
            Back to store
          </Link>
        </div>
      </>
    );
  }

  if (cart.length === 0) {
    return (
      <>
        <Link href="/" className="back-link">
          <span>←</span> Back to store
        </Link>
        <div className="cart-page-empty">
          <div className="cart-empty-icon">🛒</div>
          <h1 className="section-title">Your cart is empty</h1>
          <p className="cart-page-done-text">
            Browse the services and add the tasks you want, or use the CA Tier
            calculator to build your order.
          </p>
          <Link href="/combat-achievements" className="btn btn-primary">
            <span>Browse services</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <Link href="/" className="back-link">
        <span>←</span> Back to store
      </Link>

      <div className="section-header">
        <div className="header-badge">CHECKOUT</div>
        <h1 className="section-title">
          Your <span className="highlight-red">order</span>
        </h1>
        <p className="section-sub">
          {cartCount} {cartCount === 1 ? "item" : "items"} across{" "}
          {cartGroups.length} {cartGroups.length === 1 ? "group" : "groups"}
        </p>
      </div>

      <div className="cart-page-grid">
        <div className="cart-page-items">
          <CartGroups detailed />
        </div>

        <div className="cart-page-side">
          <div className="cart-page-side-card">
            <h3 className="cart-page-side-title">Display currency</h3>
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

          <div className="cart-page-side-card">
            <h3 className="cart-page-side-title">Summary</h3>
            <div className="summary-list">
              {cartGroups.map((g) => (
                <div className="summary-row" key={g.key}>
                  <span>{g.isGear ? "Gear" : g.key}</span>
                  <b>{formatCurrency(groupTotalGP(g), currency, liveRates)}</b>
                </div>
              ))}
            </div>
            <div className="summary-total">
              <span>Total</span>
              <span className="gold">
                {formatCurrency(cartTotalGP, currency, liveRates)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="cart-page-checkout">
        <CheckoutForm onOrderDone={setCompleted} />
      </div>
    </>
  );
}

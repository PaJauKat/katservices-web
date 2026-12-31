"use client";

import Link from "next/link";
import { useShop } from "@/components/ShopProvider";
import CartGroups from "@/components/CartGroups";
import CheckoutForm from "@/components/CheckoutForm";

export default function CartPage() {
  const { cart, cartGroups, cartCount } = useShop();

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
          <CheckoutForm />
        </div>
      </div>
    </>
  );
}

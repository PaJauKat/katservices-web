"use client";

import Link from "next/link";
import { useShop } from "@/components/ShopProvider";
import CartGroups from "@/components/CartGroups";
import CurrencySelector from "@/components/CurrencySelector";
import GpConversion from "@/components/GpConversion";
import { formatCurrency } from "@/lib/exchange";

export default function CartDrawer() {
  const {
    cart,
    isCartOpen,
    closeCart,
    cartTotalGP,
    currency,
    liveRates,
    ratesLive,
  } = useShop();

  return (
    <>
      {isCartOpen && <div className="cart-backdrop" onClick={closeCart} />}
      <aside
        className={`cart-drawer${isCartOpen ? " open" : ""}`}
        aria-hidden={!isCartOpen}
      >
        <div className="cart-header">
          <h3>Your Cart</h3>
          <button className="cart-close" onClick={closeCart} aria-label="Close cart">
            ✕
          </button>
        </div>

        <div className="cart-body">
          {cart.length === 0 ? (
            <div className="cart-empty">
              <div className="cart-empty-icon">🛒</div>
              <p>Your cart is empty.</p>
              <small className="text">
                Browse the services and add a few tasks to build your order.
              </small>
            </div>
          ) : (
            <CartGroups />
          )}
        </div>

        {cart.length > 0 && (
          <div className="cart-footer">
            <div className="currency-selector-wrap">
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

            <div className="cart-total">
              <span className="cart-total-label">Total</span>
              <span className="cart-total-value">
                {formatCurrency(cartTotalGP, currency, liveRates)}
              </span>
            </div>

            {currency !== "GP" && (
              <GpConversion
                totalGP={cartTotalGP}
                currency={currency}
                liveRates={liveRates}
                className="cart-drawer-conversion"
              />
            )}

            <Link
              href="/cart"
              className="btn btn-primary cart-checkout-btn"
              onClick={closeCart}
            >
              <span>Checkout</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
      </aside>
    </>
  );
}

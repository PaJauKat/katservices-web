"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useShop } from "@/components/ShopProvider";
import DiscordButton from "@/components/DiscordButton";
import { formatCurrency } from "@/lib/exchange";
import { STORE, discordProfileUrl } from "@/lib/config";
import {
  formatDiscountPercent,
  formatGP,
  type AccountSummary,
} from "@/lib/review-types";

interface OrderResponse {
  ok: boolean;
  error?: string;
  orderId?: string;
  subtotalGP?: number;
  discountBps?: number;
  discountGP?: number;
  totalGP?: number;
  tierKey?: string | null;
}

interface AccountResponse {
  ok?: boolean;
  account?: AccountSummary;
}

interface CheckoutFormProps {
  /** Se llama tras enviar el pedido con exito (se firma con el orderId). */
  onOrderDone?: (orderId: string) => void;
}

export default function CheckoutForm({ onOrderDone }: CheckoutFormProps) {
  const { cart, cartGroups, clearCart, cartTotalGP, currency, liveRates } = useShop();

  const [discord, setDiscord] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [orderId, setOrderId] = useState("");
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [accountChecked, setAccountChecked] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/account/me", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as AccountResponse;
      })
      .then((data) => {
        if (!active || !data?.ok || !data.account) return;
        setAccount(data.account);
        const linkedDiscord = data.account.user.discordUsername;
        if (linkedDiscord) {
          setDiscord((prev) => prev || linkedDiscord);
        }
      })
      .catch(() => {
        /* guest checkout keeps working */
      })
      .finally(() => {
        if (active) setAccountChecked(true);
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
    setStatus("loading");
    setStatusMsg("");
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ discord: discord.trim(), currency, items: cart }),
      });
      const data = (await res.json()) as OrderResponse;
      if (data.ok) {
        setStatus("done");
        setOrderId(data.orderId ?? "");
        const discountMsg =
          data.discountGP && data.discountGP > 0
            ? ` Loyalty discount of ${formatGP(data.discountGP)} GP was applied.`
            : "";
        setStatusMsg(
          `Order sent!${discountMsg} We will message you on Discord to arrange payment in game.`
        );
        clearCart();
        onOrderDone?.(data.orderId ?? "");
      } else {
        setStatus("error");
        setStatusMsg(
          data.error ??
            "Could not send the order automatically. Please copy your cart and message us on Discord."
        );
      }
    } catch {
      setStatus("error");
      setStatusMsg("Network error. Please copy your cart and message us on Discord.");
    }
  };

  const copySummary = async () => {
    const lines: string[] = [];
    for (const g of cartGroups) {
      if (g.chargeBase && !g.isGear) {
        lines.push(`- Kill base [${g.key}]: ${formatCurrency(g.baseGP, "GP")}`);
      }
      for (const e of g.tasks) {
        const meta = g.isGear
          ? [e.option, e.content, e.note].filter(Boolean).join(" / ")
          : [e.content, e.note].filter(Boolean).join(" / ");
        const parts = meta ? ` [${meta}]` : "";
        const incl = e.coveredBy ? " [incl. with " + e.coveredBy + "]" : "";
        lines.push(
          `- ${e.text}${parts}${incl} x${e.qty} — ${formatCurrency(e.effGP * e.qty, "GP")}`
        );
      }
    }
    const totalLine =
      estimatedDiscountGP > 0
        ? `Total: ${formatCurrency(estimatedTotalGP, currency, liveRates)} (${formatDiscountPercent(discountBps)} loyalty discount included)`
        : `Total: ${formatCurrency(cartTotalGP, currency, liveRates)}`;
    const text = [
      "KatServices order request:",
      ...lines,
      totalLine,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="checkout-card">
      <h4 className="checkout-title">Request this order</h4>
      <p className="rates-hint" style={{ marginBottom: 12 }}>
        Payment is arranged in game in OSRS GP. Add your Discord username so we can
        contact you directly.
      </p>

      {account && tier && (
        <div
          className="checkout-tier"
          style={{
            borderColor: /^#[0-9a-fA-F]{6}$/.test(tier.color)
              ? `${tier.color}55`
              : undefined,
          }}
        >
          <div className="checkout-tier-top">
            <span
              className="checkout-tier-badge"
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
            </span>
            {discountBps > 0 ? (
              <span className="checkout-tier-off">
                {formatDiscountPercent(discountBps)} off
              </span>
            ) : (
              <span className="checkout-tier-off muted">Member</span>
            )}
          </div>

          {discountBps > 0 ? (
            <div className="checkout-tier-lines">
              <div>
                <span>Subtotal</span>
                <span>{formatGP(cartTotalGP)} GP</span>
              </div>
              <div className="discount" style={{ color: tier.color }}>
                <span>Loyalty discount</span>
                <span>-{formatGP(estimatedDiscountGP)} GP</span>
              </div>
              <div className="total">
                <span>Your total</span>
                <span>{formatGP(estimatedTotalGP)} GP</span>
              </div>
            </div>
          ) : account.tier.next ? (
            <p className="checkout-tier-hint">
              Spend <b>{formatGP(account.tier.gpToNext)} GP</b> more on completed
              orders to reach {account.tier.next.name} (
              {formatDiscountPercent(account.tier.next.discountBps)} off).
            </p>
          ) : null}

          <Link href="/account" className="checkout-tier-link">
            View account <span aria-hidden="true">→</span>
          </Link>
        </div>
      )}

      {accountChecked && !account && (
        <div className="checkout-signin-hint">
          <p>Sign in to track this order and unlock loyalty discounts.</p>
          <Link href="/auth/sign-in?redirectTo=/cart">Sign in</Link>
        </div>
      )}

      <div className="form-field">
        <label className="field-label" htmlFor="discord">
          Discord username (optional)
        </label>
        <input
          id="discord"
          className="text-input"
          placeholder="pajau"
          value={discord}
          maxLength={32}
          onChange={(e) => setDiscord(e.target.value)}
        />
      </div>

      <button
        className="btn btn-primary"
        style={{ width: "100%" }}
        onClick={submitOrder}
        disabled={status === "loading"}
      >
        {status === "loading" ? "Sending..." : "Send order to Discord"}
      </button>
      <button className="btn btn-secondary" style={{ width: "100%" }} onClick={copySummary}>
        Copy summary
      </button>

      {status !== "idle" && (
        <div className={`order-status ${status === "done" ? "success" : "error"}`}>
          {statusMsg}
        </div>
      )}
      {status === "error" && (
        <div style={{ marginTop: 10, width: "100%" }}>
          <DiscordButton
            className="btn btn-discord"
            label={
              discordProfileUrl
                ? "Open Discord"
                : `Copy @${STORE.discord.username} to contact`
            }
          />
        </div>
      )}
    </div>
  );
}

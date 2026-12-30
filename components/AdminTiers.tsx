"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  formatDiscountPercent,
  formatGP,
  type LoyaltyTier,
} from "@/lib/review-types";

function gpToMillions(gp: number): string {
  const millions = gp / 1_000_000;
  return Number.isInteger(millions) ? String(millions) : String(Number(millions.toFixed(3)));
}

function TierEditorRow({ tier }: { tier: LoyaltyTier }) {
  const router = useRouter();
  const [name, setName] = useState(tier.name);
  const [minMillions, setMinMillions] = useState(gpToMillions(tier.minLifetimeGp));
  const [discountPercent, setDiscountPercent] = useState(
    String(tier.discountBps / 100)
  );
  const [description, setDescription] = useState(tier.description ?? "");
  const [active, setActive] = useState(tier.active);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(tier.name);
    setMinMillions(gpToMillions(tier.minLifetimeGp));
    setDiscountPercent(String(tier.discountBps / 100));
    setDescription(tier.description ?? "");
    setActive(tier.active);
  }, [tier]);

  const parsedMillions = Number(minMillions);
  const parsedDiscount = Number(discountPercent);
  const previewGP =
    Number.isFinite(parsedMillions) && parsedMillions >= 0
      ? Math.round(parsedMillions * 1_000_000)
      : null;

  const save = async () => {
    setError(null);
    setMessage(null);
    if (!Number.isFinite(parsedMillions) || parsedMillions < 0) {
      setError("Los GP mínimos deben ser un número positivo.");
      return;
    }
    if (
      !Number.isFinite(parsedDiscount) ||
      parsedDiscount < 0 ||
      parsedDiscount > 90
    ) {
      setError("El descuento debe estar entre 0% y 90%.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/tiers/${encodeURIComponent(tier.key)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          minLifetimeGP: previewGP ?? 0,
          discountBps: Math.round(parsedDiscount * 100),
          description: description.trim() || null,
          active,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "No se pudo guardar el nivel.");
      }
      setMessage("Guardado ✓");
      router.refresh();
      window.setTimeout(() => setMessage(null), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error inesperado.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`admin-tier-row${active ? "" : " inactive"}`}>
      <div className="admin-tier-head">
        <span
          className="admin-tier-dot"
          style={{ backgroundColor: tier.color }}
          aria-hidden="true"
        />
        <span className="admin-tier-key">{tier.key}</span>
        <span className="admin-tier-now">
          {formatGP(tier.minLifetimeGp)} GP ·{" "}
          {formatDiscountPercent(tier.discountBps)} off
        </span>
      </div>

      <div className="admin-tier-fields">
        <label className="admin-tier-field">
          <span>Nombre</span>
          <input
            type="text"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="admin-tier-field">
          <span>Gasto mínimo (millones GP)</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={minMillions}
            onChange={(e) => setMinMillions(e.target.value)}
          />
          <small>{previewGP != null ? `${formatGP(previewGP)} GP` : "—"}</small>
        </label>
        <label className="admin-tier-field">
          <span>Descuento (%)</span>
          <input
            type="number"
            min={0}
            max={90}
            step="0.1"
            value={discountPercent}
            onChange={(e) => setDiscountPercent(e.target.value)}
          />
        </label>
        <label className="admin-tier-field wide">
          <span>Descripción</span>
          <input
            type="text"
            value={description}
            maxLength={200}
            placeholder="Beneficio visible en la cuenta del cliente"
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
      </div>

      <div className="admin-tier-actions">
        <label className="admin-tier-toggle">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          <span>Activo</span>
        </label>
        <button
          type="button"
          className="admin-btn primary"
          onClick={save}
          disabled={busy}
        >
          {busy ? "Guardando..." : "Guardar nivel"}
        </button>
        {message && <span className="admin-tier-ok">{message}</span>}
        {error && <span className="admin-tier-error">{error}</span>}
      </div>
    </div>
  );
}

export default function AdminTiers({ tiers }: { tiers: LoyaltyTier[] }) {
  return (
    <details className="admin-tiers">
      <summary>
        <span className="admin-tiers-title">Niveles de fidelidad</span>
        <span className="admin-tiers-hint">
          {tiers.length} niveles · descuentos por gasto acumulado en pedidos
          completados
        </span>
      </summary>
      <div className="admin-tier-list">
        <p className="admin-help">
          El nivel y descuento se calculan automáticamente con el total de
          pedidos completados de cada cuenta. Los pedidos pendientes no suman.
          El descuento se congela en cada pedido al momento de comprar.
        </p>
        {tiers.map((tier) => (
          <TierEditorRow key={tier.key} tier={tier} />
        ))}
      </div>
    </details>
  );
}

"use client";

import { useShop } from "@/components/ShopProvider";
import {
  formatMoneyWithCode,
  getRatePerMillion,
  gpToCurrency,
  type FiatCurrency,
  type LiveRates,
} from "@/lib/exchange";
import { formatGP } from "@/lib/review-types";

interface GpConversionProps {
  totalGP: number;
  currency: FiatCurrency;
  /** Optional override when the rates were already loaded server-side. */
  liveRates?: LiveRates;
  /** Snapshot values from a generated payment (overrides live conversion). */
  amount?: number | null;
  ratePerMillion?: number | null;
  rateLive?: boolean | null;
  className?: string;
}

/**
 * Shows clearly that prices are defined in OSRS GP and converted to a fiat
 * currency. Hovering/focusing the info icon reveals the current conversion
 * rate (how many units of fiat one 1M OSRS GP is worth).
 */
export default function GpConversion({
  totalGP,
  currency,
  liveRates,
  amount,
  ratePerMillion,
  rateLive,
  className,
}: GpConversionProps) {
  const shop = useShop();
  const rates = liveRates ?? shop.liveRates;
  const rateInfo = getRatePerMillion(currency, rates);
  const rate = ratePerMillion ?? rateInfo.rate;
  const isLive = rateLive ?? rateInfo.live;
  const convertedAmount = amount ?? gpToCurrency(totalGP, currency, rates);

  const gpLabel = `${formatGP(totalGP)} OSRS GP`;
  const fiatLabel = formatMoneyWithCode(convertedAmount, currency);
  const rateLabel = formatMoneyWithCode(rate, currency);
  const rateTitle =
    ratePerMillion != null ? "Rate used for this payment" : "Current rate";
  const rateSource = isLive
    ? "Live rate via kat-data"
    : "Approximate offline rate";
  const tooltip = `${rateTitle}: 1M OSRS GP = ${rateLabel} · ${rateSource}`;

  return (
    <span className={`gp-conversion${className ? ` ${className}` : ""}`}>
      <span className="gp-conversion-flow" title={tooltip}>
        <span className="gp-conversion-gp">{gpLabel}</span>
        <span className="gp-conversion-arrow" aria-hidden="true">
          →
        </span>
        <span className="gp-conversion-fiat">{fiatLabel}</span>
      </span>
      <span
        className="gp-conversion-info"
        tabIndex={0}
        role="note"
        aria-label={`Conversion rate: ${tooltip}`}
      >
        <span className="gp-conversion-info-icon" aria-hidden="true">
          i
        </span>
        <span className="gp-conversion-tooltip" role="tooltip">
          <b>{rateTitle}</b>
          <span>1M OSRS GP = {rateLabel}</span>
          <small>{rateSource}</small>
        </span>
      </span>
    </span>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { STORE } from "@/lib/config";

export const metadata: Metadata = {
  title: `Terms of Service | ${STORE.name}`,
  description:
    "The terms that apply when you use the KatServices store, create an account or place an order.",
};

const LAST_UPDATED = "December 29, 2026";

export default function TermsPage() {
  return (
    <div className="legal-page">
      <Link href="/" className="back-link">
        <span>←</span> Back to store
      </Link>

      <div className="legal-head">
        <div className="header-badge">LEGAL</div>
        <h1 className="section-title">Terms of Service</h1>
        <p className="section-sub">
          Last updated: {LAST_UPDATED}. By using the {STORE.name} store or
          creating an account, you agree to these terms.
        </p>
      </div>

      <div className="legal-card">
        <section className="legal-section">
          <h2>1. Service</h2>
          <p>
            {STORE.name} provides paid in-game OSRS services and related
            customer support. We are not affiliated with, endorsed by or
            sponsored by Jagex Ltd. Old School RuneScape and RuneScape are
            trademarks of Jagex Ltd.
          </p>
        </section>

        <section className="legal-section">
          <h2>2. Accounts</h2>
          <p>
            You may create an account using Discord or Google sign-in. You are
            responsible for activity under your account and for keeping your
            sign-in method secure. You must provide accurate information and
            may not impersonate another person or create accounts for abuse.
          </p>
        </section>

        <section className="legal-section">
          <h2>3. Orders and payment</h2>
          <ul>
            <li>
              Sending an order request through the store does not create a
              binding contract until we confirm availability and payment
              arrangements with you on Discord.
            </li>
            <li>
              Prices are displayed in OSRS GP with optional currency estimates.
              The GP amount shown at checkout is the amount used for your
              order, subject to any loyalty discount applied at the time.
            </li>
            <li>
              Payment must be arranged as agreed with our team. We may decline
              or cancel an order if payment is not completed, if the request is
              impossible or if we suspect fraud.
            </li>
          </ul>
        </section>

        <section className="legal-section">
          <h2>4. Loyalty discounts</h2>
          <p>
            Loyalty tiers and discounts are based on lifetime GP spent on
            completed orders and are applied automatically to new orders for
            signed-in customers. Tier thresholds and discounts may be updated
            from time to time; the discount snapshot saved on an order at
            checkout is final for that order. Guest orders do not earn
            lifetime spend until linked to an account where possible.
          </p>
        </section>

        <section className="legal-section">
          <h2>5. Delivery and reviews</h2>
          <p>
            Completion timelines depend on the service and are estimated in
            good faith. Once an order is completed we may send a private
            review link. Reviews may be moderated, edited for clarity or
            removed if they contain abusive, unlawful or misleading content.
            Public reviews are attributed to the display name you choose or
            shown as anonymous.
          </p>
        </section>

        <section className="legal-section">
          <h2>6. Acceptable use</h2>
          <p>
            You agree not to misuse the store, attempt to access other
            customers&apos; accounts or data, interfere with the service,
            submit false orders or reviews, or violate applicable rules or
            third-party terms, including Jagex&apos;s terms.
          </p>
        </section>

        <section className="legal-section">
          <h2>7. Limitation of liability</h2>
          <p>
            The store is provided on an &ldquo;as is&rdquo; basis. To the
            maximum extent permitted by law, {STORE.name} is not liable for
            indirect, incidental or consequential damages, or for delays
            caused by events outside our reasonable control. Nothing in these
            terms limits rights that cannot be limited by law.
          </p>
        </section>

        <section className="legal-section">
          <h2>8. Changes and contact</h2>
          <p>
            We may update these terms by posting a revised version on this
            page. Questions about these terms can be sent to us on Discord at{" "}
            <strong>@{STORE.discord.username}</strong>. Our{" "}
            <Link href="/privacy">Privacy Policy</Link> explains how we handle
            personal information.
          </p>
        </section>
      </div>
    </div>
  );
}

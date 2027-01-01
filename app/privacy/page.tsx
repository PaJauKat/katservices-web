import type { Metadata } from "next";
import Link from "next/link";
import { STORE } from "@/lib/config";

export const metadata: Metadata = {
  title: `Privacy Policy | ${STORE.name}`,
  description:
    "How KatServices collects, uses and protects your account, order and review information.",
};

const LAST_UPDATED = "December 31, 2026";

export default function PrivacyPage() {
  return (
    <div className="legal-page">
      <Link href="/" className="back-link">
        <span>←</span> Back to store
      </Link>

      <div className="legal-head">
        <div className="header-badge">LEGAL</div>
        <h1 className="section-title">Privacy Policy</h1>
        <p className="section-sub">
          Last updated: {LAST_UPDATED}. This policy explains what information{" "}
          {STORE.name} collects when you use our store, create an account or
          place an order, and how we use it.
        </p>
      </div>

      <div className="legal-card">
        <section className="legal-section">
          <h2>1. Information we collect</h2>
          <ul>
            <li>
              <strong>Account information.</strong> When you sign in with
              Discord or Google, we receive basic profile information from
              that provider: your name, email address, profile picture and
              provider account identifier. If you sign in with Discord, we may
              also read your Discord username and ID to verify your identity
              and link past guest orders. We never receive or store your
              provider password.
            </li>
            <li>
              <strong>Order information.</strong> When you send an order we
              store the order ID, chosen services, amounts in OSRS GP, currency
              preference, Discord username you provide, any loyalty tier or
              discount applied, account link, order status and completion
              details. Orders are also forwarded to our private Discord
              channel so we can contact you and arrange delivery.
            </li>
            <li>
              <strong>Reviews and photos.</strong> For completed orders we may
              store your rating, feedback text, display name (or anonymous
              preference), submission date and moderation status. Service
              photos uploaded by our team are stored privately and only shown
              on the associated review or admin panel.
            </li>
            <li>
              <strong>Public ranking profile.</strong> If you have completed
              orders, your total OSRS GP spent may appear on our public ranking
              page. You can choose a public username in your account or stay
              anonymous with only the first letter of your username shown and
              the rest hidden with asterisks; your email, Discord username and
              RuneScape name are never displayed on the ranking.
            </li>
            <li>
              <strong>Technical data.</strong> Like most websites, our hosting
              provider processes basic request data (such as IP address,
              browser type and timestamps) to deliver the site, prevent abuse
              and protect the service.
            </li>
          </ul>
        </section>

        <section className="legal-section">
          <h2>2. How we use information</h2>
          <ul>
            <li>To create and operate your customer account and show your purchase history.</li>
            <li>To process, deliver and support your orders, including contacting you on Discord.</li>
            <li>To calculate loyalty tiers and apply discounts on future orders.</li>
            <li>To display approved reviews on our public reviews page.</li>
            <li>
              To display the public GP ranking, using your chosen username or
              masked anonymous username.
            </li>
            <li>To prevent fraud, abuse and unauthorized access, and to comply with applicable law.</li>
          </ul>
        </section>

        <section className="legal-section">
          <h2>3. Service providers</h2>
          <p>
            We use trusted service providers to run the store: Neon (database
            and authentication infrastructure), Vercel (hosting and private
            file storage), Google and Discord (optional sign-in providers), and
            Discord (order notifications). These providers process information
            on our behalf or as independent services under their own terms.
            We do not sell your personal information.
          </p>
        </section>

        <section className="legal-section">
          <h2>4. Cookies and sessions</h2>
          <p>
            We use essential cookies to keep you signed in, protect your
            session and remember your cart and preferences. We do not use
            advertising cookies or sell data to advertisers.
          </p>
        </section>

        <section className="legal-section">
          <h2>5. Retention and security</h2>
          <p>
            We keep account and order records for as long as needed to provide
            the service, resolve disputes and meet legal obligations. Data is
            stored in access-controlled systems and transmitted over encrypted
            connections. No method of storage or transmission is completely
            secure, so we cannot guarantee absolute security.
          </p>
        </section>

        <section className="legal-section">
          <h2>6. Your choices</h2>
          <p>
            You can change your ranking username or switch between anonymous
            and public mode anytime from your account page. You can also ask us
            to access, correct or delete your account information, or to remove
            your review, by contacting us on Discord at{" "}
            <strong>@{STORE.discord.username}</strong>. Some records may need to
            be retained for legitimate business or legal reasons.
          </p>
        </section>

        <section className="legal-section">
          <h2>7. Changes to this policy</h2>
          <p>
            We may update this policy from time to time. We will post the
            revised version on this page with a new &ldquo;last updated&rdquo;
            date.
          </p>
        </section>
      </div>
    </div>
  );
}

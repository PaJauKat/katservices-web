# Customer Accounts, Loyalty Tiers & Reviews

KatServices uses **Neon Lakebase Postgres** for customers, orders, reviews and
loyalty tiers, **Neon Managed Better Auth** for Google/Discord sign-in, and
**Vercel Blob** for the private service photos uploaded from the admin panel.

## Data model

Migrations live in `drizzle/` and are applied with Drizzle Kit.

| Table | Purpose |
| --- | --- |
| `public.users` | App profile linked 1:1 to `neon_auth.user.id` via `auth_user_id`; stores verified Discord username/ID plus public ranking `username` and `ranking_anonymous` preference. |
| `public.orders` | Order, customer account link, payment method/status, GP subtotal, loyalty discount snapshot (`discount_bps`, `discount_gp`, `tier_key`), total, completion and private review token fields. |
| `public.order_items` | Immutable item snapshots per order. |
| `public.order_images` | Photo metadata; binaries remain in Vercel Blob. |
| `public.reviews` | One review per order (`rating`, `feedback`, `display_name`, `anonymous`, moderation status). |
| `public.loyalty_tiers` | Editable lifetime-spend tiers with basis-point discounts. |

Auth tables (`neon_auth.*`) are managed by Neon Auth. Do not create or migrate
them manually and do not call `betterAuth()` in app code.

### Loyalty rules

- Lifetime spend = `sum(total_gp)` of **completed** orders linked to the user.
- The highest active tier whose `min_lifetime_gp <= lifetime spend` applies.
- Discounts use integer basis points (`300 = 3%`) and are calculated
  server-side in `POST /api/order`; guests always pay the subtotal.
- Tier key, discount and total are snapshotted on the order, so later tier
  changes only affect new orders.
- Default tiers seeded by the migration: Iron 0 GP / 0%, Mithril 250M /
  5%, Adamant 1B / 10%, Runite 3B / 15%, Dragon 10B / 20%. Admins can edit name,
  threshold, discount, description and active state from `/admin`.

### Public GP ranking

`/ranking` is a public leaderboard of the **top 10** players by OSRS GP
spent on **completed** orders:

- Only accounts with `sum(total_gp) > 0` on completed orders appear. Guest
  orders are not linked to an account and are excluded.
- `users.username` is an optional public username chosen from `/account`
  (3–20 characters, unique case-insensitively).
- `users.ranking_anonymous` defaults to `true`. When enabled, the ranking masks
  the username (or account name if no username is set): it keeps only the first
  letter and replaces the rest with asterisks, for example `KatPlayer` becomes
  `K********`. Email, Discord and RuneScape names are not displayed.
- `/account` lets the player edit their username from the pencil next to the
  profile name. A `Censor username for public` toggle button next to it switches
  between the masked anonymous username (`K********`) and the public username,
  with a hover tooltip previewing how it will appear.
- `PATCH /api/account/profile` updates `username` and `rankingAnonymous` for
  the signed-in account.
- `users.ranking_hidden` (migration `0007_add_ranking_hidden`) removes an account
  completely from the public ranking and from its rank count; hidden accounts
  still keep their orders and loyalty tier.
- Migration `0006_add_ranking_profiles` adds the username/anonymous columns and
  a case-insensitive unique index on `username`.

### Account linking

Signed-in requests upsert the profile in `public.users`. If Neon Auth has a
linked Discord account, `lib/users.ts` asks the auth server (`auth.getAccessToken`)
to decrypt the provider token server-side, reads the Discord profile and stores
the verified username. Any unlinked orders whose `discord` matches that username
are claimed by the user. The token is never logged or sent to the browser. When
the account page is opened through a plain navigation (no Origin/Referer header),
the sync runs from a small client helper calling `/api/account/me`.

The `/account` profile card shows whether Discord and Google are linked to the
Neon Auth user and offers `Link Discord` / `Link Google` buttons for the missing
provider. The buttons call Better Auth's `linkSocial` endpoint through the
`/api/auth` proxy, so the provider is attached to the currently signed-in
`neon_auth.user` instead of creating a second account. After linking, either
provider signs into the same `public.users` row, orders and loyalty tier. The
provider must have a verified email matching the current account; if it is
already attached to another auth user, the link is rejected and the page shows
a clear error.

## Local setup

1. Install dependencies (`.npmrc` sets `legacy-peer-deps=true` so Next 15 works
   with `@neon/auth`).

   ```bash
   npm install
   ```

2. Link the Neon project and pull environment variables (do not commit
   `.env.local`):

   ```bash
   neon init
   neon env pull
   ```

   Ensure `.env.local` contains `DATABASE_URL`, `DATABASE_URL_UNPOOLED`,
   `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL` and a 32+ character
   `NEON_AUTH_COOKIE_SECRET`.

3. Apply migrations and seed tiers:

   ```bash
   npm run db:migrate
   ```

4. Start the app:

   ```bash
   npm run dev
   ```

### Importing legacy Blob orders/reviews

Existing `orders/*.json` and `review-tokens/*.json` objects in Vercel Blob can
be imported idempotently (existing Postgres orders are skipped; photos stay in
Blob):

```bash
# Preview first
npm run db:migrate-blobs -- --dry-run

# Apply
npm run db:migrate-blobs
```

For production Blob data, run once with `BLOB_READ_WRITE_TOKEN`,
`DATABASE_URL_UNPOOLED` and `DATABASE_URL` pointed at production (for example
after `vercel env pull .env.production.local` in a secure shell). Do not print
or commit those values.

## OAuth providers (Neon Auth)

Redirect URI for every provider is:

```text
{NEON_AUTH_BASE_URL}/callback/{providerId}
```

Use the real function URL from `NEON_AUTH_BASE_URL` without printing secrets.

### Discord (required for Discord login and verified username linking)

1. Create an application at <https://discord.com/developers/applications>.
2. Under **OAuth2**, add the redirect URL above.
3. Register the provider with Neon CLI:

   ```bash
   neon neon-auth oauth-provider add \
     --provider-id discord \
     --oauth-client-id <DISCORD_CLIENT_ID> \
     --oauth-client-secret <DISCORD_CLIENT_SECRET>
   ```

   The client secret can be passed via a file/flag supported by the CLI or
   entered at the prompt; never commit it.

### Google (configured)

Google sign-in is registered in Neon Auth with a dedicated Google Cloud
project (`KatServices`), OAuth client `KatServices Web`, and published OAuth
consent screen. Its redirect URI is `{NEON_AUTH_BASE_URL}/callback/google`.
The public legal pages required by the consent screen are served at
`/privacy` and `/terms`.

### Trusted domains

Add the production and preview origins to Neon Auth trusted domains, e.g.
`https://services.pajau.cl` and `https://katservices-web.vercel.app`.
Localhost is allowed for development.

## API and routes

| Route | Auth | Purpose |
| --- | --- | --- |
| `/auth/sign-in` | Public | Branded Google/Discord sign-in page. |
| `/account` | Signed-in (middleware) | Profile, ranking username/privacy, tier progress, loyalty ladder, purchase history, review links. |
| `/ranking` | Public | GP leaderboard of completed spend with masked anonymous usernames and public usernames. |
| `/api/account/me` | Optional/401 | Account summary used by checkout for tier preview and prefill. |
| `/api/account/profile` | Signed-in | Update public ranking username and anonymous mode (`PATCH`). |
| `/api/auth/*` | Public | Neon Auth handler. |
| `/api/order` | Optional | Guest or signed-in checkout; creates a pending-payment order with server-side discount snapshot and best-effort Discord embed. |
| `/api/orders/[id]/payment` | Public (guest order) / owner | Choose a payment method and generate instructions/link for a pending-payment order. |
| `/api/orders/[id]/cancel` | Public (guest order) / owner | Cancel a pending-payment order permanently (deletes the order, its items, photos and review; blocked once paid or completed). |
| `/api/payments` | Public | Enabled payment methods (configured via env; see `docs/payments.md`). |
| `/api/admin/orders/[id]/payment` | Admin | Mark an order as paid/unpaid. |
| `/api/admin/orders/[id]/complete` | Admin | Complete a paid order and generate its review link. |
| `/api/admin/orders/[id]` | Admin | Delete an order permanently (cascades items, photos and review; removes Blob photos). |
| `/api/review/[token]` | Private token | Submit review for completed order (published immediately; admin can hide/edit/delete). |
| `/api/admin/orders/[id]/review` | Admin | Approve/hide/pending, edit rating/feedback/name/anonymity, delete review. |
| `/api/admin/tiers/[key]` | Admin | Edit loyalty tier threshold, discount, name, description and active state. |

Existing admin authentication (`ADMIN_PASSWORD` / `ADMIN_SESSION_SECRET`) is
unchanged.

## Vercel deployment

Add these variables to Production, Preview and Development (the Neon CLI/Vercel
integration or `vercel env add <NAME> <env>`):

- `DATABASE_URL` — pooled runtime connection
- `DATABASE_URL_UNPOOLED` — migrations/import only
- `NEON_AUTH_BASE_URL`
- `NEON_AUTH_JWKS_URL`
- `NEON_AUTH_COOKIE_SECRET` — 32+ characters
- `BLOB_READ_WRITE_TOKEN` — existing private Blob store for photos

Then run `npm run db:migrate` against the production database once before
releasing. Preview deployment origins must also be added to Neon Auth trusted
domains if OAuth sign-in is expected to work from preview URLs.

## Verification checklist

```bash
npm run typecheck
npm run lint
npm run build
```

Then with `npm run dev`:

- `/auth/sign-in` renders both providers; Google/Discord redirects succeed.
- `/account` redirects to sign-in when signed out and loads when signed in.
- Checkout while signed in previews tier discount; `POST /api/order` applies it
  and links the order to the account.
- Placing an order redirects to `/order/[id]` in pending-payment state, where
  the customer can pay with any available method or cancel. Cancelling deletes
  the order completely from the database (cascading items, photos and review)
  and removes any stored photos.
- Paid/completed orders cannot be cancelled; `/admin` requires marking an order
  paid before completing it.
- Completing an order in `/admin` increases lifetime spend after refresh.
- Admin can edit/hide/delete a review and edit tier values.
- `/reviews` only shows approved reviews.
- `/ranking` shows only accounts with completed GP spend; `/account` previews the
  masked anonymous username or public username and saves changes via
  `PATCH /api/account/profile`.

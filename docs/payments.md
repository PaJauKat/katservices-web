# Checkout & Payment Methods

El checkout de KatServices tiene dos modalidades:

- **Invitado (sin cuenta)**: no requiere registro; solo pide un contacto opcional
  y muestra los métodos de pago disponibles para invitados.
- **Cuenta**: aplica automáticamente el descuento de fidelidad, vincula el pedido
  al historial en `/account` y desbloquea los métodos marcados como
  `requiresAccount`.

Los pedidos se guardan siempre en Postgres (`orders.payment_method` y
`orders.payment_status`). El aviso interno a Discord (`DISCORD_WEBHOOK_URL`) es
opcional y best-effort: si falla, el checkout igualmente responde OK. El cliente
nunca ve menciones a Discord en el flujo de compra.

## Métodos incluidos

| Método | ID | Disponible cuando... | Cuenta por defecto |
| --- | --- | --- | --- |
| OSRS GP | `osrsgp` | Siempre | No |
| Transferencia bancaria | `bank_transfer` | `PAYMENT_BANK_DETAILS` tiene texto | No |
| Crypto | `crypto` | `PAYMENT_CRYPTO_ADDRESS` o `PAYMENT_CRYPTO_LINK` | No |
| PayPal | `paypal` | `PAYMENT_PAYPAL_ME` o `PAYMENT_PAYPAL_LINK` | Sí (`PAYMENT_PAYPAL_GUEST=true` lo abre a invitados) |
| Mercado Pago | `mercadopago` | `PAYMENT_MERCADOPAGO_LINK` | Sí (`PAYMENT_MERCADOPAGO_GUEST=true`) |
| Binance Pay | `binance` | `PAYMENT_BINANCE_LINK` o `PAYMENT_BINANCE_PAY_ID` | Sí (`PAYMENT_BINANCE_GUEST=true`) |
| Flow | `flow` | `PAYMENT_FLOW_LINK` | Sí (`PAYMENT_FLOW_GUEST=true`) |

Los métodos que no están configurados simplemente no aparecen en el checkout.
Los métodos de pasarela aparecen bloqueados para invitados con un acceso directo
a iniciar sesión / crear cuenta.

## Variables de entorno

```bash
# OSRS GP
PAYMENT_OSRS_RSN=            # opcional: RSN que se muestra para el trade

# Transferencia bancaria (texto multilínea; cada línea se muestra al cliente)
PAYMENT_BANK_DETAILS="Banco: ...\nCuenta: ...\nTitular: ..."

# Crypto
PAYMENT_CRYPTO_NETWORK=USDT TRC20
PAYMENT_CRYPTO_ADDRESS=T...
PAYMENT_CRYPTO_LINK=          # opcional: link de procesador crypto

# PayPal
PAYMENT_PAYPAL_ME=usuario     # arma https://paypal.me/usuario/<monto>USD
PAYMENT_PAYPAL_LINK=          # alternativa: link propio con placeholders
PAYMENT_PAYPAL_GUEST=false

# Mercado Pago / Binance Pay / Flow
PAYMENT_MERCADOPAGO_LINK=
PAYMENT_MERCADOPAGO_GUEST=false
PAYMENT_BINANCE_LINK=
PAYMENT_BINANCE_PAY_ID=
PAYMENT_BINANCE_GUEST=false
PAYMENT_FLOW_LINK=
PAYMENT_FLOW_GUEST=false
```

## Placeholders

Se reemplazan en `PAYMENT_BANK_DETAILS`, `PAYMENT_CRYPTO_*`, y en los links de
pago (`PAYMENT_PAYPAL_LINK`, `PAYMENT_MERCADOPAGO_LINK`,
`PAYMENT_BINANCE_LINK`, `PAYMENT_FLOW_LINK`, `PAYMENT_CRYPTO_LINK`):

| Placeholder | Ejemplo | Significado |
| --- | --- | --- |
| `{orderId}` | `KAT-AB12CD` | ID del pedido |
| `{totalGP}` / `{gpFormatted}` | `125000000` / `125,000,000 GP` | Total en GP |
| `{currency}` | `USD` | Moneda elegida en el carrito |
| `{amount}` | `22.50` | Monto numérico en la moneda elegida |
| `{amountFormatted}` | `$22.50` | Monto formateado en la moneda elegida |
| `{fiatAmount}` / `{fiatFormatted}` | `22.50` / `$22.50` | Monto fiat (USD si el carrito está en GP) |
| `{amountUSD}`, `{amountEUR}`, `{amountCLP}` | `22.50` | Montos convertidos |
| `{usdFormatted}`, `{eurFormatted}`, `{clpFormatted}` | `$22.50` | Montos formateados |

Los montos fiat usan las tasas en vivo de `kat-data` (con fallback a las tasas
de `lib/exchange.ts`).

## Pasarelas con API (siguiente paso)

El flujo actual usa links de pago/instrucciones configurables, lo que permite
cobrar con PayPal.me, links de Mercado Pago, Flow, Binance Pay o wallets crypto
sin credenciales de API. Si más adelante quieres cobro automático:

1. Implementa la creación de la orden en el proveedor dentro de
   `buildPaymentInstructions()` en `lib/payments.ts` y devuelve su URL de pago
   en `payUrl` (el checkout ya redirige ahí).
2. Agrega un webhook/return route que verifique la firma del proveedor y llame a
   `setOrderPaymentStatus(orderId, "paid")` en `lib/reviews.ts`.
3. Guarda credenciales solo en variables de entorno del servidor.

## Admin

En `/admin` cada pedido muestra el método de pago y su estado
(`Pagado` / `Pago pendiente`), con un botón para alternar el estado mediante
`PATCH /api/admin/orders/[id]/payment`.

## Migración

La migración de Drizzle agrega `payment_method` (default `osrsgp`) y
`payment_status` (default `unpaid`) a `orders`. Aplícala con:

```bash
npm run db:migrate
```

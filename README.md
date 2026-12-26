# QuickBook

QuickBook is a local learning project for technical consultation bookings. It is
a modular monolith with a Next.js frontend, an Express API, PostgreSQL, and
Prisma ORM 7.

QuickBook is an educational demo. Payments default to a local mock gateway.
Optional Stripe and PayPal adapters are restricted to their sandbox/test
environments and must never be configured with live credentials.

## Run locally

1. Configure the root `.env` with the local PostgreSQL connection. Use
   `.env.example` as a reference and keep credentials out of version control.
2. Apply pending database migrations:

   ```sh
   npx prisma migrate deploy
   ```

3. Add the repeatable demo services and availability:

   ```sh
   npm run db:seed
   ```

4. Start the frontend and API:

   ```sh
   npm run dev
   ```

The web app is available at `http://localhost:3001`; the API listens on
`http://localhost:4000`.

## Frontend booking flow

- `/` lists the available services. Selecting one opens an in-page booking
  dialog where the customer chooses an appointment, enters contact details,
  reviews the saved booking, and completes the mock payment flow without
  navigating to booking or payment pages.
- `/booking/new?serviceId=...` and `/booking/confirm?...` redirect older links
  into that dialog flow.
- `/booking/:bookingCode` is the single confirmation and booking-status page;
  it also links to the separate payment step.
- `/payment?bookingCode=...` and `/payment-result?paymentId=...` remain
  available for direct links. After Stripe or PayPal Sandbox checkout, the
  customer returns to `/` and the modal resumes with the server-confirmed
  payment state.
- `/admin` provides the protected service and appointment administration panel.

The booking details page shows the latest payment state without mixing payment
initiation into booking creation.

## Admin panel

Set `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `ADMIN_SESSION_SECRET` in the root
`.env` using a unique password of at least 12 characters and a random session
secret of at least 32 characters. Values beginning with `replace_with_` in
`.env.example` are placeholders. The panel uses an expiring HttpOnly,
SameSite=Strict cookie and accepts state-changing requests only from the
configured `WEB_URL`. Do not reuse payment keys or commit these values.

All three admin variables are required. Restart the API process after changing
the root `.env`; the running process reads the file at startup.

The admin can create and edit services, archive or restore them, and add,
edit, block, or delete their appointments. Service archiving preserves booking
history. Appointments with any booking history cannot be edited or deleted.
New appointment times are entered and displayed in `Asia/Dubai`; their end
times are calculated from the service duration.

Admin API routes are under `/api/v1/admin`. They require a signed admin session
except the login and logout endpoints:

- `POST /auth/login`, `GET /auth/session`, and `POST /auth/logout`.
- `GET` and `POST /services`; `PATCH` and `DELETE /services/:serviceId`.
  `DELETE` archives the service instead of removing its booking history.
- `GET` and `POST /services/:serviceId/slots`; `PATCH` and `DELETE` a slot by
  appending `/:slotId`. Slot changes are stored in PostgreSQL through Prisma.

After a successful save, the frontend reloads the relevant service or
appointment list from the API, so displayed data reflects persisted state.
Service slugs must be unique and use lowercase English letters, numbers, and
hyphens.

## Booking API

- `GET /api/v1/services` — list active consultation services.
- `GET /api/v1/services/:serviceId/slots` — list future available slots.
- `POST /api/v1/bookings` — create a temporary booking; it expires after
  15 minutes if payment is not completed.
- `GET /api/v1/bookings/:bookingCode` — retrieve the booking status.
- `POST /api/v1/bookings/:bookingCode/cancel` — cancel a pending booking using
  the customer email supplied at booking time.

Booking creation uses a serializable database transaction and a partial unique
index so concurrent requests cannot reserve the same slot. Expired and
cancelled bookings release their slots.

## Payment API and sandbox setup

- `GET /api/v1/payments/providers` — list the mock and configured sandbox
  providers.
- `POST /api/v1/payments` — start a payment. Send an `Idempotency-Key` header
  and a JSON body such as `{"bookingCode":"...","provider":"MOCK","outcome":"SUCCESS"}`.
- `GET /api/v1/payments/:paymentId` — retrieve the payment state and event
  history.
- `GET /api/v1/payments/by-booking/:bookingCode` — retrieve the latest payment
  attempt for the booking, or `null` before the first attempt.
- `POST /api/v1/payments/:paymentId/capture` — capture an approved PayPal order
  server-side after the user returns from PayPal.
- `POST /api/v1/payments/webhooks/stripe` and
  `POST /api/v1/payments/webhooks/paypal` — receive and verify provider events.
- `POST /api/v1/payments/mock/events` — simulate a provider event for a delayed
  mock payment. This route is disabled in production.

Set `PAYMENT_MODE=test` in the root `.env` to keep integrations in test mode.
Stripe additionally requires `STRIPE_SECRET_KEY=sk_test_...` and
`STRIPE_WEBHOOK_SECRET=whsec_...`. For local webhook forwarding, run
`stripe listen --forward-to http://localhost:4000/api/v1/payments/webhooks/stripe`
and copy its signing secret into the root `.env` as `STRIPE_WEBHOOK_SECRET`.
The API loads that root environment file independently of its working
directory. The Stripe provider remains disabled until both test credentials
and the webhook signing secret are present.

PayPal requires a Sandbox app's `PAYPAL_CLIENT_ID` and
`PAYPAL_CLIENT_SECRET`, plus its configured `PAYPAL_WEBHOOK_ID`. The adapter
uses the PayPal Sandbox API only. PayPal must be able to reach the webhook URL;
for local delivery, use a trusted HTTPS tunnel and configure that URL in the
PayPal Developer Dashboard.

The UI lets you select any configured provider. Stripe Checkout is hosted by
Stripe; returning from it resumes the booking modal, while the verified webhook
updates the payment. PayPal captures through the API after approval and also
supports verified webhooks. Neither flow stores card details. Use Stripe's
documented test card `4242 4242 4242 4242`, any future expiry date, and any
three-digit CVC. Use PayPal Sandbox buyer and seller accounts for PayPal tests.

Stripe's documented minimum for AED is 2.00 AED when settling in AED. QuickBook
checks this before creating a payment attempt. If a service is priced below the
Stripe minimum, update its price in `/admin` and create a new booking; booking
amounts are snapshots and do not change when the service price is edited.

With `MOCK`, outcomes are `SUCCESS`, `FAILURE`, `REFUSED`, `DELAYED`, and
`TIMEOUT`. A delayed mock payment remains `PROCESSING` until its simulated
provider event is received. Reusing an idempotency key with the same request
returns the same attempt; reusing it for another request is rejected.

## Checks

```sh
npm run build
npm run lint --workspace=@quickbook/web
npm test --workspace=@quickbook/api
```

The API test command skips PostgreSQL integration tests by default. To run them
against the configured local database from PowerShell:

```powershell
$env:RUN_DB_INTEGRATION_TESTS = "1"
npm test --workspace=@quickbook/api
Remove-Item Env:RUN_DB_INTEGRATION_TESTS
```

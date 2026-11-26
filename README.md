# QuickBook

QuickBook is a local learning project for technical consultation bookings. It is
a modular monolith with a Next.js frontend, an Express API, PostgreSQL, and
Prisma ORM 7.

QuickBook is an educational demo. Its payment flow uses only a local mock
gateway; it never charges money or contacts a real payment provider.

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

The web app is available at `http://localhost:3000`; the API listens on
`http://localhost:4000`.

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

## Mock Payment API

- `POST /api/v1/payments` — start a mock payment. Send an `Idempotency-Key`
  header and a JSON body such as
  `{"bookingCode":"...","outcome":"SUCCESS"}`.
- `GET /api/v1/payments/:paymentId` — retrieve the payment state and event
  history.
- `POST /api/v1/payments/mock/events` — simulate a provider event for a delayed
  payment. This test-only route is disabled in production.

For example, complete a delayed payment by sending
`{"eventId":"event-12345","providerReference":"mock_<paymentId>","status":"SUCCEEDED"}`
to the mock event route.

Supported outcomes are `SUCCESS`, `FAILURE`, `REFUSED`, `DELAYED`, and
`TIMEOUT`. A delayed payment remains `PROCESSING` until its simulated provider
event is received. Reusing an idempotency key with the same request returns the
same attempt; reusing it for another request is rejected. Failed, refused, and
timed-out attempts do not change the booking state, so a new key can start a
retry. A successful result confirms the booking. No card details are requested
or stored.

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

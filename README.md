# QuickBook

QuickBook is a local learning project for technical consultation bookings. It is
a modular monolith with a Next.js frontend, an Express API, PostgreSQL, and
Prisma ORM 7.

The booking flow is functional, but payments are not: creating a booking does
not charge money or contact any payment provider.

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
  15 minutes if not advanced by a later phase.
- `GET /api/v1/bookings/:bookingCode` — retrieve the booking status.
- `POST /api/v1/bookings/:bookingCode/cancel` — cancel a pending booking using
  the customer email supplied at booking time.

Booking creation uses a serializable database transaction and a partial unique
index so concurrent requests cannot reserve the same slot. Expired and
cancelled bookings release their slots.

## Checks

```sh
npm run build
npm run lint --workspace=@quickbook/web
npm test --workspace=@quickbook/api
```

The API test command skips the PostgreSQL concurrency test by default. To run it
against the configured local database from PowerShell:

```powershell
$env:RUN_DB_INTEGRATION_TESTS = "1"
npm test --workspace=@quickbook/api
Remove-Item Env:RUN_DB_INTEGRATION_TESTS
```

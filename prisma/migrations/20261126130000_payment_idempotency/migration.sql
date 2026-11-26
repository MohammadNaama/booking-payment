-- Store the normalized request identity so one idempotency key cannot be
-- reused for a different booking or mock outcome.
ALTER TABLE "Payment" ADD COLUMN "requestFingerprint" TEXT;

-- A booking may have only one payment attempt awaiting a provider result.
CREATE UNIQUE INDEX "Payment_one_in_flight_per_booking_key"
ON "Payment" ("bookingId")
WHERE "status" IN ('INITIATED', 'PROCESSING');

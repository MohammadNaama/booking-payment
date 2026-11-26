import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../../shared/app-error";
import {
  parseIdempotencyKey,
  parseMockProviderEventDto,
  parseStartPaymentDto,
} from "./payment.dto";

test("parses a mock payment request and its idempotency key", () => {
  assert.deepEqual(
    parseStartPaymentDto({
      bookingCode: "  booking_123  ",
      outcome: "DELAYED",
    }),
    { bookingCode: "booking_123", provider: "MOCK", outcome: "DELAYED" },
  );
  assert.deepEqual(
    parseStartPaymentDto({ bookingCode: "booking_456", provider: "STRIPE" }),
    { bookingCode: "booking_456", provider: "STRIPE" },
  );
  assert.deepEqual(
    parseStartPaymentDto({ bookingCode: "booking_789" }),
    {
      bookingCode: "booking_789",
      provider: "MOCK",
      outcome: "SUCCESS",
    },
  );
  assert.equal(parseIdempotencyKey("request-123"), "request-123");
});

test("rejects malformed payment scenarios and idempotency keys", () => {
  assert.throws(
    () => parseStartPaymentDto({ bookingCode: "booking_123", outcome: "CARD" }),
    ValidationError,
  );
  assert.throws(() => parseIdempotencyKey("short"), ValidationError);
  assert.throws(() => parseIdempotencyKey("invalid key"), ValidationError);
});

test("accepts only terminal mock provider events", () => {
  assert.deepEqual(
    parseMockProviderEventDto({
      eventId: "event_123",
      providerReference: "mock_payment_123",
      status: "SUCCEEDED",
    }),
    {
      eventId: "event_123",
      providerReference: "mock_payment_123",
      status: "SUCCEEDED",
    },
  );
  assert.throws(
    () =>
      parseMockProviderEventDto({
        eventId: "event_123",
        providerReference: "mock_payment_123",
        status: "PROCESSING",
      }),
    ValidationError,
  );
});

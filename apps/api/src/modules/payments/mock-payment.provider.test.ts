import assert from "node:assert/strict";
import test from "node:test";
import { PaymentStatus } from "../../generated/prisma/client";
import { MockPaymentGateway } from "./mock-payment.provider";

test("maps each mock scenario to an independent payment status", async () => {
  const scenarios = [
    ["SUCCESS", PaymentStatus.SUCCEEDED],
    ["FAILURE", PaymentStatus.FAILED],
    ["REFUSED", PaymentStatus.REFUSED],
    ["DELAYED", PaymentStatus.PROCESSING],
    ["TIMEOUT", PaymentStatus.TIMED_OUT],
  ] as const;

  for (const [outcome, status] of scenarios) {
    const result = await new MockPaymentGateway(outcome).initiatePayment({
      paymentId: "payment_123",
      idempotencyKey: "request-123",
      bookingCode: "booking_123",
      customerName: "Test User",
      customerEmail: "test@example.com",
      amount: "12.00",
      currency: "AED",
    });

    assert.equal(result.status, status);
    assert.equal(result.providerReference, "mock_payment_123");
  }
});

test("parses a delayed provider event for server-side processing", async () => {
  const event = await new MockPaymentGateway().verifyAndParseEvent({
    eventId: "event_123",
    providerReference: "mock_payment_123",
    status: "SUCCEEDED",
  }, { headers: {} });

  assert.equal(event.status, PaymentStatus.SUCCEEDED);
  assert.equal(event.eventId, "event_123");
});

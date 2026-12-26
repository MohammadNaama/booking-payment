import assert from "node:assert/strict";
import test from "node:test";
import Stripe from "stripe";
import { PaymentStatus } from "../../generated/prisma/client";
import {
  PaymentConflictError,
  PaymentWebhookVerificationError,
} from "../../shared/app-error";
import { StripePaymentGateway } from "./stripe-payment.provider";

const webhookSecret = "whsec_unit_test_secret";

function createGateway() {
  process.env.PAYMENT_MODE = "test";
  return new StripePaymentGateway({
    secretKey: "sk_test_unit_test_key",
    webhookSecret,
    webUrl: "http://localhost:3001",
  });
}

test("rejects AED Stripe payments below the official minimum before Checkout", () => {
  const provider = createGateway();

  assert.throws(
    () => provider.validatePaymentAmount("0.02", "AED"),
    (error: unknown) =>
      error instanceof PaymentConflictError &&
      error.message.includes("at least AED 2.00"),
  );
  assert.doesNotThrow(() => provider.validatePaymentAmount("2.00", "AED"));
});

test("accepts a correctly signed Stripe Checkout success event", async () => {
  const stripe = new Stripe("sk_test_unit_test_key");
  const provider = createGateway();
  const payload = JSON.stringify({
    id: "evt_checkout_success",
    object: "event",
    api_version: "2026-03-25.clover",
    created: 1_800_000_000,
    data: {
      object: {
        id: "cs_test_checkout",
        object: "checkout.session",
        payment_status: "paid",
      },
    },
    livemode: false,
    pending_webhooks: 1,
    request: null,
    type: "checkout.session.completed",
  });
  const signature = await stripe.webhooks.generateTestHeaderStringAsync({
    payload,
    secret: webhookSecret,
  });

  const event = await provider.verifyAndParseEvent(JSON.parse(payload), {
    rawBody: Buffer.from(payload),
    headers: { "stripe-signature": signature },
  });

  assert.equal(event?.providerReference, "cs_test_checkout");
  assert.equal(event?.status, PaymentStatus.SUCCEEDED);
});

test("rejects an unsigned Stripe webhook", async () => {
  const provider = createGateway();

  await assert.rejects(
    provider.verifyAndParseEvent("{}", {
      rawBody: Buffer.from("{}"),
      headers: { "stripe-signature": "invalid" },
    }),
    PaymentWebhookVerificationError,
  );
});

test("rejects a correctly signed Stripe live-mode event", async () => {
  const stripe = new Stripe("sk_test_unit_test_key");
  const provider = createGateway();
  const payload = JSON.stringify({
    id: "evt_live_checkout",
    object: "event",
    api_version: "2026-03-25.clover",
    created: 1_800_000_000,
    data: {
      object: {
        id: "cs_live_checkout",
        object: "checkout.session",
        payment_status: "paid",
      },
    },
    livemode: true,
    pending_webhooks: 1,
    request: null,
    type: "checkout.session.completed",
  });
  const signature = await stripe.webhooks.generateTestHeaderStringAsync({
    payload,
    secret: webhookSecret,
  });

  await assert.rejects(
    provider.verifyAndParseEvent(JSON.parse(payload), {
      rawBody: Buffer.from(payload),
      headers: { "stripe-signature": signature },
    }),
    PaymentWebhookVerificationError,
  );
});

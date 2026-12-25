import assert from "node:assert/strict";
import test from "node:test";
import { PaymentStatus } from "../../generated/prisma/client";
import { PaymentWebhookVerificationError } from "../../shared/app-error";
import {
  PayPalPaymentGateway,
  type PayPalPaymentConfig,
} from "./paypal-payment.provider";

const config: PayPalPaymentConfig = {
  clientId: "sandbox-client",
  clientSecret: "sandbox-secret",
  webhookId: "sandbox-webhook",
  webUrl: "http://localhost:3001",
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetcher(
  handler: (url: string, init?: RequestInit) => Response,
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init)) as typeof fetch;
}

test("creates a PayPal Sandbox order and captures it server-side", async () => {
  process.env.PAYMENT_MODE = "test";
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const provider = new PayPalPaymentGateway(
    config,
    mockFetcher((url, init) => {
      calls.push({ url, init });
      if (url.endsWith("/v1/oauth2/token")) {
        return jsonResponse({ access_token: "sandbox-access" });
      }
      if (url.endsWith("/v2/checkout/orders")) {
        return jsonResponse({
          id: "ORDER-123",
          links: [{ rel: "approve", href: "https://sandbox.paypal.test/approve" }],
        });
      }
      if (url.endsWith("/v2/checkout/orders/ORDER-123/capture")) {
        return jsonResponse({
          id: "ORDER-123",
          status: "COMPLETED",
          purchase_units: [
            {
              payments: {
                captures: [{ id: "CAPTURE-123", status: "COMPLETED" }],
              },
            },
          ],
        });
      }
      throw new Error(`Unexpected PayPal URL: ${url}`);
    }),
  );

  const request = {
    paymentId: "payment_123",
    idempotencyKey: "request-123",
    bookingCode: "booking_123",
    customerName: "Test User",
    customerEmail: "test@example.com",
    amount: "12.50",
    currency: "AED",
  };
  const order = await provider.initiatePayment(request);
  const createOrderRequest = calls.find(({ url }) =>
    url.endsWith("/v2/checkout/orders"),
  );
  const checkoutPayload = JSON.parse(
    String(createOrderRequest?.init?.body),
  ) as {
    application_context: { return_url: string; cancel_url: string };
  };
  const captured = await provider.capturePayment!({
    paymentId: request.paymentId,
    providerReference: order.providerReference,
    idempotencyKey: request.paymentId,
  });

  assert.equal(order.status, PaymentStatus.PROCESSING);
  assert.equal(order.checkoutUrl, "https://sandbox.paypal.test/approve");
  assert.equal(captured.status, PaymentStatus.SUCCEEDED);
  assert.equal(captured.eventId, "paypal_capture_CAPTURE-123");
  assert.match(
    checkoutPayload.application_context.return_url,
    /^http:\/\/localhost:3001\/\?paymentId=payment_123&provider=PAYPAL$/,
  );
  assert.match(
    checkoutPayload.application_context.cancel_url,
    /^http:\/\/localhost:3001\/\?paymentId=payment_123&provider=PAYPAL&cancelled=1$/,
  );
  assert.ok(calls.every(({ url }) => url.startsWith("https://api-m.sandbox.paypal.com/")));
});

test("verifies PayPal webhook signatures before normalizing events", async () => {
  process.env.PAYMENT_MODE = "test";
  let verificationRequest: JsonRecord | undefined;
  const provider = new PayPalPaymentGateway(
    config,
    mockFetcher((url, init) => {
      if (url.endsWith("/v1/oauth2/token")) {
        return jsonResponse({ access_token: "sandbox-access" });
      }
      if (url.endsWith("/v1/notifications/verify-webhook-signature")) {
        verificationRequest = JSON.parse(String(init?.body)) as JsonRecord;
        return jsonResponse({ verification_status: "SUCCESS" });
      }
      throw new Error(`Unexpected PayPal URL: ${url}`);
    }),
  );
  const payload = {
    id: "WH-123",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: {
      id: "CAPTURE-123",
      supplementary_data: { related_ids: { order_id: "ORDER-123" } },
    },
  };
  const event = await provider.verifyAndParseEvent(payload, {
    headers: {
      "paypal-auth-algo": "SHA256withRSA",
      "paypal-cert-url": "https://api-m.sandbox.paypal.com/cert",
      "paypal-transmission-id": "transmission-123",
      "paypal-transmission-sig": "signature",
      "paypal-transmission-time": "2026-11-26T14:00:00Z",
    },
  });

  assert.equal(event?.providerReference, "ORDER-123");
  assert.equal(event?.status, PaymentStatus.SUCCEEDED);
  assert.equal(verificationRequest?.webhook_id, config.webhookId);
  assert.deepEqual(verificationRequest?.webhook_event, payload);
});

test("rejects a PayPal webhook that PayPal does not verify", async () => {
  process.env.PAYMENT_MODE = "test";
  const provider = new PayPalPaymentGateway(
    config,
    mockFetcher((url) =>
      url.endsWith("/v1/oauth2/token")
        ? jsonResponse({ access_token: "sandbox-access" })
        : jsonResponse({ verification_status: "FAILURE" }),
    ),
  );

  await assert.rejects(
    provider.verifyAndParseEvent(
      { id: "WH-123", event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "ORDER-123" } },
      {
        headers: {
          "paypal-auth-algo": "SHA256withRSA",
          "paypal-cert-url": "https://api-m.sandbox.paypal.com/cert",
          "paypal-transmission-id": "transmission-123",
          "paypal-transmission-sig": "signature",
          "paypal-transmission-time": "2026-11-26T14:00:00Z",
        },
      },
    ),
    PaymentWebhookVerificationError,
  );
});

type JsonRecord = Record<string, unknown>;

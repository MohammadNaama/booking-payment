import assert from "node:assert/strict";
import test from "node:test";
import { PaymentProvider } from "../../generated/prisma/client";
import { PaymentConfigurationError } from "../../shared/app-error";
import {
  createPaymentProvider,
  listEnabledPaymentProviders,
} from "./payment-provider.factory";

test("keeps live Stripe keys unavailable to the test-mode provider registry", () => {
  const previous = {
    mode: process.env.PAYMENT_MODE,
    stripeKey: process.env.STRIPE_SECRET_KEY,
    stripeWebhook: process.env.STRIPE_WEBHOOK_SECRET,
  };

  try {
    process.env.PAYMENT_MODE = "test";
    process.env.STRIPE_SECRET_KEY = "sk_live_never-use";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_unit_test";

    assert.deepEqual(listEnabledPaymentProviders().providers, [
      PaymentProvider.MOCK,
    ]);
    assert.throws(
      () => createPaymentProvider(PaymentProvider.STRIPE),
      PaymentConfigurationError,
    );
  } finally {
    if (previous.mode === undefined) delete process.env.PAYMENT_MODE;
    else process.env.PAYMENT_MODE = previous.mode;
    if (previous.stripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = previous.stripeKey;
    if (previous.stripeWebhook === undefined) {
      delete process.env.STRIPE_WEBHOOK_SECRET;
    } else {
      process.env.STRIPE_WEBHOOK_SECRET = previous.stripeWebhook;
    }
  }
});

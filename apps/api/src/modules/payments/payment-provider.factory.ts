import { PaymentProvider } from "../../generated/prisma/client";
import { PaymentConfigurationError } from "../../shared/app-error";
import type { MockPaymentOutcome } from "./payment.dto";
import { MockPaymentGateway } from "./mock-payment.provider";
import { PayPalPaymentGateway } from "./paypal-payment.provider";
import { StripePaymentGateway } from "./stripe-payment.provider";
import type { PaymentProvider as PaymentProviderContract } from "./payment.provider";

function requiredEnvironmentValue(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new PaymentConfigurationError(
      "The payment provider configuration is incomplete.",
    );
  }

  return value;
}

function isStripeSandboxConfigured(): boolean {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  return (
    process.env.PAYMENT_MODE?.trim() === "test" &&
    secretKey !== undefined &&
    secretKey.startsWith("sk_test_") &&
    secretKey.length > "sk_test_".length &&
    webhookSecret !== undefined &&
    webhookSecret.startsWith("whsec_") &&
    webhookSecret.length > "whsec_".length
  );
}

function isPayPalSandboxConfigured(): boolean {
  return (
    process.env.PAYMENT_MODE === "test" &&
    Boolean(
      process.env.PAYPAL_CLIENT_ID?.trim() &&
        process.env.PAYPAL_CLIENT_SECRET?.trim() &&
        process.env.PAYPAL_WEBHOOK_ID?.trim(),
    )
  );
}

export function listEnabledPaymentProviders() {
  const providers: PaymentProvider[] = [PaymentProvider.MOCK];
  if (isStripeSandboxConfigured()) {
    providers.push(PaymentProvider.STRIPE);
  }
  if (isPayPalSandboxConfigured()) {
    providers.push(PaymentProvider.PAYPAL);
  }

  const configuredDefault = process.env.PAYMENT_PROVIDER?.toUpperCase();
  const defaultProvider = providers.find(
    (provider) => provider === configuredDefault,
  );

  return { providers, defaultProvider: defaultProvider ?? PaymentProvider.MOCK };
}

export function createPaymentProvider(
  provider: PaymentProvider,
  mockOutcome: MockPaymentOutcome = "SUCCESS",
): PaymentProviderContract {
  switch (provider) {
    case PaymentProvider.MOCK:
      return new MockPaymentGateway(mockOutcome);
    case PaymentProvider.STRIPE:
      if (!isStripeSandboxConfigured()) {
        throw new PaymentConfigurationError(
          "Configure Stripe test keys and a webhook secret to enable Sandbox.",
        );
      }
      return new StripePaymentGateway({
        secretKey: requiredEnvironmentValue("STRIPE_SECRET_KEY"),
        webhookSecret: requiredEnvironmentValue("STRIPE_WEBHOOK_SECRET"),
        webUrl: process.env.WEB_URL ?? "http://localhost:3000",
      });
    case PaymentProvider.PAYPAL:
      if (!isPayPalSandboxConfigured()) {
        throw new PaymentConfigurationError(
          "Configure PayPal Sandbox credentials and a webhook ID to enable it.",
        );
      }
      return new PayPalPaymentGateway({
        clientId: requiredEnvironmentValue("PAYPAL_CLIENT_ID"),
        clientSecret: requiredEnvironmentValue("PAYPAL_CLIENT_SECRET"),
        webhookId: requiredEnvironmentValue("PAYPAL_WEBHOOK_ID"),
        webUrl: process.env.WEB_URL ?? "http://localhost:3000",
      });
  }
}

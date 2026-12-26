import Stripe from "stripe";
import {
  PaymentProvider as PaymentProviderName,
  PaymentStatus,
} from "../../generated/prisma/client";
import {
  PaymentConfigurationError,
  PaymentConflictError,
  PaymentProviderError,
  PaymentWebhookVerificationError,
} from "../../shared/app-error";
import type {
  PaymentProvider,
  ProviderPaymentEvent,
  ProviderPaymentRequest,
  ProviderPaymentResult,
  ProviderWebhookContext,
} from "./payment.provider";

export interface StripePaymentConfig {
  secretKey: string;
  webhookSecret: string;
  webUrl: string;
}

function toMinorUnits(amount: string): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) {
    throw new PaymentProviderError("Stripe Checkout does not support this currency.");
  }

  const [whole, fraction = ""] = amount.split(".");
  const minorUnits = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  const value = Number(minorUnits);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new PaymentProviderError("The payment amount is invalid.");
  }

  return value;
}

function webUrl(base: string, path: string, query: string): string {
  return `${base.replace(/\/$/, "")}${path}?${query}`;
}

export class StripePaymentGateway implements PaymentProvider {
  readonly name = PaymentProviderName.STRIPE;
  private readonly client: Stripe;

  constructor(private readonly config: StripePaymentConfig) {
    if (
      process.env.PAYMENT_MODE?.trim() !== "test" ||
      !config.secretKey.startsWith("sk_test_") ||
      !config.webhookSecret.startsWith("whsec_")
    ) {
      throw new PaymentConfigurationError(
        "Stripe is only available with test keys and webhook configuration.",
      );
    }

    this.client = new Stripe(config.secretKey);
  }

  validatePaymentAmount(amount: string, currency: string): void {
    const minorUnits = toMinorUnits(amount);
    if (currency.toUpperCase() === "AED" && minorUnits < 200n) {
      throw new PaymentConflictError(
        "Stripe Sandbox requires at least AED 2.00. Update the service price and create a new booking, or use the local mock gateway.",
      );
    }
  }

  async initiatePayment(
    request: ProviderPaymentRequest,
  ): Promise<ProviderPaymentResult> {
    this.validatePaymentAmount(request.amount, request.currency);

    const successQuery = new URLSearchParams({
      paymentId: request.paymentId,
      provider: "STRIPE",
    }).toString();
    const cancelQuery = `${successQuery}&cancelled=1`;
    const session = await this.client.checkout.sessions.create(
      {
        mode: "payment",
        client_reference_id: request.paymentId,
        metadata: {
          paymentId: request.paymentId,
          bookingCode: request.bookingCode,
        },
        payment_intent_data: {
          metadata: {
            paymentId: request.paymentId,
            bookingCode: request.bookingCode,
          },
        },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: request.currency.toLowerCase(),
              unit_amount: toMinorUnits(request.amount),
              product_data: {
                name: "QuickBook technical consultation",
              },
            },
          },
        ],
        success_url: webUrl(
          this.config.webUrl,
          "/",
          `${successQuery}&session_id={CHECKOUT_SESSION_ID}`,
        ),
        cancel_url: webUrl(
          this.config.webUrl,
          "/",
          cancelQuery,
        ),
      },
      { idempotencyKey: request.idempotencyKey },
    );

    if (!session.url) {
      throw new PaymentProviderError(
        "Stripe did not return a test checkout URL.",
      );
    }

    return {
      provider: this.name,
      providerReference: session.id,
      eventId: `stripe_session_${session.id}`,
      status: PaymentStatus.PROCESSING,
      checkoutUrl: session.url,
      message: "The Stripe test checkout session was created. Waiting for a verified webhook.",
    };
  }

  async verifyAndParseEvent(
    payload: unknown,
    context: ProviderWebhookContext,
  ): Promise<ProviderPaymentEvent | null> {
    const signature = context.headers["stripe-signature"];
    if (!context.rawBody || !signature) {
      throw new PaymentWebhookVerificationError(
        "The Stripe signature or raw request body is missing.",
      );
    }

    let event: Stripe.Event;
    try {
      event = this.client.webhooks.constructEvent(
        context.rawBody,
        signature,
        this.config.webhookSecret,
      );
    } catch {
      throw new PaymentWebhookVerificationError(
        "The Stripe webhook signature is invalid.",
      );
    }

    if (event.livemode) {
      throw new PaymentWebhookVerificationError(
        "Live Stripe events are not supported in QuickBook.",
      );
    }

    const session = event.data.object as Stripe.Checkout.Session;
    let status: ProviderPaymentEvent["status"];
    let message: string;

    switch (event.type) {
      case "checkout.session.completed":
        status =
          session.payment_status === "paid"
            ? PaymentStatus.SUCCEEDED
            : PaymentStatus.PROCESSING;
        message =
          status === PaymentStatus.SUCCEEDED
            ? "Stripe confirmed the test payment."
            : "Checkout completed, but the payment is still processing.";
        break;
      case "checkout.session.async_payment_succeeded":
        status = PaymentStatus.SUCCEEDED;
        message = "Stripe confirmed the asynchronous payment succeeded.";
        break;
      case "checkout.session.async_payment_failed":
        status = PaymentStatus.FAILED;
        message = "Stripe confirmed the payment failed.";
        break;
      case "checkout.session.expired":
        status = PaymentStatus.TIMED_OUT;
        message = "The Stripe checkout session expired.";
        break;
      default:
        return null;
    }

    return {
      provider: this.name,
      providerReference: session.id,
      eventId: event.id,
      status,
      message,
    };
  }
}

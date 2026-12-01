import {
  PaymentProvider as PaymentProviderName,
  PaymentStatus,
} from "../../generated/prisma/client";
import {
  PaymentConfigurationError,
  PaymentProviderError,
  PaymentWebhookVerificationError,
} from "../../shared/app-error";
import type {
  CapturePaymentRequest,
  PaymentProvider,
  ProviderPaymentEvent,
  ProviderPaymentRequest,
  ProviderPaymentResult,
  ProviderWebhookContext,
} from "./payment.provider";

const PAYPAL_API = "https://api-m.sandbox.paypal.com";

export interface PayPalPaymentConfig {
  clientId: string;
  clientSecret: string;
  webhookId: string;
  webUrl: string;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(
  value: unknown,
  _fieldName: string,
): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new PaymentProviderError("The PayPal response is missing a required value.");
  }

  return value;
}

function asRecord(value: unknown, _fieldName: string): JsonRecord {
  if (!isRecord(value)) {
    throw new PaymentProviderError("The PayPal response has an invalid format.");
  }

  return value;
}

function returnUrl(base: string, paymentId: string, cancelled = false) {
  const query = new URLSearchParams({
    paymentId,
    provider: "PAYPAL",
    ...(cancelled ? { cancelled: "1" } : {}),
  });
  return `${base.replace(/\/$/, "")}/payment-result?${query}`;
}

export class PayPalPaymentGateway implements PaymentProvider {
  readonly name = PaymentProviderName.PAYPAL;

  constructor(
    private readonly config: PayPalPaymentConfig,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    if (process.env.PAYMENT_MODE !== "test") {
      throw new PaymentConfigurationError(
        "PayPal is only available in the Sandbox environment.",
      );
    }
  }

  async initiatePayment(
    request: ProviderPaymentRequest,
  ): Promise<ProviderPaymentResult> {
    const order = await this.apiRequest("/v2/checkout/orders", {
      method: "POST",
      headers: { "PayPal-Request-Id": request.paymentId },
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [
          {
            reference_id: request.paymentId,
            custom_id: request.paymentId,
            description: "QuickBook technical consultation",
            amount: {
              currency_code: request.currency.toUpperCase(),
              value: request.amount,
            },
          },
        ],
        application_context: {
          brand_name: "QuickBook",
          user_action: "PAY_NOW",
          return_url: returnUrl(this.config.webUrl, request.paymentId),
          cancel_url: returnUrl(this.config.webUrl, request.paymentId, true),
        },
      }),
    });

    const orderId = requiredString(order.id, "order ID");
    const links = Array.isArray(order.links) ? order.links : [];
    const approvalLink = links.find(
      (item) =>
        isRecord(item) &&
        (item.rel === "approve" || item.rel === "payer-action"),
    );
    const checkoutUrl = isRecord(approvalLink)
      ? requiredString(approvalLink.href, "approval link")
      : null;

    if (!checkoutUrl) {
      throw new PaymentProviderError(
        "PayPal did not return a Sandbox approval link.",
      );
    }

    return {
      provider: this.name,
      providerReference: orderId,
      eventId: `paypal_order_${orderId}`,
      status: PaymentStatus.PROCESSING,
      checkoutUrl,
      message: "The PayPal Sandbox order was created. Waiting for test account approval.",
    };
  }

  async capturePayment(
    request: CapturePaymentRequest,
  ): Promise<ProviderPaymentResult> {
    const order = await this.apiRequest(
      `/v2/checkout/orders/${encodeURIComponent(request.providerReference)}/capture`,
      {
        method: "POST",
        headers: {
          "PayPal-Request-Id": `${request.paymentId}-capture`,
        },
        body: "{}",
      },
    );

    const orderId = requiredString(order.id, "order ID");
    if (order.status === "COMPLETED") {
      const capture = firstCapture(order);
      return {
        provider: this.name,
        providerReference: orderId,
        eventId: capture?.id
          ? `paypal_capture_${capture.id}`
          : `paypal_capture_${orderId}`,
        status:
          capture?.status === "PENDING"
            ? PaymentStatus.PROCESSING
            : PaymentStatus.SUCCEEDED,
        message: "PayPal confirmed the server-side payment capture.",
      };
    }

    return {
      provider: this.name,
      providerReference: orderId,
      eventId: `paypal_capture_${orderId}`,
      status: PaymentStatus.PROCESSING,
      message: "PayPal is still processing the capture.",
    };
  }

  async verifyAndParseEvent(
    payload: unknown,
    context: ProviderWebhookContext,
  ): Promise<ProviderPaymentEvent | null> {
    const event = asRecord(payload, "webhook_event");
    const eventId = requiredString(event.id, "event ID");
    const eventType = requiredString(event.event_type, "event type");

    await this.verifyWebhookSignature(event, context);

    const resource = asRecord(event.resource, "resource");
    let status: ProviderPaymentEvent["status"];
    let message: string;

    switch (eventType) {
      case "CHECKOUT.ORDER.APPROVED":
      case "PAYMENT.CAPTURE.PENDING":
        status = PaymentStatus.PROCESSING;
        message = "PayPal confirmed that the payment is still processing.";
        break;
      case "PAYMENT.CAPTURE.COMPLETED":
        status = PaymentStatus.SUCCEEDED;
        message = "PayPal confirmed that the capture completed.";
        break;
      case "PAYMENT.CAPTURE.DENIED":
        status = PaymentStatus.FAILED;
        message = "PayPal confirmed that the capture was denied.";
        break;
      case "CHECKOUT.ORDER.DECLINED":
        status = PaymentStatus.REFUSED;
        message = "PayPal denied the payment request.";
        break;
      default:
        return null;
    }

    const supplementaryData = isRecord(resource.supplementary_data)
      ? resource.supplementary_data
      : null;
    const relatedIds =
      supplementaryData && isRecord(supplementaryData.related_ids)
        ? supplementaryData.related_ids
        : null;
    const providerReference =
      relatedIds?.order_id ?? resource.id;

    return {
      provider: this.name,
      providerReference: requiredString(providerReference, "order ID"),
      eventId,
      status,
      message,
    };
  }

  private async verifyWebhookSignature(
    event: JsonRecord,
    context: ProviderWebhookContext,
  ) {
    const headers = context.headers;
    const transmissionId = headers["paypal-transmission-id"];
    const transmissionTime = headers["paypal-transmission-time"];
    const transmissionSignature = headers["paypal-transmission-sig"];
    const certUrl = headers["paypal-cert-url"];
    const authAlgorithm = headers["paypal-auth-algo"];

    if (
      !transmissionId ||
      !transmissionTime ||
      !transmissionSignature ||
      !certUrl ||
      !authAlgorithm
    ) {
      throw new PaymentWebhookVerificationError(
        "The PayPal signature headers are incomplete.",
      );
    }

    const verification = await this.apiRequest(
      "/v1/notifications/verify-webhook-signature",
      {
        method: "POST",
        body: JSON.stringify({
          auth_algo: authAlgorithm,
          cert_url: certUrl,
          transmission_id: transmissionId,
          transmission_sig: transmissionSignature,
          transmission_time: transmissionTime,
          webhook_id: this.config.webhookId,
          webhook_event: event,
        }),
      },
    );

    if (verification.verification_status !== "SUCCESS") {
      throw new PaymentWebhookVerificationError(
        "The PayPal webhook signature is invalid.",
      );
    }
  }

  private async apiRequest(
    path: string,
    init: RequestInit,
  ): Promise<JsonRecord> {
    const accessToken = await this.getAccessToken();
    let response: Response;
    try {
      response = await this.fetcher(`${PAYPAL_API}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          ...init.headers,
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new PaymentProviderError("Could not connect to PayPal Sandbox.");
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new PaymentProviderError(
        "PayPal Sandbox rejected the payment request.",
      );
    }

    return asRecord(payload, "API response");
  }

  private async getAccessToken(): Promise<string> {
    let response: Response;
    try {
      response = await this.fetcher(`${PAYPAL_API}/v1/oauth2/token`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(
            `${this.config.clientId}:${this.config.clientSecret}`,
          ).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new PaymentProviderError(
        "Could not connect to PayPal Sandbox.",
      );
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok || !isRecord(payload)) {
      throw new PaymentProviderError(
        "Could not obtain a PayPal Sandbox access token.",
      );
    }

    return requiredString(payload.access_token, "access token");
  }
}

function firstCapture(order: JsonRecord): JsonRecord | null {
  if (!Array.isArray(order.purchase_units)) {
    return null;
  }

  for (const purchaseUnit of order.purchase_units) {
    if (!isRecord(purchaseUnit) || !isRecord(purchaseUnit.payments)) {
      continue;
    }
    const captures = purchaseUnit.payments.captures;
    if (Array.isArray(captures) && isRecord(captures[0])) {
      return captures[0];
    }
  }

  return null;
}

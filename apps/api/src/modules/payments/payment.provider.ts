import {
  PaymentProvider as PaymentProviderName,
  PaymentStatus,
} from "../../generated/prisma/client";
import type { MockPaymentOutcome } from "./payment.dto";

export type ProviderPaymentStatus =
  | typeof PaymentStatus.PROCESSING
  | typeof PaymentStatus.SUCCEEDED
  | typeof PaymentStatus.FAILED
  | typeof PaymentStatus.REFUSED
  | typeof PaymentStatus.TIMED_OUT;

export interface ProviderPaymentRequest {
  paymentId: string;
  idempotencyKey: string;
  bookingCode: string;
  customerName: string;
  customerEmail: string;
  amount: string;
  currency: string;
}

export interface ProviderPaymentResult {
  provider: PaymentProviderName;
  providerReference: string;
  eventId: string;
  status: ProviderPaymentStatus;
  message: string;
  checkoutUrl?: string;
}

export interface ProviderPaymentEvent {
  provider: PaymentProviderName;
  providerReference: string;
  eventId: string;
  status: ProviderPaymentStatus;
  message: string;
}

export interface ProviderWebhookContext {
  headers: Readonly<Record<string, string | undefined>>;
  rawBody?: Buffer;
}

export interface CapturePaymentRequest {
  paymentId: string;
  providerReference: string;
  idempotencyKey: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  validatePaymentAmount?(amount: string, currency: string): void;
  initiatePayment(
    request: ProviderPaymentRequest,
  ): Promise<ProviderPaymentResult>;
  capturePayment?(
    request: CapturePaymentRequest,
  ): Promise<ProviderPaymentResult>;
  verifyAndParseEvent(
    payload: unknown,
    context: ProviderWebhookContext,
  ): Promise<ProviderPaymentEvent | null>;
}

export type { MockPaymentOutcome };

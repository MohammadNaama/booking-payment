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
  amount: string;
  currency: string;
}

export interface ProviderPaymentResult {
  provider: PaymentProviderName;
  providerReference: string;
  eventId: string;
  status: ProviderPaymentStatus;
  message: string;
}

export interface ProviderPaymentEvent {
  provider: PaymentProviderName;
  providerReference: string;
  eventId: string;
  status: Exclude<
    ProviderPaymentStatus,
    typeof PaymentStatus.PROCESSING
  >;
  message: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  initiatePayment(
    request: ProviderPaymentRequest,
  ): Promise<ProviderPaymentResult>;
  verifyAndParseEvent(
    payload: unknown,
    signature?: string,
  ): Promise<ProviderPaymentEvent>;
}

export type { MockPaymentOutcome };

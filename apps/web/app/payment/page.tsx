"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { FlowSteps } from "../_components/flow-steps";
import { SiteHeader } from "../_components/site-header";
import { t } from "@quickbook/translations";
import {
  bookingStatusLabel,
  formatPrice,
  formatSlot,
  paymentStatusLabel,
  providerLabel,
  requestApi,
  serviceName,
  type Booking,
  type Payment,
  type PaymentProviderName,
  type PaymentProviderOptions,
} from "../_lib/quickbook";

type MockPaymentOutcome =
  | "SUCCESS"
  | "FAILURE"
  | "REFUSED"
  | "DELAYED"
  | "TIMEOUT";

function PaymentContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const bookingCode = searchParams.get("bookingCode");
  const [booking, setBooking] = useState<Booking | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [providers, setProviders] = useState<PaymentProviderOptions | null>(null);
  const [selectedProvider, setSelectedProvider] =
    useState<PaymentProviderName>("MOCK");
  const [mockOutcome, setMockOutcome] =
    useState<MockPaymentOutcome>("SUCCESS");
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const idempotencyKey = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadPaymentPage() {
      if (!bookingCode) {
        setLoading(false);
        return;
      }

      try {
        const [currentBooking, paymentOptions, latestPayment] = await Promise.all([
          requestApi<Booking>(
            `/api/v1/bookings/${encodeURIComponent(bookingCode)}`,
          ),
          requestApi<PaymentProviderOptions>("/api/v1/payments/providers"),
          requestApi<Payment | null>(
            `/api/v1/payments/by-booking/${encodeURIComponent(bookingCode)}`,
          ),
        ]);
        if (active) {
          setBooking(currentBooking);
          setProviders(paymentOptions);
          setSelectedProvider(paymentOptions.defaultProvider);
          setPayment(latestPayment);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : t("Could not load payment details."),
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadPaymentPage();
    return () => {
      active = false;
    };
  }, [bookingCode]);

  async function startPayment() {
    if (!bookingCode || booking?.status !== "PENDING_PAYMENT") {
      return;
    }

    setStarting(true);
    setError("");
    try {
      idempotencyKey.current ??= crypto.randomUUID();
      const result = await requestApi<Payment>("/api/v1/payments", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey.current },
        body: JSON.stringify({
          bookingCode,
          provider: selectedProvider,
          ...(selectedProvider === "MOCK" ? { outcome: mockOutcome } : {}),
        }),
      });

      setPayment(result);
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      router.push(
        `/payment-result?paymentId=${encodeURIComponent(result.id)}`,
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not start the payment."),
      );
    } finally {
      setStarting(false);
    }
  }

  const paymentInProgress =
    payment?.status === "INITIATED" || payment?.status === "PROCESSING";

  return (
    <main>
      <SiteHeader />
      <section className="flow-page">
        <FlowSteps current={4} />
        <div className="flow-heading">
          <p className="section-kicker">{t("Step 4")} / {t("Payment")}</p>
          <h1>{t("Test payment")}<br /><span>{t("No real transactions")}</span></h1>
          <p>{t("Choose a test payment provider. The server will confirm the result after the payment is completed.")}</p>
        </div>

        {loading ? (
          <div className="flow-card slot-state" role="status">{t("Loading booking summary…")}</div>
        ) : !bookingCode ? (
          <div className="flow-card state-panel">
            {t("Open your booking details to continue to payment.")}
            <Link className="button button-yellow" href="/">{t("Browse services")}</Link>
          </div>
        ) : error && !booking ? (
          <div className="flow-card state-panel">
            <p className="form-error" role="alert">{error}</p>
            <Link className="button button-yellow" href="/">{t("Back to services")}</Link>
          </div>
        ) : booking ? (
          <section className="flow-card payment-page-card">
            <div className="selection-summary service-summary">
              <div>
                <span className="booking-label">{t("Booking")} {bookingStatusLabel(booking.status)}</span>
                <h2>{serviceName(booking.service.slug, booking.service.name)}</h2>
                <p>{formatSlot(booking.slot.startsAt)}</p>
                <p className="booking-code">{booking.bookingCode}</p>
              </div>
              <strong>{formatPrice(booking.amount, booking.currency)}</strong>
            </div>

            {booking.status !== "PENDING_PAYMENT" ? (
              <div className="payment-status">
                <strong>{bookingStatusLabel(booking.status)}</strong>
                <span>{t("A new payment cannot be started for this booking.")}</span>
                <Link
                  className="button button-yellow"
                  href={`/booking/${encodeURIComponent(booking.bookingCode)}`}
                >
                  {t("Back to booking details")}
                </Link>
              </div>
            ) : paymentInProgress && payment ? (
              <div className="payment-status">
                <strong>{paymentStatusLabel(payment.status)}</strong>
                <span>{providerLabel(payment.provider)}</span>
                <p className="pending-note">
                  {t("A payment attempt is processing. Wait for server confirmation before starting another attempt.")}
                </p>
                <Link
                  className="button button-yellow"
                  href={`/payment-result?paymentId=${encodeURIComponent(payment.id)}`}
                >
                  {t("View payment result")}
                </Link>
              </div>
            ) : (
              <>
                <div className="payment-controls">
                  <label>
                    {t("Test payment method")}
                    <select
                      onChange={(event) => {
                        setSelectedProvider(
                          event.target.value as PaymentProviderName,
                        );
                        idempotencyKey.current = null;
                      }}
                      value={selectedProvider}
                    >
                      {(providers?.providers ?? ["MOCK"]).map((provider) => (
                        <option key={provider} value={provider}>
                          {providerLabel(provider)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selectedProvider === "MOCK" && (
                    <label>
                      {t("Local simulation outcome")}
                      <select
                        onChange={(event) => {
                          setMockOutcome(event.target.value as MockPaymentOutcome)
                          idempotencyKey.current = null;
                        }}
                        value={mockOutcome}
                      >
                        <option value="SUCCESS">{t("Success")}</option>
                        <option value="FAILURE">{t("Failure")}</option>
                        <option value="REFUSED">{t("Declined")}</option>
                        <option value="DELAYED">{t("Delayed processing")}</option>
                        <option value="TIMEOUT">{t("Timed out")}</option>
                      </select>
                    </label>
                  )}
                </div>
                {payment && (
                  <p className="pending-note">
                    {t("Last attempt")}: {providerLabel(payment.provider)} —{" "}
                    {paymentStatusLabel(payment.status)}
                  </p>
                )}
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className="flow-actions">
                  <Link
                    className="text-link"
                    href={`/booking/${encodeURIComponent(booking.bookingCode)}`}
                  >
                    {t("Back to booking details")}
                  </Link>
                  <button
                    className="button button-yellow"
                    disabled={starting || !providers?.providers.length}
                    onClick={() => void startPayment()}
                    type="button"
                  >
                    {starting
                      ? selectedProvider === "STRIPE"
                        ? t("Opening Stripe Sandbox…")
                        : t("Starting test payment…")
                      : selectedProvider === "STRIPE"
                        ? t("Continue to Stripe Sandbox")
                        : t("Start test payment")}
                    <span aria-hidden="true">↗</span>
                  </button>
                </div>
                <p className="demo-disclaimer">
                  {selectedProvider === "STRIPE"
                    ? t("You will continue to the secure Stripe Sandbox page. Use test card details only.")
                    : t("Do not enter real card details. Test environments only.")}
                </p>
              </>
            )}
          </section>
        ) : null}
      </section>
    </main>
  );
}

export default function PaymentPage() {
  return (
    <Suspense fallback={<main className="flow-page"><p>{t("Loading payment…")}</p></main>}>
      <PaymentContent />
    </Suspense>
  );
}

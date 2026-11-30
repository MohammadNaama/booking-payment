"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { FlowSteps } from "../_components/flow-steps";
import { SiteHeader } from "../_components/site-header";
import {
  bookingStatusLabel,
  formatPrice,
  formatSlot,
  paymentStatusLabel,
  providerLabel,
  requestApi,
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
              : "تعذّر تحميل تفاصيل الدفع",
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
          : "تعذّر بدء عملية الدفع",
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
          <p className="section-kicker">الخطوة الرابعة / الدفع</p>
          <h1>دفع اختباري<br /><span>بلا معاملات حقيقية</span></h1>
          <p>اختر بوابة الدفع التجريبية، وسنؤكد النتيجة من الخادم بعد إتمام العملية</p>
        </div>

        {loading ? (
          <div className="flow-card slot-state" role="status">نحمّل ملخص الحجز…</div>
        ) : !bookingCode ? (
          <div className="flow-card state-panel">
            افتح صفحة تفاصيل الحجز للمتابعة إلى الدفع
            <Link className="button button-yellow" href="/">عرض الخدمات</Link>
          </div>
        ) : error && !booking ? (
          <div className="flow-card state-panel">
            <p className="form-error" role="alert">{error}</p>
            <Link className="button button-yellow" href="/">العودة للخدمات</Link>
          </div>
        ) : booking ? (
          <section className="flow-card payment-page-card">
            <div className="selection-summary service-summary">
              <div>
                <span className="booking-label">الحجز {bookingStatusLabel(booking.status)}</span>
                <h2>{booking.service.name}</h2>
                <p>{formatSlot(booking.slot.startsAt)}</p>
                <p className="booking-code">{booking.bookingCode}</p>
              </div>
              <strong>{formatPrice(booking.amount, booking.currency)}</strong>
            </div>

            {booking.status !== "PENDING_PAYMENT" ? (
              <div className="payment-status">
                <strong>{bookingStatusLabel(booking.status)}</strong>
                <span>لا يمكن بدء دفع جديد لهذا الحجز</span>
                <Link
                  className="button button-yellow"
                  href={`/booking/${encodeURIComponent(booking.bookingCode)}`}
                >
                  العودة لتفاصيل الحجز
                </Link>
              </div>
            ) : paymentInProgress && payment ? (
              <div className="payment-status">
                <strong>{paymentStatusLabel(payment.status)}</strong>
                <span>{providerLabel(payment.provider)}</span>
                <p className="pending-note">
                  توجد محاولة قيد المعالجة؛ ننتظر تأكيد الخادم قبل بدء محاولة أخرى
                </p>
                <Link
                  className="button button-yellow"
                  href={`/payment-result?paymentId=${encodeURIComponent(payment.id)}`}
                >
                  متابعة نتيجة الدفع
                </Link>
              </div>
            ) : (
              <>
                <div className="payment-controls">
                  <label>
                    طريقة الاختبار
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
                      نتيجة المحاكاة المحلية
                      <select
                        onChange={(event) => {
                          setMockOutcome(event.target.value as MockPaymentOutcome)
                          idempotencyKey.current = null;
                        }}
                        value={mockOutcome}
                      >
                        <option value="SUCCESS">نجاح</option>
                        <option value="FAILURE">فشل</option>
                        <option value="REFUSED">رفض</option>
                        <option value="DELAYED">معالجة متأخرة</option>
                        <option value="TIMEOUT">انتهاء المهلة</option>
                      </select>
                    </label>
                  )}
                </div>
                {payment && (
                  <p className="pending-note">
                    آخر محاولة: {providerLabel(payment.provider)} —{" "}
                    {paymentStatusLabel(payment.status)}
                  </p>
                )}
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className="flow-actions">
                  <Link
                    className="text-link"
                    href={`/booking/${encodeURIComponent(booking.bookingCode)}`}
                  >
                    العودة لتفاصيل الحجز
                  </Link>
                  <button
                    className="button button-yellow"
                    disabled={starting || !providers?.providers.length}
                    onClick={() => void startPayment()}
                    type="button"
                  >
                    {starting
                      ? selectedProvider === "STRIPE"
                        ? "جارٍ فتح Stripe Sandbox…"
                        : "جارٍ بدء الدفع التجريبي…"
                      : selectedProvider === "STRIPE"
                        ? "المتابعة إلى Stripe Sandbox"
                        : "بدء الدفع التجريبي"}
                    <span aria-hidden="true">↗</span>
                  </button>
                </div>
                <p className="demo-disclaimer">
                  {selectedProvider === "STRIPE"
                    ? "ستنتقل إلى صفحة Stripe Sandbox الآمنة؛ استخدم بيانات البطاقة الاختبارية فقط"
                    : "لا تدخل بيانات بطاقة حقيقية؛ تُستخدم بيئات اختبار فقط"}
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
    <Suspense fallback={<main className="flow-page"><p>جارٍ تحميل الدفع…</p></main>}>
      <PaymentContent />
    </Suspense>
  );
}

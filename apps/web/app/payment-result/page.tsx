"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  formatPrice,
  paymentStatusLabel,
  providerLabel,
  requestApi,
  type Payment,
} from "../_lib/quickbook";

function PaymentResultContent() {
  const searchParams = useSearchParams();
  const paymentId = searchParams.get("paymentId");
  const paypalToken = searchParams.get("token");
  const cancelled = searchParams.get("cancelled") === "1";
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [simulating, setSimulating] = useState(false);

  useEffect(() => {
    if (!paymentId) {
      return;
    }

    const validPaymentId = paymentId;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let captureRequested = false;
    let pollCount = 0;

    async function refreshPayment() {
      try {
        let current = await requestApi<Payment>(
          `/api/v1/payments/${encodeURIComponent(validPaymentId)}`,
        );

        if (
          current.provider === "PAYPAL" &&
          current.status === "PROCESSING" &&
          paypalToken &&
          !cancelled &&
          !captureRequested
        ) {
          captureRequested = true;
          current = await requestApi<Payment>(
            `/api/v1/payments/${encodeURIComponent(current.id)}/capture`,
            { method: "POST", body: "{}" },
          );
        }

        if (!active) {
          return;
        }

        setPayment(current);
        setLoading(false);

        if (current.status === "PROCESSING" && pollCount < 30) {
          pollCount += 1;
          timer = setTimeout(() => void refreshPayment(), 2000);
        }
      } catch (requestError) {
        if (!active) {
          return;
        }

        setError(
          requestError instanceof Error
            ? requestError.message
            : "تعذّر قراءة حالة الدفع",
        );
        setLoading(false);
      }
    }

    void refreshPayment();

    return () => {
      active = false;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [cancelled, paymentId, paypalToken]);

  async function simulateMockCompletion() {
    if (!payment?.providerReference) {
      return;
    }

    setSimulating(true);
    setError("");
    try {
      const updated = await requestApi<Payment>(
        "/api/v1/payments/mock/events",
        {
          method: "POST",
          body: JSON.stringify({
            eventId: `mock_event_${crypto.randomUUID()}`,
            providerReference: payment.providerReference,
            status: "SUCCEEDED",
          }),
        },
      );
      setPayment(updated);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "تعذّر تسجيل نتيجة المحاكاة",
      );
    } finally {
      setSimulating(false);
    }
  }

  return (
    <main className="payment-result-page">
      <section className="payment-result-card" aria-live="polite">
        <span className="booking-label">QuickBook · بيئة اختبار</span>
        <h1>حالة الدفع</h1>
        {!paymentId && (
          <p className="form-error" role="alert">
            لم يتم العثور على رقم عملية الدفع
          </p>
        )}
        {loading && paymentId && <p>نتحقق من حالة العملية من الخادم…</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {payment && (
          <>
            <p className={`payment-result-status status-${payment.status.toLowerCase()}`}>
              {paymentStatusLabel(payment.status)}
            </p>
            <p className="result-details">
              {providerLabel(payment.provider)} ·{" "}
              {formatPrice(payment.amount, payment.currency)}
            </p>
            {payment.status === "PROCESSING" && (
              <p className="pending-note">
                لم نعتبر الرجوع من صفحة المزود نجاحًا؛ ننتظر تأكيد الخادم
              </p>
            )}
            {payment.status === "PROCESSING" && payment.provider === "MOCK" && (
              <button
                className="button button-yellow"
                disabled={simulating}
                onClick={() => void simulateMockCompletion()}
                type="button"
              >
                {simulating ? "جارٍ تسجيل الحدث…" : "محاكاة وصول Webhook"}
              </button>
            )}
            {payment.status === "SUCCEEDED" && (
              <>
                <p className="result-details">
                  رقم الحجز: <strong>{payment.bookingCode}</strong>
                </p>
                <Link
                  className="button button-yellow"
                  href={`/booking/${encodeURIComponent(payment.bookingCode)}`}
                >
                  عرض تفاصيل الحجز
                </Link>
              </>
            )}
            {payment.status !== "PROCESSING" &&
              payment.status !== "SUCCEEDED" && (
                <Link
                  className="text-link"
                  href={`/booking/${encodeURIComponent(payment.bookingCode)}`}
                >
                  العودة لتفاصيل الحجز والمحاولة مجددًا
                </Link>
              )}
          </>
        )}
        {!loading && payment?.status === "PROCESSING" && (
          <p className="result-details">
            ما زالت الحالة قيد التحقق. يمكنك العودة لاحقًا لمراجعتها
          </p>
        )}
        <Link className="button button-yellow" href="/">
          العودة إلى QuickBook <span aria-hidden="true">↗</span>
        </Link>
        <p className="demo-disclaimer">
          تُستخدم بيئات اختبار فقط؛ لا توجد مدفوعات حقيقية
        </p>
      </section>
    </main>
  );
}

export default function PaymentResultPage() {
  return (
    <Suspense
      fallback={
        <main className="payment-result-page">
          <section className="payment-result-card">
            <h1>حالة الدفع</h1>
            <p>جارٍ تحميل تفاصيل العملية…</p>
          </section>
        </main>
      }
    >
      <PaymentResultContent />
    </Suspense>
  );
}

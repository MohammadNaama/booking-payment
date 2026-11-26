"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
).replace(/\/$/, "");

type Payment = {
  id: string;
  bookingCode: string;
  provider: "MOCK" | "STRIPE" | "PAYPAL";
  status:
    | "INITIATED"
    | "PROCESSING"
    | "SUCCEEDED"
    | "FAILED"
    | "REFUSED"
    | "TIMED_OUT"
    | "CANCELLED"
    | "PARTIALLY_REFUNDED"
    | "REFUNDED";
  amount: string;
  currency: string;
};

type ApiResponse<T> = {
  success: boolean;
  data?: T;
  message?: string;
};

const statusLabels: Record<Payment["status"], string> = {
  INITIATED: "جاري بدء الدفع",
  PROCESSING: "الدفع قيد التحقق من الخادم",
  SUCCEEDED: "تم تأكيد الدفع التجريبي",
  FAILED: "لم تكتمل عملية الدفع",
  REFUSED: "رفض مزود الاختبار العملية",
  TIMED_OUT: "انتهت مهلة عملية الدفع",
  CANCELLED: "أُلغيت عملية الدفع",
  PARTIALLY_REFUNDED: "تم استرداد جزء من المبلغ",
  REFUNDED: "تم استرداد المبلغ",
};

async function requestApi<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });
  const payload = (await response.json()) as ApiResponse<T>;

  if (!response.ok || !payload.success || payload.data === undefined) {
    throw new Error(payload.message ?? "تعذّر قراءة حالة الدفع");
  }

  return payload.data;
}

function PaymentResultContent() {
  const searchParams = useSearchParams();
  const paymentId = searchParams.get("paymentId");
  const paypalToken = searchParams.get("token");
  const cancelled = searchParams.get("cancelled") === "1";
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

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
              {statusLabels[payment.status]}
            </p>
            <p className="result-details">
              {payment.provider} ·{" "}
              {new Intl.NumberFormat("ar-AE", {
                style: "currency",
                currency: payment.currency,
              }).format(Number(payment.amount))}
            </p>
            {payment.status === "PROCESSING" && (
              <p className="pending-note">
                لم نعتبر الرجوع من صفحة المزود نجاحًا؛ ننتظر تأكيد الخادم
              </p>
            )}
            {payment.status === "SUCCEEDED" && (
              <p className="result-details">
                رقم الحجز: <strong>{payment.bookingCode}</strong>
              </p>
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

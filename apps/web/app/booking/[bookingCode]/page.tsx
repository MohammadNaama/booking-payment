"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Suspense,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { SiteHeader } from "../../_components/site-header";
import {
  bookingStatusLabel,
  formatPrice,
  formatSlot,
  paymentStatusLabel,
  providerLabel,
  requestApi,
  type Booking,
  type Payment,
} from "../../_lib/quickbook";

function loadBookingDetails(bookingCode: string) {
  return Promise.all([
    requestApi<Booking>(`/api/v1/bookings/${encodeURIComponent(bookingCode)}`),
    requestApi<Payment | null>(
      `/api/v1/payments/by-booking/${encodeURIComponent(bookingCode)}`,
    ),
  ]);
}

function BookingDetailsContent({ bookingCode }: { bookingCode: string }) {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancellationOpen, setCancellationOpen] = useState(false);
  const [customerEmail, setCustomerEmail] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");

  async function refreshDetails() {
    setRefreshing(true);
    setError("");
    try {
      const [currentBooking, latestPayment] =
        await loadBookingDetails(bookingCode);
      setBooking(currentBooking);
      setPayment(latestPayment);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "تعذّر تحميل تفاصيل الحجز",
      );
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;
    loadBookingDetails(bookingCode)
      .then(([currentBooking, latestPayment]) => {
        if (active) {
          setBooking(currentBooking);
          setPayment(latestPayment);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "تعذّر تحميل تفاصيل الحجز",
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [bookingCode]);

  async function cancelBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCancelling(true);
    setError("");
    try {
      const updatedBooking = await requestApi<Booking>(
        `/api/v1/bookings/${encodeURIComponent(bookingCode)}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({ customerEmail }),
        },
      );
      setBooking(updatedBooking);
      setCancellationOpen(false);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "تعذّر إلغاء الحجز",
      );
    } finally {
      setCancelling(false);
    }
  }

  const paymentInProgress =
    payment?.status === "INITIATED" || payment?.status === "PROCESSING";
  const canStartPayment =
    booking?.status === "PENDING_PAYMENT" && !paymentInProgress;

  return (
    <main>
      <SiteHeader />
      <section className="flow-page booking-details-page">
        <div className="flow-heading">
          <p className="section-kicker">حجزك / التفاصيل والحالة</p>
          <h1>كل تفاصيلك<br /><span>في مكان واحد</span></h1>
          <p>احتفظ برقم الحجز للعودة إلى هذه الصفحة ومتابعة آخر تحديث</p>
        </div>

        {loading ? (
          <div className="flow-card slot-state" role="status">نحمّل تفاصيل الحجز…</div>
        ) : error && !booking ? (
          <div className="flow-card state-panel">
            <p className="form-error" role="alert">{error}</p>
            <Link className="button button-yellow" href="/">العودة للخدمات</Link>
          </div>
        ) : booking ? (
          <section className="flow-card booking-detail-card" aria-live="polite">
            <div className="detail-status-heading">
              <div>
                <span className="booking-label">حالة الحجز</span>
                <h2>{bookingStatusLabel(booking.status)}</h2>
              </div>
              <span className={`status-pill status-${booking.status.toLowerCase()}`}>
                {booking.status === "CONFIRMED" ? "مكتمل" : "محدّث"}
              </span>
            </div>

            <div className="booking-code-panel">
              <span>رقم الحجز</span>
              <strong className="booking-code">{booking.bookingCode}</strong>
            </div>

            <dl className="booking-detail-list">
              <div><dt>الخدمة</dt><dd>{booking.service.name}</dd></div>
              <div><dt>الموعد</dt><dd>{formatSlot(booking.slot.startsAt)}</dd></div>
              <div><dt>مدة الجلسة</dt><dd>{booking.service.durationMinutes} دقيقة</dd></div>
              <div><dt>السعر</dt><dd>{formatPrice(booking.amount, booking.currency)}</dd></div>
              {booking.expiresAt && booking.status === "PENDING_PAYMENT" && (
                <div>
                  <dt>إتمام الحجز قبل</dt>
                  <dd>
                    {new Intl.DateTimeFormat("ar-AE", {
                      timeZone: "Asia/Dubai",
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(booking.expiresAt))}
                  </dd>
                </div>
              )}
            </dl>

            <div className="payment-status detail-payment-status">
              <span className="booking-label">حالة الدفع</span>
              {payment ? (
                <>
                  <strong>{paymentStatusLabel(payment.status)}</strong>
                  <span>{providerLabel(payment.provider)}</span>
                </>
              ) : (
                <span>لم تبدأ عملية دفع لهذا الحجز</span>
              )}
            </div>

            {error && <p className="form-error" role="alert">{error}</p>}

            {booking.status === "PENDING_PAYMENT" && paymentInProgress && payment && (
              <div className="pending-note detail-note">
                عملية الدفع قيد المعالجة، لن نبدأ محاولة أخرى حتى تصل النتيجة
                <Link
                  className="text-link"
                  href={`/payment-result?paymentId=${encodeURIComponent(payment.id)}`}
                >
                  متابعة نتيجة الدفع
                </Link>
              </div>
            )}

            {canStartPayment && (
              <Link
                className="button button-yellow submit-button"
                href={`/payment?bookingCode=${encodeURIComponent(booking.bookingCode)}`}
              >
                متابعة إلى الدفع <span aria-hidden="true">↗</span>
              </Link>
            )}

            {booking.status === "PENDING_PAYMENT" &&
              !paymentInProgress &&
              !cancellationOpen && (
                <button
                  className="cancel-booking"
                  onClick={() => setCancellationOpen(true)}
                  type="button"
                >
                  إلغاء الحجز
                </button>
              )}

            {cancellationOpen && booking.status === "PENDING_PAYMENT" && (
              <form className="booking-form cancellation-form" onSubmit={cancelBooking}>
                <label>
                  البريد الإلكتروني المسجل للحجز
                  <input
                    autoComplete="email"
                    onChange={(event) => setCustomerEmail(event.target.value)}
                    required
                    type="email"
                    value={customerEmail}
                  />
                </label>
                <div className="flow-actions">
                  <button
                    className="text-link-button"
                    onClick={() => setCancellationOpen(false)}
                    type="button"
                  >
                    الإبقاء على الحجز
                  </button>
                  <button className="cancel-confirm-button" disabled={cancelling}>
                    {cancelling ? "جارٍ الإلغاء…" : "تأكيد الإلغاء"}
                  </button>
                </div>
              </form>
            )}

            <button
              className="refresh-status"
              disabled={refreshing}
              onClick={() => void refreshDetails()}
              type="button"
            >
              {refreshing ? "جارٍ تحديث الحالة…" : "تحديث حالة الحجز والدفع"}
            </button>
            <p className="demo-disclaimer">
              QuickBook تعليمي؛ لا توجد مدفوعات حقيقية
            </p>
          </section>
        ) : null}
      </section>
    </main>
  );
}

function BookingDetailsRoute() {
  const params = useParams<{ bookingCode: string }>();
  return <BookingDetailsContent bookingCode={params.bookingCode} />;
}

export default function BookingDetailsPage() {
  return (
    <Suspense fallback={<main className="flow-page"><p>جارٍ تحميل تفاصيل الحجز…</p></main>}>
      <BookingDetailsRoute />
    </Suspense>
  );
}

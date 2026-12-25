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
          : t("Could not load booking details."),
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
              : t("Could not load booking details."),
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
          : t("Could not cancel the booking."),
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
          <p className="section-kicker">{t("Your booking")} / {t("Details and status")}</p>
          <h1>{t("All your details")}<br /><span>{t("in one place")}</span></h1>
          <p>{t("Keep your booking number to return here and check the latest updates.")}</p>
        </div>

        {loading ? (
          <div className="flow-card slot-state" role="status">{t("Loading booking details…")}</div>
        ) : error && !booking ? (
          <div className="flow-card state-panel">
            <p className="form-error" role="alert">{error}</p>
            <Link className="button button-yellow" href="/">{t("Back to services")}</Link>
          </div>
        ) : booking ? (
          <section className="flow-card booking-detail-card" aria-live="polite">
            <div className="detail-status-heading">
              <div>
                <span className="booking-label">{t("Booking status")}</span>
                <h2>{bookingStatusLabel(booking.status)}</h2>
              </div>
              <span className={`status-pill status-${booking.status.toLowerCase()}`}>
                {booking.status === "CONFIRMED" ? t("Complete") : t("Updated")}
              </span>
            </div>

            <div className="booking-code-panel">
              <span>{t("Booking number")}</span>
              <strong className="booking-code">{booking.bookingCode}</strong>
            </div>

            <dl className="booking-detail-list">
              <div><dt>{t("Service")}</dt><dd>{serviceName(booking.service.slug, booking.service.name)}</dd></div>
              <div><dt>{t("Time")}</dt><dd>{formatSlot(booking.slot.startsAt)}</dd></div>
              <div><dt>{t("Session duration")}</dt><dd>{booking.service.durationMinutes} {t("minutes")}</dd></div>
              <div><dt>{t("Price")}</dt><dd>{formatPrice(booking.amount, booking.currency)}</dd></div>
              {booking.expiresAt && booking.status === "PENDING_PAYMENT" && (
                <div>
                  <dt>{t("Complete booking by")}</dt>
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
              <span className="booking-label">{t("Payment status")}</span>
              {payment ? (
                <>
                  <strong>{paymentStatusLabel(payment.status)}</strong>
                  <span>{providerLabel(payment.provider)}</span>
                </>
              ) : (
                <span>{t("No payment has been started for this booking.")}</span>
              )}
            </div>

            {error && <p className="form-error" role="alert">{error}</p>}

            {booking.status === "PENDING_PAYMENT" && paymentInProgress && payment && (
              <div className="pending-note detail-note">
                {t("Payment is processing. We will not start another attempt until the result arrives.")}
                <Link
                  className="text-link"
                  href={`/payment-result?paymentId=${encodeURIComponent(payment.id)}`}
                >
                  {t("View payment result")}
                </Link>
              </div>
            )}

            {canStartPayment && (
              <Link
                className="button button-yellow submit-button"
                href={`/payment?bookingCode=${encodeURIComponent(booking.bookingCode)}`}
              >
                {t("Continue to payment")} <span aria-hidden="true">↗</span>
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
                  {t("Cancel booking")}
                </button>
              )}

            {cancellationOpen && booking.status === "PENDING_PAYMENT" && (
              <form className="booking-form cancellation-form" onSubmit={cancelBooking}>
                <label>
                  {t("Email address used for this booking")}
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
                    {t("Keep booking")}
                  </button>
                  <button className="cancel-confirm-button" disabled={cancelling}>
                    {cancelling ? t("Cancelling…") : t("Confirm cancellation")}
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
              {refreshing ? t("Updating status…") : t("Refresh booking and payment status")}
            </button>
            <p className="demo-disclaimer">
              {t("QuickBook is for education. No real payments are made.")}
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
    <Suspense fallback={<main className="flow-page"><p>{t("Loading booking details…")}</p></main>}>
      <BookingDetailsRoute />
    </Suspense>
  );
}

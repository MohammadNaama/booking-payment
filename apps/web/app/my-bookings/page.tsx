"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { SiteHeader } from "../_components/site-header";
import {
  bookingStatusLabel,
  formatPrice,
  formatSlot,
  paymentStatusLabel,
  providerLabel,
  requestApi,
  serviceName,
  type BookingStatus,
  type PaymentProviderName,
  type PaymentStatus,
} from "../_lib/quickbook";
import { t } from "@quickbook/translations";

type CustomerBooking = {
  bookingCode: string;
  status: BookingStatus;
  amount: string;
  currency: string;
  createdAt: string;
  expiresAt: string | null;
  cancelledAt: string | null;
  service: {
    slug: string;
    name: string;
    durationMinutes: number;
  };
  slot: {
    startsAt: string;
    endsAt: string;
  };
  appointmentStarted: boolean;
  appointmentPassed: boolean;
  payment: {
    status: PaymentStatus;
    provider: PaymentProviderName;
    refundStatus: string | null;
  } | null;
  canCancel: boolean;
};

type Stage = "email" | "code" | "bookings";

function refundStatusLabel(status: string): string {
  switch (status) {
    case "REQUESTED":
      return t("Refund requested");
    case "PROCESSING":
      return t("Refund processing");
    case "SUCCEEDED":
      return t("Refund completed");
    case "FAILED":
      return t("Refund failed");
    case "CANCELLED":
      return t("Refund cancelled");
    default:
      return t("Unknown refund status");
  }
}

export default function MyBookingsPage() {
  const [stage, setStage] = useState<Stage>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState("");
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [checkingSession, setCheckingSession] = useState(true);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [resendingCode, setResendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [cancelTarget, setCancelTarget] = useState("");
  const [cancelBusy, setCancelBusy] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const [bookingsError, setBookingsError] = useState("");
  const [notice, setNotice] = useState("");

  const loadBookings = useCallback(async () => {
    setLoadingBookings(true);
    setBookingsError("");
    try {
      const result = await requestApi<CustomerBooking[]>(
        "/api/v1/my-bookings",
        { credentials: "include" },
      );
      setBookings(result);
    } catch (requestError) {
      setBookingsError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not load your bookings."),
      );
    } finally {
      setLoadingBookings(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const session = await requestApi<{
          authenticated: boolean;
          email: string;
        }>("/api/v1/my-bookings/auth/session", {
          credentials: "include",
        });
        if (!active) return;
        setEmail(session.email);
        setVerifiedEmail(session.email);
        await loadBookings();
        if (active) setStage("bookings");
      } catch (requestError) {
        if (!active) return;
        if (
          requestError instanceof Error &&
          requestError.message !== t("A verified email session is required.")
        ) {
          setError(requestError.message);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    void checkSession();
    return () => {
      active = false;
    };
  }, [loadBookings]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((remaining) => remaining - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSendingCode(true);
    setError("");
    setNotice("");
    try {
      const result = await requestApi<{ requested: boolean; message: string }>(
        "/api/v1/my-bookings/auth/request-code",
        {
          method: "POST",
          credentials: "include",
          body: JSON.stringify({ email }),
        },
      );
      setNotice(t(result.message));
      setCode("");
      setCooldown(60);
      setStage("code");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not send the verification code."),
      );
    } finally {
      setSendingCode(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVerifyingCode(true);
    setError("");
    try {
      const result = await requestApi<{ email: string }>(
        "/api/v1/my-bookings/auth/verify-code",
        {
          method: "POST",
          credentials: "include",
          body: JSON.stringify({ email, code }),
        },
      );
      setVerifiedEmail(result.email);
      await loadBookings();
      setStage("bookings");
      setNotice("");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("The verification code could not be confirmed."),
      );
    } finally {
      setVerifyingCode(false);
    }
  }

  async function resendCode() {
    setResendingCode(true);
    setError("");
    setNotice("");
    try {
      const result = await requestApi<{ requested: boolean; message: string }>(
        "/api/v1/my-bookings/auth/request-code",
        {
          method: "POST",
          credentials: "include",
          body: JSON.stringify({ email }),
        },
      );
      setNotice(t(result.message));
      setCode("");
      setCooldown(60);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not send the verification code."),
      );
    } finally {
      setResendingCode(false);
    }
  }

  async function cancelBooking(bookingCode: string) {
    setCancelBusy(bookingCode);
    setError("");
    try {
      await requestApi<CustomerBooking>(
        `/api/v1/my-bookings/${encodeURIComponent(bookingCode)}/cancel`,
        {
          method: "POST",
          credentials: "include",
          body: "{}",
        },
      );
      setCancelTarget("");
      setNotice(t("The booking has been cancelled."));
      await loadBookings();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not cancel this booking."),
      );
    } finally {
      setCancelBusy("");
    }
  }

  async function signOut() {
    setLoggingOut(true);
    setError("");
    try {
      await requestApi<{ authenticated: boolean }>(
        "/api/v1/my-bookings/auth/logout",
        {
          method: "POST",
          credentials: "include",
          body: "{}",
        },
      );
      setStage("email");
      setVerifiedEmail("");
      setBookings([]);
      setCode("");
      setNotice(t("You have signed out."));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not sign out."),
      );
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <main>
      <SiteHeader />
      <section className="flow-page my-bookings-page">
        <div className="flow-heading">
          <p className="section-kicker">{t("QUICKBOOK / CUSTOMER AREA")}</p>
          <p>{t("Verify your email to securely view and manage your bookings.")}</p>
        </div>

        {error && <p className="form-error my-bookings-alert" role="alert">{error}</p>}
        {notice && <p className="my-bookings-notice" role="status">{notice}</p>}

        {checkingSession ? (
          <section className="flow-card slot-state" role="status">
            {t("Checking your verified session…")}
          </section>
        ) : stage === "email" ? (
          <form className="flow-card my-bookings-auth-card" onSubmit={requestCode}>
            <span className="booking-label">{t("EMAIL VERIFICATION")}</span>
            <h2>{t("Find your bookings")}</h2>
            <p>{t("Enter the email address you used when booking. We will send a one-time verification code.")}</p>
            <label>
              {t("Email address")}
              <input
                autoComplete="email"
                maxLength={254}
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </label>
            <button className="button button-yellow" disabled={sendingCode} type="submit">
              {sendingCode ? t("Sending code…") : t("Continue")}
            </button>
            <p className="demo-disclaimer">{t("We show no booking information until your email is verified.")}</p>
          </form>
        ) : stage === "code" ? (
          <form className="flow-card my-bookings-auth-card" onSubmit={verifyCode}>
            <span className="booking-label">{t("ONE-TIME CODE")}</span>
            <h2>{t("Check your email")}</h2>
            <p>{t("If this email has bookings, a six-digit code was sent. It expires in 10 minutes.")}</p>
            <label>
              {t("Six-digit verification code")}
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                pattern="[0-9]{6}"
                required
                value={code}
              />
            </label>
            <button className="button button-yellow" disabled={verifyingCode} type="submit">
              {verifyingCode ? t("Verifying…") : t("Verify email")}
            </button>
            <div className="my-bookings-auth-actions">
              <button
                className="text-link-button"
                onClick={() => {
                  setStage("email");
                  setCode("");
                  setError("");
                }}
                type="button"
              >
                {t("Change email")}
              </button>
              <button
                className="text-link-button"
                disabled={cooldown > 0 || resendingCode}
                onClick={() => void resendCode()}
                type="button"
              >
                {resendingCode
                  ? t("Sending code…")
                  : cooldown > 0
                    ? `${t("Resend code")} (${cooldown})`
                    : t("Resend code")}
              </button>
            </div>
          </form>
        ) : (
          <section className="my-bookings-content">
            <div className="my-bookings-toolbar">
              <div>
                <span className="booking-label">{t("VERIFIED EMAIL")}</span>
                <strong>{verifiedEmail}</strong>
              </div>
              <div className="my-bookings-toolbar-actions">
                <button
                  className="admin-secondary-button"
                  disabled={loadingBookings}
                  onClick={() => void loadBookings()}
                  type="button"
                >
                  {loadingBookings ? t("Refreshing…") : t("Refresh")}
                </button>
                <button
                  className="admin-secondary-button"
                  disabled={loggingOut}
                  onClick={() => void signOut()}
                  type="button"
                >
                  {loggingOut ? t("Signing out…") : t("Sign out")}
                </button>
              </div>
            </div>

            {loadingBookings ? (
              <section className="flow-card slot-state" role="status">
                {t("Loading your bookings…")}
              </section>
            ) : bookingsError ? (
              <section className="flow-card my-bookings-empty" role="alert">
                <p>{bookingsError}</p>
              </section>
            ) : bookings.length === 0 ? (
              <section className="flow-card my-bookings-empty">
                <h2>{t("No bookings found")}</h2>
                <p>{t("There are no bookings associated with this verified email address.")}</p>
                <Link className="button button-yellow" href="/#services">
                  {t("Browse services")}
                </Link>
              </section>
            ) : (
              <div className="my-bookings-list">
                {bookings.map((booking) => (
                  <article className="flow-card my-booking-card" key={booking.bookingCode}>
                    <div className="my-booking-heading">
                      <div>
                        <span className="booking-label">{t("Booking number")}</span>
                        <strong className="booking-code">{booking.bookingCode}</strong>
                      </div>
                      <span className={`status-pill status-${booking.status.toLowerCase()}`}>
                        {booking.appointmentPassed && booking.status === "CONFIRMED"
                          ? t("Past session")
                          : bookingStatusLabel(booking.status)}
                      </span>
                    </div>
                    <dl className="my-booking-details">
                      <div>
                        <dt>{t("Service")}</dt>
                        <dd>{serviceName(booking.service.slug, booking.service.name)}</dd>
                      </div>
                      <div>
                        <dt>{t("Appointment")}</dt>
                        <dd>{formatSlot(booking.slot.startsAt)}</dd>
                      </div>
                      <div>
                        <dt>{t("Session duration")}</dt>
                        <dd>{booking.service.durationMinutes} {t("minutes")}</dd>
                      </div>
                      <div>
                        <dt>{t("Price")}</dt>
                        <dd>{formatPrice(booking.amount, booking.currency)}</dd>
                      </div>
                      <div>
                        <dt>{t("Payment status")}</dt>
                        <dd>
                          {booking.payment
                            ? `${paymentStatusLabel(booking.payment.status)} · ${providerLabel(booking.payment.provider)}`
                            : t("No payment has been started for this booking.")}
                        </dd>
                      </div>
                      {booking.payment?.refundStatus && (
                        <div>
                          <dt>{t("Refund status")}</dt>
                          <dd>{refundStatusLabel(booking.payment.refundStatus)}</dd>
                        </div>
                      )}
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

                    {booking.canCancel ? (
                      cancelTarget === booking.bookingCode ? (
                        <div className="my-booking-cancel-confirm">
                          <p>{t("Cancel this upcoming booking? The reserved time will become available again.")}</p>
                          <div>
                            <button
                              className="text-link-button"
                              onClick={() => setCancelTarget("")}
                              type="button"
                            >
                              {t("Keep booking")}
                            </button>
                            <button
                              className="cancel-confirm-button"
                              disabled={cancelBusy === booking.bookingCode}
                              onClick={() => void cancelBooking(booking.bookingCode)}
                              type="button"
                            >
                              {cancelBusy === booking.bookingCode
                                ? t("Cancelling…")
                                : t("Confirm cancellation")}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          className="cancel-booking"
                          onClick={() => setCancelTarget(booking.bookingCode)}
                          type="button"
                        >
                          {t("Cancel booking")}
                        </button>
                      )
                    ) : booking.status === "CONFIRMED" ? (
                      <p className="my-booking-policy">{t("Confirmed bookings are read-only here. Online cancellation and refunds are not currently available.")}</p>
                    ) : booking.payment?.status === "PROCESSING" ||
                      booking.payment?.status === "INITIATED" ? (
                      <p className="my-booking-policy">{t("A payment is processing. Cancellation is disabled until payment reaches a final state.")}</p>
                    ) : booking.appointmentStarted ? (
                      <p className="my-booking-policy">{t("This appointment has already started and can no longer be changed.")}</p>
                    ) : booking.status === "EXPIRED" ? (
                      <p className="my-booking-policy">{t("This booking expired before payment was completed.")}</p>
                    ) : booking.status === "CANCELLED" ? (
                      <p className="my-booking-policy">{t("This booking was cancelled.")}</p>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </section>
    </main>
  );
}

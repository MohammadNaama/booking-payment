"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { FlowSteps } from "./flow-steps";
import { t } from "@quickbook/translations";
import {
  bookingStatusLabel,
  formatPrice,
  formatSlot,
  formatSlotDay,
  formatSlotTime,
  getSlotDayParts,
  getServiceSlots,
  paymentStatusLabel,
  providerLabel,
  requestApi,
  serviceName,
  slotDayKey,
  type AvailabilitySlot,
  type Booking,
  type Payment,
  type PaymentProviderName,
  type PaymentProviderOptions,
  type Service,
} from "../_lib/quickbook";

const DATES_PER_PAGE = 5;

type MockPaymentOutcome =
  | "SUCCESS"
  | "FAILURE"
  | "REFUSED"
  | "DELAYED"
  | "TIMEOUT";

type BookingModalProps = {
  service: Service;
  initialSlotId?: string;
  initialBooking?: Booking;
  initialPayment?: Payment;
  paypalToken?: string | null;
  paymentCancelled?: boolean;
  onClose: () => void;
};

type ModalStep = "slot" | "details" | "created" | "payment";

export function BookingModal({
  service,
  initialSlotId,
  initialBooking,
  initialPayment,
  paypalToken,
  paymentCancelled = false,
  onClose,
}: BookingModalProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  const submittingRef = useRef(false);
  const captureRequestedRef = useRef(false);
  const [step, setStep] = useState<ModalStep>(
    initialBooking ? "payment" : "slot",
  );
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedDateKey, setSelectedDateKey] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [dateOffset, setDateOffset] = useState(0);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerMessage, setCustomerMessage] = useState("");
  const [createdBooking, setCreatedBooking] = useState<Booking | null>(
    initialBooking ?? null,
  );
  const [payment, setPayment] = useState<Payment | null>(
    initialPayment ?? null,
  );
  const [paymentOptions, setPaymentOptions] =
    useState<PaymentProviderOptions | null>(null);
  const [selectedProvider, setSelectedProvider] =
    useState<PaymentProviderName>(initialPayment?.provider ?? "MOCK");
  const [mockOutcome, setMockOutcome] =
    useState<MockPaymentOutcome>("SUCCESS");
  const [startingPayment, setStartingPayment] = useState(false);
  const [simulatingPayment, setSimulatingPayment] = useState(false);
  const [providerCancelled, setProviderCancelled] = useState(paymentCancelled);
  const idempotencyKeyRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!submittingRef.current) {
          onCloseRef.current();
        }
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const focusableElements =
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
      if (!focusableElements?.length) {
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (step === "details") {
      nameInputRef.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    let active = true;

    async function loadSlots() {
      if (initialBooking) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");

      try {
        const availableSlots = await getServiceSlots(service.id);
        if (!active) {
          return;
        }

        setSlots(availableSlots);
        const requestedSlotIndex = initialSlotId
          ? availableSlots.findIndex((slot) => slot.id === initialSlotId)
          : -1;
        if (requestedSlotIndex >= 0) {
          const requestedSlot = availableSlots[requestedSlotIndex];
          const requestedDateKey = slotDayKey(requestedSlot.startsAt);
          const dateKeys = Array.from(
            new Set(availableSlots.map((slot) => slotDayKey(slot.startsAt))),
          );
          const requestedDateIndex = dateKeys.indexOf(requestedDateKey);
          setSelectedDateKey(requestedDateKey);
          setSelectedSlotId(requestedSlot.id);
          setDateOffset(
            Math.floor(requestedDateIndex / DATES_PER_PAGE) * DATES_PER_PAGE,
          );
          setStep("details");
        } else {
          setSelectedDateKey(
            availableSlots[0] ? slotDayKey(availableSlots[0].startsAt) : "",
          );
          setSelectedSlotId("");
          setDateOffset(0);
          if (initialSlotId) {
            setError(t("This time is no longer available. Choose another time."));
          }
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : t("Unable to load available times"),
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadSlots();
    return () => {
      active = false;
    };
  }, [initialBooking, initialSlotId, service.id]);

  useEffect(() => {
    if (!createdBooking) {
      return;
    }

    const bookingCode = createdBooking.bookingCode;
    let active = true;
    async function loadPaymentDetails() {
      try {
        const [options, latestPayment] = await Promise.all([
          requestApi<PaymentProviderOptions>("/api/v1/payments/providers"),
          requestApi<Payment | null>(
            `/api/v1/payments/by-booking/${encodeURIComponent(bookingCode)}`,
          ),
        ]);
        if (!active) {
          return;
        }

        setPaymentOptions(options);
        setSelectedProvider(
          latestPayment?.provider ?? initialPayment?.provider ?? options.defaultProvider,
        );
        if (latestPayment) {
          setPayment(latestPayment);
        }

        if (
          initialPayment?.provider === "PAYPAL" &&
          initialPayment.status === "PROCESSING" &&
          paypalToken &&
          !paymentCancelled &&
          !captureRequestedRef.current
        ) {
          captureRequestedRef.current = true;
          const capturedPayment = await requestApi<Payment>(
            `/api/v1/payments/${encodeURIComponent(initialPayment.id)}/capture`,
            { method: "POST", body: "{}" },
          );
          if (active) {
            setPayment(capturedPayment);
          }
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : t("Could not load payment details."),
          );
        }
      }
    }

    void loadPaymentDetails();
    return () => {
      active = false;
    };
  }, [
    createdBooking,
    initialPayment,
    paymentCancelled,
    paypalToken,
  ]);

  const watchedPaymentId = payment?.id;
  const watchedPaymentStatus = payment?.status;
  const watchedBookingCode = createdBooking?.bookingCode;

  useEffect(() => {
    if (step !== "payment" || watchedPaymentStatus !== "PROCESSING" || !watchedPaymentId) {
      return;
    }

    const paymentId = watchedPaymentId;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;

    async function refreshPayment() {
      try {
        const updatedPayment = await requestApi<Payment>(
          `/api/v1/payments/${encodeURIComponent(paymentId)}`,
        );
        if (!active) {
          return;
        }

        setPayment(updatedPayment);
        if (updatedPayment.status === "SUCCEEDED" && watchedBookingCode) {
          const updatedBooking = await requestApi<Booking>(
            `/api/v1/bookings/${encodeURIComponent(watchedBookingCode)}`,
          );
          if (active) {
            setCreatedBooking(updatedBooking);
          }
        }

        if (updatedPayment.status === "PROCESSING" && attempts < 60) {
          attempts += 1;
          timer = setTimeout(() => void refreshPayment(), 2000);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : t("Could not read payment status."),
          );
        }
      }
    }

    void refreshPayment();
    return () => {
      active = false;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [step, watchedBookingCode, watchedPaymentId, watchedPaymentStatus]);

  const dateKeys = Array.from(
    new Set(slots.map((slot) => slotDayKey(slot.startsAt))),
  );
  const visibleDateKeys = dateKeys.slice(
    dateOffset,
    dateOffset + DATES_PER_PAGE,
  );
  const slotsForSelectedDate = slots.filter(
    (slot) => slotDayKey(slot.startsAt) === selectedDateKey,
  );
  const selectedSlot = slots.find((slot) => slot.id === selectedSlotId) ?? null;

  function changeDatePage(direction: -1 | 1) {
    const nextOffset = Math.max(
      0,
      Math.min(
        dateOffset + direction * DATES_PER_PAGE,
        Math.floor(Math.max(0, dateKeys.length - 1) / DATES_PER_PAGE) *
          DATES_PER_PAGE,
      ),
    );
    setDateOffset(nextOffset);
    setSelectedDateKey(dateKeys[nextOffset] ?? "");
    setSelectedSlotId("");
  }

  async function createBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSlot) {
      setError(t("This time is no longer available. Choose another time."));
      setStep("slot");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const booking = await requestApi<Booking>("/api/v1/bookings", {
        method: "POST",
        body: JSON.stringify({
          availabilitySlotId: selectedSlot.id,
          customerName,
          customerEmail,
          customerMessage,
        }),
      });
      setCreatedBooking(booking);
      setStep("created");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not create the booking."),
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function startPayment() {
    if (
      !createdBooking ||
      createdBooking.status !== "PENDING_PAYMENT" ||
      payment?.status === "PROCESSING" ||
      payment?.status === "INITIATED"
    ) {
      return;
    }

    setStartingPayment(true);
    setProviderCancelled(false);
    setError("");
    try {
      idempotencyKeyRef.current ??= crypto.randomUUID();
      const result = await requestApi<Payment>("/api/v1/payments", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKeyRef.current },
        body: JSON.stringify({
          bookingCode: createdBooking.bookingCode,
          provider: selectedProvider,
          ...(selectedProvider === "MOCK" ? { outcome: mockOutcome } : {}),
        }),
      });
      setPayment(result);
      if (result.status !== "PROCESSING" && result.status !== "INITIATED") {
        idempotencyKeyRef.current = null;
      }

      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }

      if (result.status === "SUCCEEDED") {
        const confirmedBooking = await requestApi<Booking>(
          `/api/v1/bookings/${encodeURIComponent(createdBooking.bookingCode)}`,
        );
        setCreatedBooking(confirmedBooking);
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not start the payment."),
      );
    } finally {
      setStartingPayment(false);
    }
  }

  async function simulatePaymentCompletion() {
    if (!payment?.providerReference || payment.provider !== "MOCK") {
      return;
    }

    setSimulatingPayment(true);
    setError("");
    try {
      const updatedPayment = await requestApi<Payment>(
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
      setPayment(updatedPayment);
      idempotencyKeyRef.current = null;
      if (createdBooking) {
        const updatedBooking = await requestApi<Booking>(
          `/api/v1/bookings/${encodeURIComponent(createdBooking.bookingCode)}`,
        );
        setCreatedBooking(updatedBooking);
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not record the simulation result."),
      );
    } finally {
      setSimulatingPayment(false);
    }
  }

  return (
    <div className="booking-modal-overlay" role="presentation">
      <section
        aria-busy={loading || submitting || startingPayment || simulatingPayment}
        aria-labelledby="booking-modal-title"
        aria-modal="true"
        className="booking-modal-dialog"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <div className="booking-modal-header">
          <div className="booking-modal-brand">
            <span>{t("QuickBook booking")}</span>
            <strong>{serviceName(service.slug, service.name)}</strong>
          </div>
          <button
            aria-label={t("Close booking dialog")}
            className="booking-modal-close"
            disabled={submitting}
            onClick={() => onCloseRef.current()}
            ref={closeButtonRef}
            type="button"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <FlowSteps
          current={
            step === "slot"
              ? 2
              : step === "payment"
                ? 4
                : 3
          }
        />

        <div
          aria-live="polite"
          className={`booking-modal-page booking-modal-page-${step}`}
          key={step}
        >
          {step === "slot" && (
            <>
              <div className="booking-modal-heading">
                <p className="section-kicker">{t("Step 2")} / {t("Time")}</p>
                <h2 id="booking-modal-title">{t("Choose a time")}</h2>
                <p>{t("Select one available time. You can review the booking before confirming it.")}</p>
              </div>

              <div className="selection-summary service-summary booking-modal-summary">
                <div>
                  <span className="booking-label">{t("Selected service")}</span>
                  <h3>{serviceName(service.slug, service.name)}</h3>
                  <p>{service.durationMinutes} {t("minutes")}</p>
                </div>
                <strong>{formatPrice(service.price, service.currency)}</strong>
              </div>

              {loading ? (
                <div className="slot-state" role="status">{t("Finding available times…")}</div>
              ) : (
                <>
                  {error && <p className="form-error" role="alert">{error}</p>}
                  {slots.length === 0 ? (
                    <div className="slot-state">
                      {t("There are no available times for this service right now.")}
                    </div>
                  ) : (
                    <>
                      <div className="calendar-heading">
                        <span>{t("Choose a day")}</span>
                        <span className="availability-dot">● {t("Available")}</span>
                      </div>
                      <div className="date-picker">
                        <button
                          aria-label={t("Previous days")}
                          className="date-page-button"
                          disabled={dateOffset === 0}
                          onClick={() => changeDatePage(-1)}
                          type="button"
                        >
                          ›
                        </button>
                        <ul aria-label={t("Available days")} className="date-options">
                          {visibleDateKeys.map((dayKey) => {
                            const firstSlot = slots.find(
                              (slot) => slotDayKey(slot.startsAt) === dayKey,
                            );
                            if (!firstSlot) {
                              return null;
                            }
                            const dayParts = getSlotDayParts(firstSlot.startsAt);

                            return (
                              <li key={dayKey}>
                                <button
                                  aria-label={formatSlotDay(firstSlot.startsAt)}
                                  aria-pressed={selectedDateKey === dayKey}
                                  className={`date-option${selectedDateKey === dayKey ? " is-selected" : ""}`}
                                  onClick={() => {
                                    setSelectedDateKey(dayKey);
                                    setSelectedSlotId("");
                                  }}
                                  type="button"
                                >
                                  <span>{dayParts.weekday}</span>
                                  <strong>{dayParts.day}</strong>
                                  {selectedDateKey === dayKey && (
                                    <span aria-hidden="true">✓</span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                        <button
                          aria-label={t("Next days")}
                          className="date-page-button"
                          disabled={dateOffset + DATES_PER_PAGE >= dateKeys.length}
                          onClick={() => changeDatePage(1)}
                          type="button"
                        >
                          ‹
                        </button>
                      </div>

                      <p className="slot-heading time-choice-heading">
                        {t("Choose a suitable time")}
                      </p>
                      {slotsForSelectedDate[0] && (
                        <p className="selected-date-label">
                          {formatSlotDay(slotsForSelectedDate[0].startsAt)}
                        </p>
                      )}
                      <ul className="time-choice-grid">
                        {slotsForSelectedDate.map((slot) => (
                          <li key={slot.id}>
                            <button
                              aria-pressed={selectedSlotId === slot.id}
                              className={`time-option${selectedSlotId === slot.id ? " is-selected" : ""}`}
                              onClick={() => setSelectedSlotId(slot.id)}
                              type="button"
                            >
                              <span>{formatSlotTime(slot.startsAt)}</span>
                              <span aria-hidden="true" className="slot-check">
                                {selectedSlotId === slot.id ? "✓" : "+"}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}

              <div className="flow-actions booking-modal-actions">
                <button
                  className="text-link-button"
                  onClick={() => onCloseRef.current()}
                  type="button"
                >
                  {t("Change service")}
                </button>
                <button
                  className="button button-yellow"
                  disabled={!selectedSlot || loading}
                  onClick={() => {
                    setError("");
                    setStep("details");
                  }}
                  type="button"
                >
                  {t("Continue to booking details")} <span aria-hidden="true">↗</span>
                </button>
              </div>
            </>
          )}

          {step === "details" && (
            <>
              <div className="booking-modal-heading">
                <p className="section-kicker">{t("Step 3")} / {t("Confirmation")}</p>
                <h2 id="booking-modal-title">{t("Review the details")}</h2>
                <p>{t("Enter your contact details only. Do not enter any payment information.")}</p>
              </div>

              {selectedSlot ? (
                <form className="booking-form booking-modal-form" onSubmit={createBooking}>
                  <div className="selection-summary service-summary booking-modal-summary">
                    <div>
                      <span className="booking-label">{t("Booking summary")}</span>
                      <h3>{serviceName(service.slug, service.name)}</h3>
                      <p>{formatSlot(selectedSlot.startsAt)}</p>
                      <p>{service.durationMinutes} {t("minutes")}</p>
                    </div>
                    <strong>{formatPrice(service.price, service.currency)}</strong>
                  </div>
                  <label>
                    {t("Name")}
                    <input
                      autoComplete="name"
                      maxLength={100}
                      onChange={(event) => setCustomerName(event.target.value)}
                      placeholder={t("How should we address you?")}
                      ref={nameInputRef}
                      required
                      value={customerName}
                    />
                  </label>
                  <label>
                    {t("Email address")}
                    <input
                      autoComplete="email"
                      maxLength={254}
                      onChange={(event) => setCustomerEmail(event.target.value)}
                      placeholder="name@example.com"
                      required
                      type="email"
                      value={customerEmail}
                    />
                  </label>
                  <label>
                    {t("What would you like to discuss?")}{" "}
                    <span className="optional">({t("optional")})</span>
                    <textarea
                      maxLength={1000}
                      onChange={(event) => setCustomerMessage(event.target.value)}
                      placeholder={t("A sentence or two will help us prepare.")}
                      rows={2}
                      value={customerMessage}
                    />
                  </label>
                  {error && <p className="form-error" role="alert">{error}</p>}
                  <div className="flow-actions booking-modal-actions">
                    <button
                      className="text-link-button"
                      onClick={() => setStep("slot")}
                      type="button"
                    >
                      {t("Change time")}
                    </button>
                    <button
                      className="button button-yellow"
                      disabled={submitting}
                      type="submit"
                    >
                      {submitting ? t("Confirming your booking…") : t("Confirm booking")}
                      <span aria-hidden="true">↗</span>
                    </button>
                  </div>
                  <p className="demo-disclaimer">
                    {t("Your booking will be marked as awaiting payment. You can check its status or cancel it later.")}
                  </p>
                </form>
              ) : (
                <div className="state-panel">
                  <p className="form-error" role="alert">
                    {t("This time is no longer available. Choose another time.")}
                  </p>
                  <button
                    className="button button-yellow"
                    onClick={() => setStep("slot")}
                    type="button"
                  >
                    {t("Choose another time")}
                  </button>
                </div>
              )}
            </>
          )}

          {step === "created" && createdBooking && (
            <div className="booking-modal-created">
              <span className="booking-modal-success-icon" aria-hidden="true">✓</span>
              <p className="section-kicker">{t("Booking created")}</p>
              <h2 id="booking-modal-title">{t("Booking details")}</h2>
              <p>{t("Your booking has been saved. Review the details below, then continue to test payment in this dialog.")}</p>
              <div className="booking-code-panel">
                <span>{t("Booking number")}</span>
                <strong className="booking-code">{createdBooking.bookingCode}</strong>
              </div>
              <dl className="booking-detail-list booking-modal-detail-list">
                <div>
                  <dt>{t("Service")}</dt>
                  <dd>{serviceName(service.slug, service.name)}</dd>
                </div>
                <div>
                  <dt>{t("Name")}</dt>
                  <dd>{customerName}</dd>
                </div>
                <div>
                  <dt>{t("Email address")}</dt>
                  <dd>{customerEmail}</dd>
                </div>
                <div>
                  <dt>{t("Time")}</dt>
                  <dd>{formatSlot(createdBooking.slot.startsAt)}</dd>
                </div>
                <div>
                  <dt>{t("Session duration")}</dt>
                  <dd>{service.durationMinutes} {t("minutes")}</dd>
                </div>
                <div>
                  <dt>{t("Booking status")}</dt>
                  <dd>{bookingStatusLabel(createdBooking.status)}</dd>
                </div>
                <div>
                  <dt>{t("Price")}</dt>
                  <dd>{formatPrice(createdBooking.amount, createdBooking.currency)}</dd>
                </div>
                {createdBooking.expiresAt && (
                  <div>
                    <dt>{t("Complete booking by")}</dt>
                    <dd>
                      {new Intl.DateTimeFormat("ar-AE", {
                        timeZone: "Asia/Dubai",
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(createdBooking.expiresAt))}
                    </dd>
                  </div>
                )}
              </dl>
              <button
                className="button button-yellow"
                onClick={() => {
                  setError("");
                  setStep("payment");
                }}
                type="button"
              >
                {t("Continue to payment")} <span aria-hidden="true">↗</span>
              </button>
            </div>
          )}

          {step === "payment" && createdBooking && (
            <div className="booking-modal-payment">
              <div className="booking-modal-heading">
                <p className="section-kicker">{t("Step 4")} / {t("Payment")}</p>
                <h2 id="booking-modal-title">{t("Test payment")}</h2>
                <p>{t("Choose a test payment provider. The server confirms payment status; no real transactions are made.")}</p>
              </div>

              <div className="selection-summary service-summary booking-modal-summary">
                <div>
                  <span className="booking-label">{t("Booking")} · {bookingStatusLabel(createdBooking.status)}</span>
                  <h3>{serviceName(service.slug, service.name)}</h3>
                  <p>{formatSlot(createdBooking.slot.startsAt)}</p>
                  <p className="booking-code">{createdBooking.bookingCode}</p>
                </div>
                <strong>{formatPrice(createdBooking.amount, createdBooking.currency)}</strong>
              </div>

              {createdBooking.status === "CONFIRMED" ||
              payment?.status === "SUCCEEDED" ? (
                <div className="payment-status booking-modal-payment-status" role="status">
                  <span className="booking-label">{t("Payment status")}</span>
                  <strong>{paymentStatusLabel("SUCCEEDED")}</strong>
                  <span>{t("Your booking is confirmed. Keep the booking number for your records.")}</span>
                </div>
              ) : payment?.status === "PROCESSING" ||
                payment?.status === "INITIATED" ? (
                <div className="payment-status booking-modal-payment-status" aria-live="polite">
                  <span className="booking-label">{t("Payment status")}</span>
                  <strong>{paymentStatusLabel(payment.status)}</strong>
                  <span>{providerLabel(payment.provider)}</span>
                  <p className="pending-note">
                    {providerCancelled
                      ? t("The provider checkout was cancelled. You can continue the test checkout from here.")
                      : t("Returning from a payment provider does not confirm success. Waiting for server confirmation.")}
                  </p>
                  {payment.provider === "MOCK" && (
                    <button
                      className="admin-secondary-button"
                      disabled={simulatingPayment}
                      onClick={() => void simulatePaymentCompletion()}
                      type="button"
                    >
                      {simulatingPayment
                        ? t("Recording the event…")
                        : t("Simulate webhook delivery")}
                    </button>
                  )}
                  {payment.checkoutUrl && (
                    <button
                      className="button button-yellow"
                      onClick={() => {
                        setProviderCancelled(false);
                        window.location.assign(payment.checkoutUrl!);
                      }}
                      type="button"
                    >
                      {t("Continue secure test checkout")}
                    </button>
                  )}
                </div>
              ) : createdBooking.status !== "PENDING_PAYMENT" ? (
                <div className="payment-status booking-modal-payment-status" role="status">
                  <strong>{bookingStatusLabel(createdBooking.status)}</strong>
                  <span>{t("A new payment cannot be started for this booking.")}</span>
                </div>
              ) : (
                <>
                  <div className="payment-controls booking-modal-payment-controls">
                    <label>
                      {t("Test payment method")}
                      <select
                        onChange={(event) => {
                          setSelectedProvider(
                            event.target.value as PaymentProviderName,
                          );
                          idempotencyKeyRef.current = null;
                        }}
                        value={selectedProvider}
                      >
                        {(paymentOptions?.providers ?? ["MOCK"]).map((provider) => (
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
                            setMockOutcome(event.target.value as MockPaymentOutcome);
                            idempotencyKeyRef.current = null;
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
                  <div className="flow-actions booking-modal-actions">
                    <button
                      className="text-link-button"
                      onClick={() => {
                        setError("");
                        setStep("created");
                      }}
                      type="button"
                    >
                      {t("Back to booking details")}
                    </button>
                    <button
                      className="button button-yellow"
                      disabled={startingPayment || !paymentOptions?.providers.length}
                      onClick={() => void startPayment()}
                      type="button"
                    >
                      {startingPayment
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
              {error && (payment?.status === "PROCESSING" || payment?.status === "INITIATED") && (
                <p className="form-error" role="alert">{error}</p>
              )}
              <p className="demo-disclaimer">
                {t("QuickBook is for education. No real payments are made.")}
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

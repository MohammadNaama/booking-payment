"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { FlowSteps } from "./flow-steps";
import { t } from "@quickbook/translations";
import {
  formatPrice,
  formatSlot,
  formatSlotDay,
  formatSlotTime,
  getSlotDayParts,
  getServiceSlots,
  requestApi,
  serviceName,
  slotDayKey,
  type AvailabilitySlot,
  type Booking,
  type Service,
} from "../_lib/quickbook";

const DATES_PER_PAGE = 5;

type BookingModalProps = {
  service: Service;
  initialSlotId?: string;
  onClose: () => void;
  onBookingCreated: () => void;
};

type ModalStep = "slot" | "details" | "created";

export function BookingModal({
  service,
  initialSlotId,
  onClose,
  onBookingCreated,
}: BookingModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  const submittingRef = useRef(false);
  const [step, setStep] = useState<ModalStep>("slot");
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedDateKey, setSelectedDateKey] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [dateOffset, setDateOffset] = useState(0);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerMessage, setCustomerMessage] = useState("");
  const [createdBooking, setCreatedBooking] = useState<Booking | null>(null);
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
  }, [initialSlotId, service.id]);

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

  function continueToBooking() {
    if (!createdBooking) {
      return;
    }
    onBookingCreated();
    router.push(`/booking/${encodeURIComponent(createdBooking.bookingCode)}`);
  }

  return (
    <div className="booking-modal-overlay" role="presentation">
      <section
        aria-busy={loading || submitting}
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

        <FlowSteps current={step === "slot" ? 2 : 3} />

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
              <h2 id="booking-modal-title">{t("Your booking is ready")}</h2>
              <p>{t("Your booking is awaiting payment. Continue to review its details and choose a test payment method.")}</p>
              <div className="booking-code-panel">
                <span>{t("Booking number")}</span>
                <strong className="booking-code">{createdBooking.bookingCode}</strong>
              </div>
              <button
                className="button button-yellow"
                onClick={continueToBooking}
                type="button"
              >
                {t("View booking details")} <span aria-hidden="true">↗</span>
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

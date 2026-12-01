"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { FlowSteps } from "../../_components/flow-steps";
import { SiteHeader } from "../../_components/site-header";
import { t } from "@quickbook/translations";
import {
  formatPrice,
  formatSlotDay,
  formatSlotTime,
  getSlotDayParts,
  getService,
  getServiceSlots,
  slotDayKey,
  type AvailabilitySlot,
  type Service,
} from "../../_lib/quickbook";

const DATES_PER_PAGE = 5;

function ChooseSlotContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const serviceId = searchParams.get("serviceId");
  const [service, setService] = useState<Service | null>(null);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedDateKey, setSelectedDateKey] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [dateOffset, setDateOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadSelection() {
      if (!serviceId) {
        setLoading(false);
        return;
      }

      try {
        const [selectedService, availableSlots] = await Promise.all([
          getService(serviceId),
          getServiceSlots(serviceId),
        ]);
        if (active) {
          setService(selectedService);
          setError("");
          setSlots(availableSlots);
          setSelectedDateKey(
            availableSlots[0] ? slotDayKey(availableSlots[0].startsAt) : "",
          );
          setSelectedSlotId("");
          setDateOffset(0);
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

    void loadSelection();
    return () => {
      active = false;
    };
  }, [serviceId]);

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

  function continueToConfirmation() {
    if (!serviceId || !selectedSlotId) {
      return;
    }
    router.push(
      `/booking/confirm?serviceId=${encodeURIComponent(serviceId)}&slotId=${encodeURIComponent(selectedSlotId)}`,
    );
  }

  return (
    <main>
      <SiteHeader />
      <section className="flow-page">
        <FlowSteps current={2} />
        <div className="flow-heading">
          <p className="section-kicker">{t("Step 2")} / {t("Time")}</p>
          <h1>{t("Choose a time")}<br /><span>{t("that works for you")}</span></h1>
          <p>{t("Select one available time. You can review the booking before confirming it.")}</p>
        </div>

        {!serviceId ? (
          <div className="flow-card state-panel">
            {t("Choose a service first to see available times.")}
            <Link className="button button-yellow" href="/">{t("Browse services")}</Link>
          </div>
        ) : (
          <section className="flow-card">
            {loading ? (
              <div className="slot-state" role="status">{t("Finding available times…")}</div>
            ) : error ? (
              <p className="form-error" role="alert">{error}</p>
            ) : !service ? (
              <p className="form-error" role="alert">{t("The requested service is unavailable.")}</p>
            ) : (
              <>
                <div className="selection-summary service-summary">
                  <div>
                    <span className="booking-label">{t("Selected service")}</span>
                    <h2>{t(service.slug)}</h2>
                    <p>{service.durationMinutes} {t("minutes")}</p>
                  </div>
                  <strong>{formatPrice(service.price, service.currency)}</strong>
                </div>
                <div className="calendar-heading">
                  <span>{t("Choose a day")}</span>
                  <span className="availability-dot">● {t("Available")}</span>
                </div>
                {slots.length === 0 ? (
                  <div className="slot-state">
                    {t("There are no available times for this service right now.")}
                  </div>
                ) : (
                  <>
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
                      <ul
                        aria-label={t("Available days")}
                        className="date-options"
                      >
                        {visibleDateKeys.map((dayKey) => {
                          const firstSlot = slots.find(
                            (item) => slotDayKey(item.startsAt) === dayKey,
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
                    <p className="slot-heading time-choice-heading">{t("Choose a suitable time")}</p>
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
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className="flow-actions">
                  <Link className="text-link" href="/">{t("Change service")}</Link>
                  <button
                    className="button button-yellow"
                    disabled={!selectedSlotId}
                    onClick={continueToConfirmation}
                    type="button"
                  >
                    {t("Continue to booking details")} <span aria-hidden="true">↗</span>
                  </button>
                </div>
              </>
            )}
          </section>
        )}
        <p className="demo-disclaimer">
          {t("Your booking will only be created after you review your contact details in the next step.")}
        </p>
      </section>
    </main>
  );
}

export default function ChooseSlotPage() {
  return (
    <Suspense fallback={<main className="flow-page"><p>{t("Loading available times…")}</p></main>}>
      <ChooseSlotContent />
    </Suspense>
  );
}

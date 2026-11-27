"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { FlowSteps } from "../../_components/flow-steps";
import { SiteHeader } from "../../_components/site-header";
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
              : "تعذّر تحميل المواعيد",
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
          <p className="section-kicker">الخطوة الثانية / الموعد</p>
          <h1>اختر وقتًا<br /><span>يناسبك</span></h1>
          <p>حدد موعدًا واحدًا للمتابعة، وستراجع تفاصيل الحجز قبل تثبيته</p>
        </div>

        {!serviceId ? (
          <div className="flow-card state-panel">
            اختر خدمة أولًا لعرض المواعيد المتاحة
            <Link className="button button-yellow" href="/">عرض الخدمات</Link>
          </div>
        ) : (
          <section className="flow-card">
            {loading ? (
              <div className="slot-state" role="status">نبحث عن أوقات مناسبة…</div>
            ) : error ? (
              <p className="form-error" role="alert">{error}</p>
            ) : !service ? (
              <p className="form-error" role="alert">الخدمة المطلوبة غير متاحة</p>
            ) : (
              <>
                <div className="selection-summary service-summary">
                  <div>
                    <span className="booking-label">الخدمة المختارة</span>
                    <h2>{service.name}</h2>
                    <p>{service.durationMinutes} دقيقة</p>
                  </div>
                  <strong>{formatPrice(service.price, service.currency)}</strong>
                </div>
                <div className="calendar-heading">
                  <span>اختر اليوم</span>
                  <span className="availability-dot">● متاح</span>
                </div>
                {slots.length === 0 ? (
                  <div className="slot-state">
                    لا توجد مواعيد متاحة لهذه الخدمة حاليًا
                  </div>
                ) : (
                  <>
                    <div className="date-picker">
                      <button
                        aria-label="الأيام السابقة"
                        className="date-page-button"
                        disabled={dateOffset === 0}
                        onClick={() => changeDatePage(-1)}
                        type="button"
                      >
                        ›
                      </button>
                      <ul
                        aria-label="الأيام المتاحة"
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
                        aria-label="الأيام التالية"
                        className="date-page-button"
                        disabled={dateOffset + DATES_PER_PAGE >= dateKeys.length}
                        onClick={() => changeDatePage(1)}
                        type="button"
                      >
                        ‹
                      </button>
                    </div>
                    <p className="slot-heading time-choice-heading">اختر الوقت المناسب</p>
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
                  <Link className="text-link" href="/">تغيير الخدمة</Link>
                  <button
                    className="button button-yellow"
                    disabled={!selectedSlotId}
                    onClick={continueToConfirmation}
                    type="button"
                  >
                    متابعة تفاصيل الحجز <span aria-hidden="true">↗</span>
                  </button>
                </div>
              </>
            )}
          </section>
        )}
        <p className="demo-disclaimer">
          لن يتم إنشاء الحجز إلا بعد مراجعة بيانات التواصل في الخطوة التالية
        </p>
      </section>
    </main>
  );
}

export default function ChooseSlotPage() {
  return (
    <Suspense fallback={<main className="flow-page"><p>جارٍ تحميل المواعيد…</p></main>}>
      <ChooseSlotContent />
    </Suspense>
  );
}

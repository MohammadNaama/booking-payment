"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { FlowSteps } from "../../_components/flow-steps";
import { SiteHeader } from "../../_components/site-header";
import {
  formatPrice,
  formatSlot,
  getService,
  getServiceSlots,
  requestApi,
  type AvailabilitySlot,
  type Booking,
  type Service,
} from "../../_lib/quickbook";

function ConfirmBookingContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const serviceId = searchParams.get("serviceId");
  const slotId = searchParams.get("slotId");
  const [service, setService] = useState<Service | null>(null);
  const [slot, setSlot] = useState<AvailabilitySlot | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerMessage, setCustomerMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadSelection() {
      if (!serviceId || !slotId) {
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
          setSlot(availableSlots.find((item) => item.id === slotId) ?? null);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "تعذّر التحقق من تفاصيل الموعد",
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
  }, [serviceId, slotId]);

  async function confirmBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!slot) {
      setError("لم يعد هذا الموعد متاحًا، اختر موعدًا آخر");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const booking = await requestApi<Booking>("/api/v1/bookings", {
        method: "POST",
        body: JSON.stringify({
          availabilitySlotId: slot.id,
          customerName,
          customerEmail,
          customerMessage,
        }),
      });
      router.push(`/booking/${encodeURIComponent(booking.bookingCode)}`);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "تعذّر إنشاء الحجز",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const backHref = serviceId
    ? `/booking/new?serviceId=${encodeURIComponent(serviceId)}`
    : "/";

  return (
    <main>
      <SiteHeader />
      <section className="flow-page">
        <FlowSteps current={3} />
        <div className="flow-heading">
          <p className="section-kicker">الخطوة الثالثة / التأكيد</p>
          <h1>راجع التفاصيل<br /><span>قبل تثبيت الحجز</span></h1>
          <p>أدخل بيانات التواصل فقط، ولا تُدخل أي معلومات دفع</p>
        </div>

        {loading ? (
          <div className="flow-card slot-state" role="status">نتحقق من الموعد المختار…</div>
        ) : !serviceId || !slotId ? (
          <div className="flow-card state-panel">
            لم يتم اختيار خدمة وموعد
            <Link className="button button-yellow" href="/">ابدأ من الخدمات</Link>
          </div>
        ) : !service || !slot ? (
          <div className="flow-card state-panel">
            <p className="form-error" role="alert">
              {error || "لم يعد الموعد متاحًا، اختر موعدًا آخر"}
            </p>
            <Link className="button button-yellow" href={backHref}>
              اختيار موعد آخر
            </Link>
          </div>
        ) : (
          <form className="flow-card booking-form" onSubmit={confirmBooking}>
            <div className="selection-summary service-summary">
              <div>
                <span className="booking-label">ملخص الحجز</span>
                <h2>{service.name}</h2>
                <p>{formatSlot(slot.startsAt)}</p>
                <p>{service.durationMinutes} دقيقة</p>
              </div>
              <strong>{formatPrice(service.price, service.currency)}</strong>
            </div>
            <label>
              الاسم
              <input
                autoComplete="name"
                maxLength={100}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="كيف نناديك؟"
                required
                value={customerName}
              />
            </label>
            <label>
              البريد الإلكتروني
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
              ما الذي تود مناقشته؟ <span className="optional">(اختياري)</span>
              <textarea
                maxLength={1000}
                onChange={(event) => setCustomerMessage(event.target.value)}
                placeholder="سطر أو سطران يساعداننا على الاستعداد"
                rows={3}
                value={customerMessage}
              />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="flow-actions">
              <Link className="text-link" href={backHref}>تغيير الموعد</Link>
              <button
                className="button button-yellow"
                disabled={submitting}
                type="submit"
              >
                {submitting ? "جارٍ تثبيت الحجز…" : "تأكيد الحجز"}
                <span aria-hidden="true">↗</span>
              </button>
            </div>
            <p className="demo-disclaimer">
              سيظهر الحجز بحالة انتظار الدفع، ويمكنك متابعة حالته أو إلغاؤه لاحقًا
            </p>
          </form>
        )}
      </section>
    </main>
  );
}

export default function ConfirmBookingPage() {
  return (
    <Suspense fallback={<main className="flow-page"><p>جارٍ تحميل ملخص الحجز…</p></main>}>
      <ConfirmBookingContent />
    </Suspense>
  );
}

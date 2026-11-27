"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { SiteHeader } from "./_components/site-header";
import {
  formatPrice,
  requestApi,
  type Service,
} from "./_lib/quickbook";

export default function Home() {
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    requestApi<Service[]>("/api/v1/services", {
      signal: controller.signal,
    })
      .then(setServices)
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === "AbortError") {
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "تعذّر تحميل الخدمات",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  return (
    <main>
      <SiteHeader />

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="eyebrow-dot" /> استشارات تقنية، على وقتك
          </div>
          <h1>
            لا تؤجل
            <br />
            <span>الخطوة</span> القادمة
          </h1>
          <p className="hero-description">
            فكرة تحتاج رأيًا؟ منتج يحتاج وضوحًا؟
            <br />
            احجز جلسة مركّزة مع خبير تقني، وابدأ من هنا
          </p>
          <div className="hero-actions">
            <a className="button button-yellow" href="#services">
              استكشف الخدمات <span aria-hidden="true">↗</span>
            </a>
            <a className="text-link" href="#how-it-works">
              كيف يعمل الحجز <span>↓</span>
            </a>
          </div>
          <div className="hero-proof">
            <span className="proof-star">✳</span>
            <span>بسيطة، واضحة، ومصممة حولك</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-orbit orbit-outer" />
          <div className="art-orbit orbit-inner" />
          <div className="art-core">
            <span className="core-cross">+</span>
            <span className="core-label">YOUR NEXT<br />GOOD IDEA</span>
            <span className="core-arrow">↗</span>
          </div>
          <span className="art-index">QB / 01</span>
          <span className="art-caption">THOUGHTFUL<br />TECH SESSIONS</span>
          <span className="art-star art-star-one">✳</span>
          <span className="art-star art-star-two">✳</span>
        </div>
        <div className="hero-bottom">
          <span>محادثة واحدة قد تغيّر المسار</span>
          <a href="#services"><span className="scroll-line" /> مرّر للاستكشاف</a>
          <span className="hero-count">01 <i>/</i> 03</span>
        </div>
      </section>

      <section className="promise-strip" aria-label="مزايا الحجز">
        <span><b>01</b> وقتك محفوظ</span>
        <span><b>02</b> سعر واضح قبل الحجز</span>
        <span><b>03</b> تجربة تعليمية بلا دفع حقيقي</span>
      </section>

      <section className="services-section" id="services">
        <div className="section-heading">
          <div>
            <p className="section-kicker">01 / اختر نوع الجلسة</p>
            <h2>كل فكرة لها<br /><span>بداية مناسبة</span></h2>
          </div>
          <p className="section-aside">
            نبدأ بسؤال واضح، وننهي بخطوة عملية
            <br />
            اختر موضوعك، ثم دعنا نرتّب الوقت
          </p>
        </div>

        {loading ? (
          <div className="state-panel" role="status">نحمّل الجلسات المتاحة…</div>
        ) : error ? (
          <div className="state-panel form-error" role="alert">{error}</div>
        ) : services.length === 0 ? (
          <div className="state-panel">
            لا توجد خدمات متاحة الآن. شغّل بيانات QuickBook التعليمية ثم أعد المحاولة
          </div>
        ) : (
          <div className="service-grid">
            {services.map((service, index) => (
              <Link
                className="service-card"
                href={`/booking/new?serviceId=${encodeURIComponent(service.id)}`}
                key={service.id}
              >
                <span className="service-card-top">
                  <span className="service-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="service-arrow">↗</span>
                </span>
                <span className="service-name">{service.name}</span>
                <span className="service-description">
                  {service.description}
                </span>
                <span className="service-card-bottom">
                  <span>{service.durationMinutes} دقيقة</span>
                  <strong>{formatPrice(service.price, service.currency)}</strong>
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="journey-section" id="how-it-works">
        <div>
          <p className="section-kicker">02 / خطوات واضحة</p>
          <h2>من الاختيار<br /><span>إلى التأكيد</span></h2>
        </div>
        <ol className="journey-list">
          <li><span>01</span><p><strong>اختر خدمة وموعدًا</strong>اعرف السعر والوقت قبل المتابعة</p></li>
          <li><span>02</span><p><strong>راجع تفاصيل الحجز</strong>لن نطلب منك معلومات بطاقة هنا</p></li>
          <li><span>03</span><p><strong>جرّب الدفع الافتراضي</strong>Mock محلي أو بيئة Sandbox فقط</p></li>
        </ol>
      </section>

      <footer className="site-footer">
        <Link className="brand" href="/" aria-label="QuickBook الصفحة الرئيسية">
          <Image
            src="/icon.png"
            alt="QuickBook"
            width={40}
            height={40}
            className="brand-icon"
          />
          <span className="brand-copy">
            <strong>QUICKBOOK</strong>
            <small>جلسة. فكرة. خطوة</small>
          </span>
        </Link>
        <span>تعلّم الحجز خطوة بخطوة — لا مدفوعات حقيقية</span>
        <a href="#services">استكشف الخدمات <span>↗</span></a>
      </footer>
    </main>
  );
}

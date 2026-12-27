import Link from "next/link";
import Image from "next/image";
import { t } from "@quickbook/translations";

export function SiteHeader() {
  return (
    <header className="site-header sticky top-0 z-50 bg-[#0A0A0A]">
      <Link className="brand" href="/" aria-label={t("QuickBook home page")}>
        <Image
          src="/icon.png"
          alt="QuickBook"
          width={40}
          height={40}
          className="brand-icon"
        />
        <span className="brand-copy">
          <strong>QUICKBOOK</strong>
          <small>{t("A session. An idea. A step")}</small>
        </span>
      </Link>
      <nav className="desktop-nav" aria-label={t("Main navigation")}>
        <Link href="/#services" className="nav-cta">
          {t("Book a session")} <span>↗</span>
        </Link>
        <Link href="/my-bookings" className="nav-cta">
          {t("My Bookings")} <span>⌂</span>
        </Link>
        <Link href="/admin" className="nav-cta">
          {t("Admin")} <span>?</span>
        </Link>
      </nav>
    </header>
  );
}

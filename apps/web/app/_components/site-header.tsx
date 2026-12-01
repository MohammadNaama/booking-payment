import Link from "next/link";
import Image from "next/image";
import { t } from "@quickbook/translations";

export function SiteHeader() {
  return (
    <header className="site-header">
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
        <Link href="/">{t("Services")}</Link>
        <Link href="/#services" className="nav-cta">
          {t("Book a session")} <span>↗</span>
        </Link>
      </nav>
      <Link className="mobile-book-link" href="/" aria-label={t("Browse services")}>
        ↗
      </Link>
    </header>
  );
}

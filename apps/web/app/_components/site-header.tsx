import Link from "next/link";
import Image from "next/image";

export function SiteHeader() {
  return (
    <header className="site-header">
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
      <nav className="desktop-nav" aria-label="التنقل الرئيسي">
        <Link href="/">الخدمات</Link>
        <Link href="/#services" className="nav-cta">
          احجز جلستك <span>↗</span>
        </Link>
      </nav>
      <Link className="mobile-book-link" href="/" aria-label="عرض الخدمات">
        ↗
      </Link>
    </header>
  );
}

import Image from "next/image";
import Link from "next/link";
import { AuthShowcaseCarousel } from "@/components/auth/auth-showcase-carousel";
import "./auth.css";

function P23FaviconBadge({ size = 36 }: { size?: number }) {
  const radius = Math.round(size * 0.24);
  const pad = Math.max(5, Math.round(size * 0.14));
  return (
    <span
      className="p23-auth-favicon-badge"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        padding: pad,
      }}
    >
      <Image
        src="/brand/p23-africa-logo.png"
        alt="P23 Africa"
        width={size}
        height={Math.round(size * 0.5)}
        unoptimized
        priority
        style={{ width: "100%", height: "auto", objectFit: "contain" }}
      />
    </span>
  );
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="se-auth">
      <div className="auth-frame">
        <main className="auth-form-panel">
          <Link href="/" className="auth-logo" aria-label="P23 Africa OS">
            <P23FaviconBadge size={36} />
            <span className="auth-logo-text">
              P23 Africa <strong>OS</strong>
            </span>
          </Link>

          <div className="auth-form-area">
            <div className="auth-form-card">{children}</div>
          </div>

          <footer className="auth-form-footer">
            <span>© {new Date().getFullYear()} P23 Africa OS</span>
            <div>
              <Link href="/files/Factory23%20Terms%20of%20Service.pdf">
                Terms &amp; Conditions
              </Link>
              <span>·</span>
              <Link href="/files/Factory23%20Privacy%20Policy.pdf">
                Privacy Policy
              </Link>
            </div>
          </footer>
        </main>

        <aside className="auth-brand-panel">
          {/* Sculptural organic S-curve intersection with subtle mint rim */}
          <svg
            aria-hidden="true"
            viewBox="0 0 120 1000"
            preserveAspectRatio="none"
            className="auth-seam-curve"
          >
            <defs>
              <linearGradient id="p23-seam-glow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2ae9c9" stopOpacity="0.08" />
                <stop offset="35%" stopColor="#2ae9c9" stopOpacity="0.65" />
                <stop offset="70%" stopColor="#6ef3b8" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#2ae9c9" stopOpacity="0.08" />
              </linearGradient>
            </defs>
            {/* Subtle translucent echo ribbon inside dark panel */}
            <path
              d="M76,0 C24,220 108,420 52,660 C18,805 64,920 104,1000 L120,1000 L120,0 Z"
              fill="rgba(42, 233, 201, 0.045)"
            />
            {/* Crisp white sculptural carve-out seamlessly joining left form panel */}
            <path
              d="M0,0 L76,0 C24,220 108,420 52,660 C18,805 64,920 104,1000 L0,1000 Z"
              fill="#ffffff"
            />
            {/* Luminous mint-teal architectural rim tracing the intersection */}
            <path
              d="M76,0 C24,220 108,420 52,660 C18,805 64,920 104,1000"
              fill="none"
              stroke="url(#p23-seam-glow)"
              strokeWidth="2.5"
            />
          </svg>

          <div className="auth-brand-inner">
            <AuthShowcaseCarousel />
            <div className="auth-brand-story">
              <div className="auth-brand-mark">
                <P23FaviconBadge size={58} />
              </div>
              <h1>
                Powering Africa&apos;s
                <br />
                <em>growth engines.</em>
              </h1>
              <p>
                Unify lead intelligence, customer retention, and channel attribution across B2B Market Entry, Membership, and Paid Programmes.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

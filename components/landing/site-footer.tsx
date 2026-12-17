import Link from "next/link";
import SalesEngineMark from "@/components/brand/sales-engine-mark";
import { GetAppButton } from "@/components/pwa/get-app-button";

export function SiteFooter() {
  return (
    <footer className="se-footer">
      <div className="se-wrap se-footer-inner">
        <p className="flex items-center gap-2.5">
          <SalesEngineMark className="h-5 w-5" />
          <span>P23 Africa <i>OS</i>. Marketing &amp; Growth Intelligence.</span>
        </p>
        <nav aria-label="Legal">
          <Link href="/login">Sign in</Link>
          <Link href="/register">Register</Link>
          <Link href="/privacy">Privacy</Link>
          <GetAppButton className="se-footer-app" showIcon={false} />
        </nav>
      </div>
    </footer>
  );
}

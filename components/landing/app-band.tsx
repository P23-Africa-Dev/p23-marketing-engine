import Image from "next/image";
import { GetAppButton } from "@/components/pwa/get-app-button";

/** Landing-page band promoting the installable mobile app (PWA). */
export function AppBand() {
  return (
    <section className="se-app-band" aria-labelledby="app-band-title" id="app">
      <div className="se-wrap">
        <div className="se-app-card">
          <div className="se-app-copy">
            <p className="se-app-eyebrow">Mobile app</p>
            <h2 id="app-band-title">Take P23 with you.</h2>
            <p>
              Install P23 Marketing Engine on your phone. Leads, buying signals and your dashboard open
              full screen from your home screen, on iPhone and Android, without an app store.
            </p>
            <GetAppButton className="se-btn se-app-btn" label="Get the app" />
          </div>
          <div className="se-app-visual" aria-hidden="true">
            <div className="se-app-phone">
              <Image src="/icons/icon-192.png" alt="" width={72} height={72} className="se-app-icon" />
              <span>P23 Marketing</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

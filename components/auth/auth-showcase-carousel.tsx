"use client";

import React, { useEffect, useState } from "react";
import { ArrowUpRight, Check, Globe, Sparkles, TrendingUp } from "lucide-react";

const LOOP_INTERVAL_MS = 3000;
const CARD_COUNT = 3;

export function AuthShowcaseCarousel() {
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % CARD_COUNT);
    }, LOOP_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  const cardStyle = (idx: number, baseZ: number): React.CSSProperties => {
    const isActive = activeIdx === idx;
    return {
      zIndex: isActive ? 10 : baseZ,
      transform: isActive
        ? "translateY(-10px) scale(1.05)"
        : "translateY(4px) scale(0.95)",
      opacity: isActive ? 1 : 0.78,
      transition:
        "transform 600ms cubic-bezier(0.16, 1, 0.3, 1), opacity 500ms ease, box-shadow 500ms ease",
    };
  };

  return (
    <div
      className="relative w-full max-w-[452px] flex flex-col items-center gap-4 select-none"
      aria-hidden="true"
    >
      {/* Original 3-Card Overlapping Collage with Automatic 3-Second Loop */}
      <div className="auth-product-preview">
        {/* Card 1: Signature Mint-Lime Total Revenue Hero */}
        <section
          className="auth-preview-card auth-preview-hero"
          style={cardStyle(0, 2)}
        >
          <div className="auth-preview-hero-top">
            <span>Total Revenue</span>
            <span className="auth-preview-delta">
              <ArrowUpRight size={10} /> +14.2%
            </span>
          </div>
          <strong className="auth-preview-hero-val">$184,200</strong>
          <p className="auth-preview-hero-sub">Across 3 P23 business engines</p>
          <div className="auth-preview-hero-pills">
            <span className="is-dark">Market Entry</span>
            <span>Membership</span>
          </div>
        </section>

        {/* Card 2: Crisp White Active Accounts */}
        <section
          className="auth-preview-card auth-preview-leads"
          style={cardStyle(1, 3)}
        >
          <div className="auth-preview-title">
            <span>Active Accounts</span>
            <Sparkles size={12} className="text-[#0f766e]" />
          </div>
          <p className="auth-preview-subtitle">
            Converted across Pan-African corridors
          </p>
          {[
            ["TG", "TechGlobal Ltd", "Fintech · Lagos", "92%"],
            ["KS", "Kora Systems", "SaaS · Nairobi", "84%"],
            ["AR", "Alpha Retail", "Retail · Accra", "78%"],
          ].map(([initial, name, meta, score]) => (
            <div className="auth-preview-lead" key={initial}>
              <span className="auth-preview-avatar">{initial}</span>
              <div>
                <strong>{name}</strong>
                <small>{meta}</small>
              </div>
              <span className="auth-preview-score">
                <Check size={10} /> {score}
              </span>
            </div>
          ))}
        </section>

        {/* Card 3: Dark Channel Attribution Telemetry */}
        <section
          className="auth-preview-card auth-preview-telemetry"
          style={cardStyle(2, 1)}
        >
          <div className="auth-preview-telemetry-head">
            <span>Channel Attribution</span>
            <Globe size={12} />
          </div>
          <div className="auth-preview-telemetry-row">
            <div>
              <small>Website CVR</small>
              <strong>2.89%</strong>
            </div>
            <div>
              <small>Social Reach</small>
              <strong>312.4k</strong>
            </div>
          </div>
          <div className="auth-preview-bars">
            <i style={{ height: "48%" }} />
            <i style={{ height: "64%" }} />
            <i style={{ height: "54%" }} />
            <i style={{ height: "86%" }} className="is-peak" />
            <i style={{ height: "72%" }} />
            <i style={{ height: "94%" }} className="is-peak" />
          </div>
          <div className="auth-preview-telemetry-foot">
            <TrendingUp size={10} />
            <span>Live multi-channel attribution</span>
          </div>
        </section>
      </div>

      {/* Minimal Ambient Progress Dots */}
      <div className="flex items-center gap-2">
        {[0, 1, 2].map((idx) => (
          <span
            key={idx}
            className="h-1.5 rounded-full transition-all duration-500"
            style={{
              width: activeIdx === idx ? 22 : 6,
              backgroundColor:
                activeIdx === idx ? "#2ae9c9" : "rgba(255, 255, 255, 0.25)",
            }}
          />
        ))}
      </div>
    </div>
  );
}

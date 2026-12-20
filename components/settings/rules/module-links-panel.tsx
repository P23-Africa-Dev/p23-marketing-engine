"use client";

import Link from "next/link";
import { isFeatureEnabled } from "@/lib/config/feature-flags";
import { ArrowUpRight } from "lucide-react";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import { SettingsSectionCard } from "@/components/settings/settings-section-card";

/**
 * Module setups that live in their own pages (they are edited where they are
 * used). Settings lists them so every setting can be found from one place.
 */
const MODULES = [
  {
    id: "icp",
    title: "Ideal customer profiles",
    summary: "Who Smart Leads and Social Listening look for: industries, sizes, countries, roles.",
    hint: { what: "The profiles that decide which companies and people count as a good fit, and so their fit score.", how: "A better profile means better-fitting leads and more accurate hot flags. Opens Smart Leads with the profile editor." },
    href: "/smart-leads?settings=icp",
  },
  {
    id: "listening",
    title: "Social Listening",
    summary: "Sources searched, how often, the minimum score, freshness and intent filters.",
    hint: { what: "What Social Listening searches and which posts it keeps as signals.", how: "Raise the minimum score for fewer, stronger signals; add sources to hear more. Opens Social Listening with its settings." },
    href: "/social-listening?settings=listening",
  },
  {
    id: "outreach",
    title: "Outreach sending",
    summary: "Sender address, verified domain and default channel for Sales Engine outreach.",
    hint: { what: "How outreach emails are sent and from which address.", how: "A verified domain improves delivery. Monthly sending limits are under Outreach & WhatsApp limits above." },
    href: "/smart-leads?settings=outreach",
  },
  {
    id: "automation",
    title: "Email automation",
    summary: "Workflows triggered by lead and customer events (new lead, health drop, renewal due, inactivity).",
    hint: { what: "The emails and reminders sent automatically when something happens to a lead or customer.", how: "Their triggers use the rules in Customer health & renewals above." },
    href: "/email-automation",
    featureFlag: "campaigns" as const,
  },
];

export function ModuleLinksPanel() {
  return (
    <SettingsSectionCard title="Module setup" description="Settings kept inside their own pages, where they are used." scope="organization">
      <ul className="grid gap-3 sm:grid-cols-2">
        {MODULES.filter((m) => !("featureFlag" in m && m.featureFlag) || isFeatureEnabled(m.featureFlag)).map((m) => (
          <li key={m.id} className="flex flex-col gap-2 rounded-xl border border-gray-100 bg-gray-50/50 p-4" data-testid={`module-link-${m.id}`}>
            <div className="flex items-center gap-1.5">
              <h3 className="text-[13px] font-semibold text-gray-800">{m.title}</h3>
              <InfoHint id={`module-${m.id}`} label={`About ${m.title}`} definition={m.hint} className="text-gray-500" />
            </div>
            <p className="flex-1 text-[12px] text-gray-500">{m.summary}</p>
            <Link href={m.href} className="inline-flex w-fit items-center gap-1 text-[12px] font-semibold text-dash-dark hover:underline">
              Open <ArrowUpRight size={13} />
            </Link>
          </li>
        ))}
      </ul>
    </SettingsSectionCard>
  );
}

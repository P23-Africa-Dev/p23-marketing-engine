"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";

/** Lower-case, dash-separated: the form UTM values are matched in. */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** The tagged link, or an error message when the page address isn't a web address. */
export function buildTrackedLink(input: {
  page: string;
  utmSource: string;
  campaign: string;
  postRef?: string;
}): { url: string } | { error: string } {
  let url: URL;
  try {
    url = new URL(input.page.trim());
  } catch {
    return { error: "Enter the full page address, starting with https://" };
  }
  if (!/^https?:$/.test(url.protocol)) return { error: "Enter the full page address, starting with https://" };
  const campaign = slugify(input.campaign);
  if (!campaign) return { error: "Name the campaign first" };
  url.searchParams.set("utm_source", input.utmSource);
  url.searchParams.set("utm_medium", "social");
  url.searchParams.set("utm_campaign", campaign);
  const ref = slugify(input.postRef ?? "");
  if (ref) url.searchParams.set("utm_content", ref);
  else url.searchParams.delete("utm_content");
  return { url: url.toString() };
}

/** Where the link goes on each platform: "a LinkedIn post", "an X (Twitter) post", "a YouTube video's description". */
export function where(platformName: string): string {
  if (/^youtube/i.test(platformName)) return `a ${platformName} video's description`;
  // "X" is said "ex", so it takes "an" like a vowel.
  return `${/^[aeiox]/i.test(platformName) ? "an" : "a"} ${platformName} post`;
}

/** "Copy tracked link": every platform; a bio link where posts can't carry links. */
export function TrackedLinkBuilder({
  platformName,
  utmSource,
  perPost,
  siteUrl,
}: {
  platformName: string;
  utmSource: string;
  perPost: boolean;
  siteUrl: string;
}) {
  const [page, setPage] = useState(siteUrl);
  const [campaign, setCampaign] = useState(perPost ? "" : "bio");
  const [postRef, setPostRef] = useState("");
  const [touched, setTouched] = useState(false);
  const [copied, setCopied] = useState(false);
  const result = useMemo(() => buildTrackedLink({ page, utmSource, campaign, postRef: perPost ? postRef : undefined }), [page, utmSource, campaign, postRef, perPost]);
  const error = "error" in result ? result.error : null;

  async function copy() {
    setTouched(true);
    if ("error" in result) return;
    try {
      await navigator.clipboard.writeText(result.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-[16px] border border-[#09232d]/[0.08] bg-[#f4fbfa] p-4 text-[#09232d]" data-testid="tracked-link-builder">
      <p className="inline-flex items-center gap-1.5 text-[13px] font-bold">
        <Link2 className="h-4 w-4 text-[#0f9f8a]" aria-hidden />
        {perPost ? "Copy tracked link" : "Build your bio link"}
      </p>
      <p className="mt-0.5 text-[11.5px] text-[#09232d]/60">
        {perPost
          ? `Fill in the campaign, copy the link, and use it in ${where(platformName)} instead of a plain p23africa.com link. Everyone who clicks it is counted, and their visits and leads are credited to that post here.`
          : `${platformName} posts can't carry links, so use this in your bio or stories instead of a plain p23africa.com link. Its visits and leads are credited to the account.`}
      </p>
      <div className={`mt-3 grid gap-2 ${perPost ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-[#09232d]/60">
          Page on the website
          <input
            value={page}
            onChange={(e) => setPage(e.target.value)}
            className="rounded-lg border border-[#09232d]/15 bg-white px-2.5 py-1.5 text-[12px] text-[#09232d] placeholder:text-[#09232d]/35 focus:border-[#2ae9c9] focus:outline-none"
            data-testid="link-page"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-[#09232d]/60">
          Campaign
          <input
            value={campaign}
            onChange={(e) => setCampaign(e.target.value)}
            placeholder="e.g. Kenya playbook"
            className="rounded-lg border border-[#09232d]/15 bg-white px-2.5 py-1.5 text-[12px] text-[#09232d] placeholder:text-[#09232d]/35 focus:border-[#2ae9c9] focus:outline-none"
            data-testid="link-campaign"
          />
        </label>
        {perPost && (
          <label className="flex flex-col gap-1 text-[11px] font-medium text-[#09232d]/60">
            Post name (tells posts in one campaign apart)
            <input
              value={postRef}
              onChange={(e) => setPostRef(e.target.value)}
              placeholder="e.g. launch post (optional)"
              className="rounded-lg border border-[#09232d]/15 bg-white px-2.5 py-1.5 text-[12px] text-[#09232d] placeholder:text-[#09232d]/35 focus:border-[#2ae9c9] focus:outline-none"
              data-testid="link-post"
            />
          </label>
        )}
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <code
          className={`min-w-0 flex-1 truncate rounded-lg bg-[#09232d] px-2.5 py-1.5 text-[11.5px] ${"url" in result ? "text-[#2ae9c9]" : "font-sans text-white/55"}`}
          data-testid="link-output"
        >
          {"url" in result ? result.url : `${error}: your tracked link appears here.`}
        </code>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#09232d] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#123744]"
          data-testid="link-copy"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      {touched && error && (
        <p className="mt-1.5 text-[11.5px] text-red-600" data-testid="link-error">
          {error}
        </p>
      )}
    </div>
  );
}

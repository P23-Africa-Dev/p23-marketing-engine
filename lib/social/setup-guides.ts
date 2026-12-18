import type { SocialProviderKey } from "@/hooks/use-social-accounts";

/**
 * Step-by-step setup for each platform, shown in Settings → Social accounts →
 * Set up. "{callback}" and "{scopes}" are filled in from the server, so they
 * always match what the app sends. Checked against each platform's docs,
 * December 2026.
 */

export type CopyValue = { label: string; value: string };

export type GuideStep = {
  title: string;
  body?: string;
  bullets?: string[];
  links?: { label: string; href: string }[];
  /** Values with a Copy button. "{callback}" / "{scopes}" are filled in. */
  copy?: CopyValue[];
};

export type GuideOption = { key: string; label: string; placeholder: string; hint: string };

export type SetupGuide = {
  key: SocialProviderKey;
  name: string;
  gives: string[];
  facts: { approval: string; cost: string; time: string };
  whoSignsIn: string;
  prepare?: GuideStep[];
  steps: GuideStep[];
  keyLabels: { id: string; secret: string; where: string };
  options?: GuideOption[];
  afterConnect: string[];
  troubleshooting: { problem: string; fix: string }[];
};

export const P23_WEBSITE = "https://p23africa.com";
const P23_LINKS: CopyValue[] = [
  { label: "Website", value: P23_WEBSITE },
  { label: "Privacy policy", value: "https://p23africa.com/privacy-policy" },
  { label: "Terms of service", value: "https://p23africa.com/terms-and-conditions" },
];

const CALLBACK: CopyValue = { label: "Callback (redirect) URL", value: "{callback}" };
const SCOPES: CopyValue = { label: "Permissions (scopes)", value: "{scopes}" };
/** Meta: App Domains must cover the callback's domain and match the Website platform's Site URL. */
const APP_DOMAIN: CopyValue = { label: "App Domains", value: "{app_domain}" };
const SITE_URL: CopyValue = { label: "Site URL (Website platform)", value: "{site_url}" };

export const SETUP_GUIDES: Record<SocialProviderKey, SetupGuide> = {
  google: {
    key: "google",
    name: "YouTube",
    gives: ["Video views and watch minutes per day", "Likes, comments and shares", "Subscribers and their change", "Recent videos with their figures"],
    facts: { approval: "Not needed once the Google app is published", cost: "Free", time: "About 15 minutes" },
    whoSignsIn: "Whoever clicks Connect signs in with the Google account that owns or manages P23's YouTube channel.",
    steps: [
      {
        title: "Open or create a Google Cloud project",
        body: "Sign in to Google Cloud with P23's Google account and pick a project at the top of the page (or click New project and name it \"P23 Marketing Engine\").",
        links: [{ label: "Google Cloud console", href: "https://console.cloud.google.com/projectcreate" }],
      },
      {
        title: "Turn on the two YouTube APIs",
        body: "In that project, open each page and click Enable.",
        links: [
          { label: "YouTube Data API v3", href: "https://console.cloud.google.com/apis/library/youtube.googleapis.com" },
          { label: "YouTube Analytics API", href: "https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com" },
        ],
      },
      {
        title: "Set up the consent screen",
        body: "Go to Google Auth Platform → Branding. Fill in the app name (\"P23 Marketing Engine\"), support email, logo and the links below, then Save. Under Audience choose External.",
        links: [{ label: "Google Auth Platform", href: "https://console.cloud.google.com/auth/overview" }],
        copy: P23_LINKS,
      },
      {
        title: "Add the read-only YouTube permissions",
        body: "Go to Data access → Add or remove scopes, paste the scopes below into \"Manually add scopes\", click Add to table, Update, then Save.",
        links: [{ label: "Data access", href: "https://console.cloud.google.com/auth/scopes" }],
        copy: [SCOPES],
      },
      {
        title: "Create the OAuth client",
        body: "Go to Clients → Create client. Choose Web application, name it \"P23 Marketing Engine\", and under Authorised redirect URIs click Add URI and paste the callback URL below exactly. Click Create.",
        links: [{ label: "Clients", href: "https://console.cloud.google.com/auth/clients" }],
        copy: [CALLBACK],
      },
      {
        title: "Publish the app",
        body: "Go to Audience and click Publish app. While the app is in Testing, Google signs P23 out every 7 days. Google may say the app is unverified: for P23's own account click Advanced → Continue on the consent screen.",
        links: [{ label: "Audience", href: "https://console.cloud.google.com/auth/audience" }],
      },
    ],
    keyLabels: { id: "Client ID", secret: "Client secret", where: "Shown when you create the client (Clients → your client). The ID ends in .apps.googleusercontent.com; the secret starts with GOCSPX-." },
    afterConnect: ["If the channel is a Brand Account, pick the channel when Google asks.", "Thumbnail impressions and click-through rate aren't available from YouTube's API, so they're never shown."],
    troubleshooting: [
      { problem: "redirect_uri_mismatch", fix: "The callback URL in the client doesn't match. Copy it again from step 5: https, no trailing slash." },
      { problem: "Shown as \"keys in the server settings\" but Connect fails", fix: "YouTube is reusing the server's Gmail Google app. Enable both YouTube APIs (step 2) and add the scopes and callback URL (steps 4–5) in that app's project, or create a new client and paste its keys here." },
      { problem: "Asked to reconnect every 7 days", fix: "The app is still in Testing. Publish it under Audience." },
      { problem: "\"Access blocked\" or \"app not verified\"", fix: "Click Advanced → Continue. If there's no Continue, add the Google account under Audience → Test users, or publish the app." },
      { problem: "Subscribers show \"—\"", fix: "The channel hides its subscriber count (YouTube Studio → Settings → Channel → Advanced settings)." },
    ],
  },
  meta: {
    key: "meta",
    name: "Facebook & Instagram",
    gives: ["Facebook Page: views, viewers, engagements and new follows per day", "Instagram: views, reach, interactions, link taps and new followers per day", "Followers for both", "Recent posts and reels with their figures"],
    facts: { approval: "Not needed: people with a role on the app can connect", cost: "Free", time: "About 30 minutes" },
    whoSignsIn: "Whoever clicks Connect must be an admin of P23's Facebook Page and have a role (Administrator or Developer) on the Meta app.",
    prepare: [
      {
        title: "Make Instagram a Professional account linked to the Page",
        bullets: [
          "Instagram app → Profile → ☰ → Settings and privacy → Account type and tools → Switch to professional account (Business).",
          "Link it to P23's Facebook Page in Meta Business Suite → Settings → Instagram accounts → Connect (or Accounts Centre).",
          "Check you have full control of the Facebook Page: Page → Settings → Page access.",
        ],
        links: [{ label: "Meta Business Suite", href: "https://business.facebook.com/settings" }],
      },
    ],
    steps: [
      {
        title: "Create the Meta app",
        body: "Sign in with a Facebook account that is an admin of P23's Page and click Create app. Name it \"P23 Marketing Engine\". For the use case choose Other, then app type Business. Select P23's business portfolio if asked.",
        links: [{ label: "Meta for Developers: My apps", href: "https://developers.facebook.com/apps/" }],
      },
      {
        title: "Add Facebook Login for Business",
        body: "In the app dashboard, add the product Facebook Login for Business. In its Settings, paste the callback URL below into Valid OAuth Redirect URIs, keep Client OAuth login and Web OAuth login on, and click Save changes.",
        copy: [CALLBACK],
      },
      {
        title: "Fill in the basic settings",
        body: "App settings → Basic: at the bottom click Add platform → Website and paste the Site URL below. Paste the App Domains value below into App Domains (it also covers the callback URL). Add the privacy policy URL, terms of service URL and an app icon (the P23 logo), then Save changes.",
        copy: [SITE_URL, APP_DOMAIN, ...P23_LINKS.slice(1)],
      },
      {
        title: "Check the permissions",
        body: "App Review → Permissions and features: make sure each permission below shows Standard access (click \"Get standard access\" where needed). Standard access is enough because only P23's own people connect, so no App Review is required.",
        copy: [SCOPES],
      },
      {
        title: "Give everyone who will connect a role",
        body: "App roles → Roles → Add people: add each person who might click Connect as Administrator or Developer. They accept the invitation in their Facebook notifications.",
      },
      {
        title: "Optional: a login configuration",
        body: "Facebook Login for Business → Configurations → Create configuration, with the permissions above. If you paste its Configuration ID below, it replaces the permission list on the consent screen.",
      },
    ],
    keyLabels: { id: "App ID", secret: "App secret", where: "App settings → Basic. Click Show next to App secret (Facebook asks for your password)." },
    options: [
      { key: "config_id", label: "Login configuration ID (optional)", placeholder: "e.g. 1234567890123456", hint: "Only if you created a configuration in step 6." },
      { key: "graph_version", label: "Graph API version (optional)", placeholder: "v27.0", hint: "Leave blank for the default. v27.0 is Meta's latest (Nov 2026)." },
    ],
    afterConnect: [
      "Choose P23's Facebook Page and its Instagram account, and allow every permission asked for. Both appear as connected accounts.",
      "Page tokens obtained this way don't expire. Reconnect only if someone removes the app, loses their Page role or changes their password.",
    ],
    troubleshooting: [
      { problem: "No Instagram account appears", fix: "Instagram isn't Professional, isn't linked to the Page, or wasn't ticked during Connect. Fix it and click Connect again." },
      { problem: "\"No account was shared\"", fix: "The person isn't an admin of the Page or has no role on the Meta app (step 5)." },
      { problem: "\"Can't load URL: the domain of this URL isn't included in the app's domains\"", fix: "Do step 3: add the Website platform with the Site URL, and the App Domains value, then save and try again." },
      { problem: "\"URL blocked\" / redirect error", fix: "The callback URL in Facebook Login for Business doesn't match. Copy it again from step 2." },
      { problem: "A metric is reported as retired", fix: "Meta has retired that metric. The rest still syncs; nothing to do." },
    ],
  },
  linkedin: {
    key: "linkedin",
    name: "LinkedIn Page",
    gives: ["Impressions, unique impressions, clicks and engagements per day", "New followers per day and total followers", "Recent posts with their figures"],
    facts: { approval: "Yes: LinkedIn reviews Community Management API access, usually a few days", cost: "Free", time: "20 minutes, then the review" },
    whoSignsIn: "Whoever clicks Connect must be an admin of the P23 Africa LinkedIn Page.",
    steps: [
      {
        title: "Create a new LinkedIn app",
        body: "Fill in: app name \"P23 Marketing Engine\", LinkedIn Page \"P23 Africa\", the privacy policy URL and the P23 logo. Accept the terms and click Create app. Use a new app: LinkedIn only grants this API to apps with no other products.",
        links: [{ label: "Create a LinkedIn app", href: "https://www.linkedin.com/developers/apps/new" }],
        copy: P23_LINKS.slice(1, 2),
      },
      {
        title: "Verify the app with the Page",
        body: "On the app's Settings tab click Verify next to the company and send the link to a P23 LinkedIn Page admin. They open it and approve.",
      },
      {
        title: "Request the Community Management API",
        body: "On the Products tab, click Request access next to Community Management API. In the form, describe the use: reading P23's own Page analytics, read-only, for internal reports. LinkedIn grants the Development tier first, which is plenty for a daily sync.",
        links: [{ label: "About the API", href: "https://learn.microsoft.com/en-us/linkedin/marketing/community-management/community-management-overview" }],
      },
      {
        title: "Add the callback URL",
        body: "Once approved, open the Auth tab and under OAuth 2.0 settings → Authorized redirect URLs for your app, add the URL below and click Update.",
        copy: [CALLBACK],
      },
      {
        title: "Check the permissions",
        body: "Still on the Auth tab, under OAuth 2.0 scopes, confirm these are listed. If they're missing, the API request isn't approved yet.",
        copy: [SCOPES],
      },
    ],
    keyLabels: { id: "Client ID", secret: "Primary Client Secret", where: "The app's Auth tab, under Application credentials." },
    options: [
      { key: "api_version", label: "API version (optional)", placeholder: "202611", hint: "Leave blank for the default. LinkedIn retires each monthly version after about a year: if syncs fail with a version error, enter a newer one (YYYYMM)." },
    ],
    afterConnect: ["LinkedIn sign-ins last 60 days. After that the account shows Reconnect needed: click Reconnect, it takes seconds."],
    troubleshooting: [
      { problem: "403 errors after connecting", fix: "The Community Management API isn't approved yet, or the person who connected isn't a Page admin." },
      { problem: "\"The redirect_uri does not match\"", fix: "Copy the callback URL again into the Auth tab (step 4)." },
      { problem: "Syncs fail with a version error", fix: "Enter a newer API version above (see LinkedIn's versioning page)." },
    ],
  },
  x: {
    key: "x",
    name: "X",
    gives: ["Followers, recorded daily", "Recent posts with impressions, likes, replies, reposts, quotes and bookmarks"],
    facts: { approval: "No review", cost: "Pay-per-use credits: about $0.001 per post read, roughly $1–2 a month", time: "About 20 minutes" },
    whoSignsIn: "Sign up for the developer account and click Connect while signed in to X as P23's own account. That makes P23's reads the cheaper \"owned reads\".",
    steps: [
      {
        title: "Open the X developer console as P23",
        body: "Sign in to X as P23's account, open the developer console and accept the Developer Agreement.",
        links: [{ label: "X developer console", href: "https://console.x.com/" }],
      },
      {
        title: "Add credits",
        body: "X bills per request. Add a payment method and a small balance (for example $5), which lasts months for a daily sync.",
        links: [{ label: "X API pricing", href: "https://docs.x.com/x-api/getting-started/pricing" }],
      },
      {
        title: "Create the app",
        body: "Create an app named \"P23 Marketing Engine\".",
      },
      {
        title: "Set up user authentication",
        body: "In the app's User authentication settings, click Set up and choose: App permissions Read; Type of app Web App, Automated App or Bot; Callback URI the URL below; Website URL P23's website. Click Save.",
        copy: [CALLBACK, { label: "Website URL", value: P23_WEBSITE }],
      },
    ],
    keyLabels: { id: "OAuth 2.0 Client ID", secret: "OAuth 2.0 Client Secret", where: "Shown once after saving user authentication (Keys and tokens → OAuth 2.0 Client ID and Client Secret). Not the API Key/Secret or Bearer Token." },
    afterConnect: [
      "X reports figures per post, not per day, so a period counts the posts published in it.",
      "Access renews automatically every 2 hours.",
    ],
    troubleshooting: [
      { problem: "Requests fail with a payment or credits error", fix: "The credit balance is used up. Top up in the developer console." },
      { problem: "\"Something went wrong\" on X's consent page", fix: "The callback URL doesn't match, or the app type isn't Web App. Check step 4." },
      { problem: "Keys rejected here", fix: "Use the OAuth 2.0 Client ID and Secret, not the API Key or Bearer Token. Regenerate them if they weren't saved." },
    ],
  },
  tiktok: {
    key: "tiktok",
    name: "TikTok",
    gives: ["Followers, recorded daily", "Recent videos with views, likes, comments and shares"],
    facts: { approval: "Yes: TikTok reviews the app; the sandbox may work first", cost: "Free", time: "30 minutes, then the review" },
    whoSignsIn: "Whoever clicks Connect signs in to TikTok as P23's account.",
    steps: [
      {
        title: "Create the TikTok app",
        body: "Sign in to TikTok for Developers (P23's business email is best), go to Manage apps and click Connect an app. Fill in name \"P23 Marketing Engine\", icon, category, description (\"Read-only analytics of P23's own TikTok account for internal reports\"), terms and privacy URLs, and platform Web with P23's website.",
        links: [{ label: "TikTok for Developers: Manage apps", href: "https://developers.tiktok.com/apps/" }],
        copy: P23_LINKS,
      },
      {
        title: "Add Login Kit and the callback URL",
        body: "Add the product Login Kit. Under Login Kit → Redirect URI (Web), add the URL below.",
        links: [{ label: "Login Kit for Web", href: "https://developers.tiktok.com/doc/login-kit-web" }],
        copy: [CALLBACK],
      },
      {
        title: "Add the Display API and permissions",
        body: "Add the product Display API, then add the scopes below. For each, say what it's for: showing P23's follower count and video views in internal reports.",
        links: [{ label: "Display API", href: "https://developers.tiktok.com/doc/display-api-get-started" }],
        copy: [SCOPES],
      },
      {
        title: "Submit for review (or use the sandbox)",
        body: "Submit the app. TikTok usually wants a short screen recording of the connect flow. Until it's approved, create a Sandbox, add P23's TikTok account as a target user, and paste the sandbox keys below instead.",
      },
    ],
    keyLabels: { id: "Client key", secret: "Client secret", where: "The app's page (or its Sandbox), under App details / Credentials." },
    afterConnect: ["TikTok reports figures per video, so a period counts the videos published in it.", "Access renews automatically every day."],
    troubleshooting: [
      { problem: "\"redirect_uri\" error", fix: "Copy the callback URL again into Login Kit (step 2)." },
      { problem: "Some figures missing", fix: "P23 may have declined a permission on the consent page. Click Connect again and allow all of them." },
      { problem: "\"scope not authorized\"", fix: "The app isn't approved for that scope yet. Wait for the review or use the sandbox." },
    ],
  },
};

/** The engine's own domain, from the callback URL (api.marketing.example.com → marketing.example.com). */
export function appDomain(callbackUrl: string): string {
  try {
    const host = new URL(callbackUrl).hostname;
    const labels = host.split(".");
    return labels.length >= 3 && labels[0] === "api" ? labels.slice(1).join(".") : host;
  } catch {
    return callbackUrl;
  }
}

/** Fills "{callback}", "{app_domain}", "{site_url}" and "{scopes}" with the server's values. */
export function fillCopy(value: string, callbackUrl: string, scopes: string[]): string {
  if (value === "{callback}") return callbackUrl;
  if (value === "{app_domain}") return appDomain(callbackUrl);
  if (value === "{site_url}") return `${callbackUrl.startsWith("http://") ? "http" : "https"}://${appDomain(callbackUrl)}`;
  if (value === "{scopes}") return scopes.join(" ");
  return value;
}

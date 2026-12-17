# Connecting P23's social accounts: step-by-step setup

This guide takes each platform from nothing to **Connected** in the Marketing Engine.

Once a platform is connected, **Analytics → Social media** and that platform's page show:
- views
- engagement rate
- followers and their change
- top posts

Until then, those cards show "—". Website visits and leads from social media are measured either way.

**How it works:** for each platform you create a developer app once and give its keys to the server. An admin then clicks **Connect** in Settings and signs in with P23's account. The connection is read-only: nothing is ever posted. Tokens are stored encrypted, and **Disconnect** removes the account and its figures.

---

## At a glance

| Platform | Developer app | Approval needed? | Cost | Time |
|---|---|---|---|---|
| **YouTube** | Reuse the Google app already used for Gmail sign-in | No, if the Google app is already published | Free | 15 min |
| **Facebook + Instagram** | One Meta app covers both | No: people with a role on the app can connect straight away | Free | 30 min |
| **LinkedIn Page** | New LinkedIn app | **Yes**: LinkedIn reviews Community Management API access (usually a few days) | Free | 20 min, then wait |
| **X** | X developer app | No review; pay-per-use credits | About $0.001 per post read, roughly $1–2 a month for daily syncs | 20 min |
| **TikTok** | TikTok developer app | **Yes**: TikTok reviews the app (sandbox may work first, see below) | Free | 30 min, then wait |

**Suggested order:**
1. YouTube
2. Meta
3. LinkedIn (request access early, because of the wait)
4. TikTok (also needs a review)
5. X

---

## Before you start

### P23's addresses

| | |
|---|---|
| Marketing Engine | https://marketing.p23africa.com |
| API host | https://api.marketing.p23africa.com |
| Settings page | https://marketing.p23africa.com/settings/social-accounts |

### Callback URLs

Each platform must have its callback URL registered **exactly** as written, including `https` and with no trailing slash:

| Platform | Callback (redirect) URL |
|---|---|
| Meta (Facebook + Instagram) | `https://api.marketing.p23africa.com/api/v1/social-accounts/oauth/meta/callback` |
| YouTube | `https://api.marketing.p23africa.com/api/v1/social-accounts/oauth/google/callback` |
| LinkedIn | `https://api.marketing.p23africa.com/api/v1/social-accounts/oauth/linkedin/callback` |
| X | `https://api.marketing.p23africa.com/api/v1/social-accounts/oauth/x/callback` |
| TikTok | `https://api.marketing.p23africa.com/api/v1/social-accounts/oauth/tiktok/callback` |

Settings → Social accounts also shows these URLs on every platform that isn't set up yet.

### Who should do it

- Use P23's own business accounts. The person who clicks **Connect** must be an **admin** of the Facebook Page, the LinkedIn Page and the YouTube channel. For X and TikTok, sign in as the P23 account itself.
- Only admins of the Marketing Engine can see **Settings → Social accounts**.

### Policy URLs some platforms ask for

When an app form asks for them, use P23's live pages on https://p23africa.com:
- Privacy policy URL
- Terms of service URL
- App icon (the P23 logo)

---

## 1. YouTube (Google)

The server already has a Google sign-in app (`GOOGLE_MAIL_CLIENT_ID`, used for Gmail). When no `YOUTUBE_*` keys are set, YouTube reuses it, so you only add two APIs, two scopes and a callback URL to that app.

1. **Open the right Google Cloud project.** Go to https://console.cloud.google.com/apis/credentials and pick the project from the selector at the top.
   - Under **OAuth 2.0 Client IDs**, find the client whose ID matches the server's `GOOGLE_MAIL_CLIENT_ID`. That is the project.
2. **Enable the two YouTube APIs** in that project. Click **Enable** on each:
   - YouTube Data API v3: https://console.cloud.google.com/apis/library/youtube.googleapis.com
   - YouTube Analytics API: https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com
3. **Add the scopes.** Go to https://console.cloud.google.com/auth/scopes (Google Auth Platform → **Data access**), click **Add or remove scopes**, and add:
   - `https://www.googleapis.com/auth/youtube.readonly`
   - `https://www.googleapis.com/auth/yt-analytics.readonly`

   Click **Update**, then **Save**.
4. **Add the callback URL.** Back at https://console.cloud.google.com/apis/credentials, open the OAuth client from step 1. Under **Authorised redirect URIs**, click **Add URI**, paste the YouTube callback URL from the table above, and click **Save**.
5. **Check the publishing status.** Go to https://console.cloud.google.com/auth/audience:
   - **In production:** nothing to do.
   - **Testing:** add the Google account you will connect with under **Test users**. Google then expires the connection every 7 days, so publish the app (**Publish app**) to avoid reconnecting every week.
   - **Warning screen:** the YouTube scopes are "sensitive". Until Google verifies the app, the consent screen may say the app is unverified. For P23's own account you can click **Advanced → Continue**. If the server's Gmail app is already verified, you'll be asked to submit the new scopes for verification.
6. **Server keys:** none needed if you reused the Gmail app. To use a separate Google app instead, create a **Web application** OAuth client and add to `env/marketing.env`:
   ```
   YOUTUBE_CLIENT_ID=…
   YOUTUBE_CLIENT_SECRET=…
   ```
7. **Connect.** At https://marketing.p23africa.com/settings/social-accounts, YouTube → **Connect**.
   - Sign in with the Google account that owns or manages P23's channel.
   - If the channel is a Brand Account, pick the channel when Google asks.
   - Allow access.

**What you'll see:**
- Video views, watch minutes, engagements (likes + comments + shares), subscribers and their change, and recent videos.
- Not available: YouTube's API doesn't provide thumbnail impressions or impression click-through rate, so the page never shows them.

---

## 2. Facebook Page and Instagram (Meta)

One Meta app and one connection cover both.

### 2a. Prepare the accounts

1. **Facebook Page.** You need full control (admin) of P23's Facebook Page. Check under Page → Settings → **Page access**.
2. **Instagram.** P23's Instagram must be a **Professional account** (Business or Creator) and **linked to the Facebook Page**.
   - In the Instagram app: Profile → ☰ → **Settings and privacy** → **Account type and tools** → **Switch to professional account**.
   - To link it: **Accounts Centre**, or Meta Business Suite at https://business.facebook.com → Settings → **Instagram accounts** → Connect.

### 2b. Create the Meta app

1. Go to https://developers.facebook.com/apps/ (sign in with a Facebook account that is an admin of P23's Page) and click **Create app**.
2. When asked what the app should do, choose **Other**, then **Business** as the app type. Name it, for example, "P23 Marketing Engine". If P23 has a Business portfolio in Meta Business Manager, select it.
3. In the app dashboard, add the product **Facebook Login for Business**. Guide: https://developers.facebook.com/docs/facebook-login/facebook-login-for-business/
4. **Facebook Login for Business → Settings:**
   - Paste the Meta callback URL from the table into **Valid OAuth Redirect URIs**.
   - Keep **Client OAuth login** and **Web OAuth login** on.
   - Click **Save changes**.
5. **App settings → Basic:**
   - Fill in **Privacy policy URL**, **Terms of service URL** and **App icon**.
   - Copy the **App ID** and **App secret** (click **Show**).
6. **Permissions.** Under **App Review → Permissions and features**, make sure these show **Standard access**:
   - `pages_show_list`
   - `pages_read_engagement`
   - `read_insights`
   - `instagram_basic`
   - `instagram_manage_insights`
   - `business_management`

   Standard access works for anyone with a role on the app. Since only P23's admins connect, **no App Review is needed**.
7. **App roles → Roles:** add, as Administrator or Developer, every person who might click **Connect**.
8. Optional: create a **Configuration** under Facebook Login for Business with the permissions above, and copy its **Configuration ID**. If one is set, it replaces the permission list.

### 2c. Server keys

Add to `env/marketing.env`:

```
META_APP_ID=…
META_APP_SECRET=…
# Optional:
META_LOGIN_CONFIG_ID=…
META_GRAPH_VERSION=v27.0
```

The code defaults to Graph API v24.0, which is still supported. v27.0 is the latest (see https://developers.facebook.com/docs/graph-api/changelog/).

### 2d. Connect

1. At https://marketing.p23africa.com/settings/social-accounts, click **Meta → Connect**.
2. Continue as yourself.
3. Choose **P23's Facebook Page and its Instagram account**, and allow every permission asked for.

Both accounts appear: the Facebook Page and the linked Instagram account.

**What you'll see:**
- **Facebook:** views, viewers, post engagements and new follows per day; followers; and recent posts with reactions, comments and shares.
- **Instagram:** daily views, reach, interactions and link taps; new followers per day; followers; and recent posts and reels with their views and interactions.
- **Retired metrics:** Meta has retired several metrics, for example Page `page_impressions`, replaced by `page_media_view`; see https://developers.facebook.com/documentation/pages-api/platforminsights/page/deprecated-metrics. If Meta retires another, the sync skips it and says so on the account in Settings, rather than failing.
- **Reconnecting:** Page tokens obtained this way don't expire. You only reconnect if someone removes the app, loses their Page role or changes their password.

---

## 3. LinkedIn Page

LinkedIn page statistics come from the **Community Management API**, which LinkedIn must approve. Per LinkedIn's documentation, request it on a **new app that has no other LinkedIn API products**.

Overview: https://learn.microsoft.com/en-us/linkedin/marketing/community-management/community-management-overview

1. **Create the app.** Go to https://www.linkedin.com/developers/apps/new and fill in:
   - App name: "P23 Marketing Engine"
   - LinkedIn Page: **P23 Africa**
   - Privacy policy URL
   - App logo

   Accept the terms and click **Create app**.
2. **Verify the app with the Page.** On the app's **Settings** tab, click **Verify** next to the company and send the link to a P23 LinkedIn Page admin. They open it and approve it.
3. **Request the API.**
   - On the **Products** tab, find **Community Management API** and click **Request access**.
   - Fill in the form: the use case is reading P23's own page analytics, read-only.
   - LinkedIn first grants the **Development tier**, which allows a limited number of calls a day; that is plenty for a daily sync.
   - Standard tier isn't needed for P23's own page. If LinkedIn later asks for it, its request form needs a short screencast of the use case.
4. **Add the callback URL.** Once approved, on the **Auth** tab, under **OAuth 2.0 settings → Authorized redirect URLs for your app**, add the LinkedIn callback URL from the table.
5. **Check the scopes.** Still on the **Auth** tab, under **OAuth 2.0 scopes**, confirm these appear:
   - `r_organization_social`
   - `rw_organization_admin`
   - `r_organization_followers`
6. **Copy the keys.** On the **Auth** tab, copy the **Client ID** and **Primary Client Secret**.
7. **Server keys:** add to `env/marketing.env`:
   ```
   LINKEDIN_CLIENT_ID=…
   LINKEDIN_CLIENT_SECRET=…
   LINKEDIN_API_VERSION=202611
   ```
   202611 is the current LinkedIn API version; see https://learn.microsoft.com/en-us/linkedin/marketing/versioning. LinkedIn retires each version after about a year. When syncs start failing with a version error, set this to a newer version from that page.
8. **Connect.** At https://marketing.p23africa.com/settings/social-accounts, click **LinkedIn → Connect** and sign in as a **P23 Page admin**.

**What you'll see:**
- Daily impressions, unique impressions, clicks, and engagements (clicks + reactions + comments + reposts, as LinkedIn counts them).
- New followers per day, total followers, and recent posts with their statistics.
- **Reconnecting:** LinkedIn tokens last **60 days**. Unless LinkedIn also grants the app refresh tokens, the account shows **Reconnect needed** after that. Click **Reconnect** in Settings, which takes a few seconds.

---

## 4. X

X now charges per API call, with prepaid credits and no subscription. Reading your own posts is billed as **Owned Reads, $0.001 per post** (1,000 posts for $1), when the X account that connects also owns the developer app. The daily sync reads at most 50 recent posts and the profile, roughly 1,500 reads a month, so **about $1–2 a month**.

Pricing: https://docs.x.com/x-api/getting-started/pricing. Overview: https://docs.x.com/x-api/getting-started/about-x-api

1. **Sign up as P23's X account.** Go to https://developer.x.com/ and sign up for developer access **while logged in as P23's X account**. This makes P23's own posts count as Owned Reads.
2. **Add credits.** In the developer console, add a payment method and a small credit balance, for example $5.
3. **Create the app.** Create a project and app, for example "P23 Marketing Engine".
4. **Set up user authentication.** In the app's **User authentication settings**, click **Set up** and choose:
   - App permissions: **Read**
   - Type of App: **Web App, Automated App or Bot** (a confidential client)
   - Callback URI / Redirect URL: the X callback URL from the table
   - Website URL: https://p23africa.com

   Click **Save**.
5. **Copy the keys.** Copy the **OAuth 2.0 Client ID** and **Client Secret**. These are not the API Key/Secret or the Bearer Token.
6. **Server keys:** add to `env/marketing.env`:
   ```
   X_CLIENT_ID=…
   X_CLIENT_SECRET=…
   ```
7. **Connect.** At https://marketing.p23africa.com/settings/social-accounts, click **X → Connect**, signed in to X as P23, and authorize the app.

**What you'll see:**
- Followers (recorded daily) and recent posts with impressions, likes, replies, reposts, quotes and bookmarks.
- **Per-post figures only:** X reports figures per post, not per day. A period's views and engagements therefore count the posts **published in that period**, with their lifetime figures so far. Follower change is worked out from the daily counts recorded since connecting.
- **Tokens:** X access tokens last 2 hours. The server renews them automatically on each sync.

---

## 5. TikTok

1. **Sign in.** Go to https://developers.tiktok.com/ and sign in. Use or create a developer account; P23's business email is best.
2. **Create the app.** Go to **Manage apps** (https://developers.tiktok.com/apps/), click **Connect an app**, and fill in:
   - Name: "P23 Marketing Engine"
   - Icon
   - Category
   - Description: read-only analytics of P23's own TikTok account
   - Terms of service URL and Privacy policy URL
   - Platform: **Web**, with website URL https://p23africa.com
3. **Add products.**
   - **Login Kit** (https://developers.tiktok.com/doc/login-kit-web): under Login Kit → **Redirect URI**, add the TikTok callback URL from the table.
   - **Display API**: TikTok's [Display API guide](https://developers.tiktok.com/doc/display-api-get-started).
4. **Scopes.** Add these:
   - `user.info.basic`
   - `user.info.profile`
   - `user.info.stats`
   - `video.list`

   For each, say what it's for: showing P23's follower count and video views in internal reports.
5. **Submit for review.** TikTok usually wants a short screen recording of the connect flow.
   - Before approval, the app's **Sandbox** can be used: add P23's TikTok account as a **target user** in the sandbox, then use the sandbox keys.
   - Whether TikTok's current sandbox allows these scopes isn't confirmed here; if it refuses, wait for approval.
6. **Copy the keys.** From the app's page (or its sandbox), copy the **Client key** and **Client secret**.
7. **Server keys:** add to `env/marketing.env`:
   ```
   TIKTOK_CLIENT_KEY=…
   TIKTOK_CLIENT_SECRET=…
   ```
8. **Connect.** At https://marketing.p23africa.com/settings/social-accounts, click **TikTok → Connect**, signed in to TikTok as P23, and authorize the app.

**What you'll see:**
- Followers (recorded daily) and recent videos with views, likes, comments and shares.
- **Per-video figures only:** like X, TikTok reports per video, so a period counts the videos **published in it**.
- **Tokens:** access tokens last 24 hours and are renewed automatically.

---

## Putting the keys on the server

The keys go in the Marketing Engine's env file on the droplet, never in the code repository.

1. Connect to the droplet:
   ```
   ssh -i ~/.ssh/p23_marketing_deploy root@144.126.227.55
   ```
2. Edit the env file:
   ```
   cd /opt/factory
   cp env/marketing.env env/marketing.env.bak-$(date +%Y%m%d%H%M)
   nano env/marketing.env
   ```
   Paste the lines for the platform(s) you set up at the end of the file and save.
3. Recreate the four marketing containers so they read the new keys. Nothing else on the droplet is touched:
   ```
   docker compose up -d --force-recreate --no-deps marketing-php marketing-queue marketing-scheduler marketing-engine-queue
   ```
4. Reload https://marketing.p23africa.com/settings/social-accounts. The platform now shows **Connect** instead of "Not set up on the server".

---

## After connecting

### What happens

1. Settings shows the account with **Fetching figures…** while the first sync runs. The first sync fetches the **last 90 days** and usually takes a minute or two.
2. The account then shows **Connected** with its last sync time.
3. The platform's page in **Analytics → Social media** fills in:
   - engagement rate
   - followers
   - views and engagements in the funnel
   - top posts
4. Every day at **04:20** the server re-fetches the **last 7 days**, because platforms revise recent figures. **Sync now** in Settings does the same for one account straight away.

### Account statuses

| Status | Meaning | What to do |
|---|---|---|
| **Connected** | Syncing normally | Nothing |
| **Connected**, with an amber note | The platform declined some metrics, for example a retired one; the rest synced | Nothing. The note names what's missing |
| **Reconnect needed** | The token expired or was revoked (LinkedIn every 60 days; a removed app; a lost Page role) | Click **Reconnect** |
| **Last sync failed** | The platform returned an error; the message is shown | Check the message. Often temporary; try **Sync now** later |

### Checking from the server

To run a sync immediately and print each account's result:

```
docker exec factory-marketing-php-1 php artisan social-accounts:sync --now
```

---

## Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| "redirect_uri mismatch", or the platform rejects the redirect | The callback URL in the platform app doesn't match exactly. Copy it again from the table above, with `https` and no trailing slash. |
| "Not set up on the server" after adding keys | The containers weren't recreated, or a variable name is misspelled. Repeat the server step. |
| Meta: no Instagram account appears | Instagram isn't a Professional account, or isn't linked to the Page. Or you didn't select it during **Connect**. Connect again and select both. |
| Meta: "No account was shared" | The signed-in person isn't an admin of the Page, or isn't in the Meta app's roles. |
| LinkedIn: 403 errors | Community Management API not approved yet, or the person connecting isn't a Page admin. |
| YouTube: subscribers show "—" | The channel hides its subscriber count (YouTube Studio → Settings → Channel → Advanced). |
| YouTube: reconnect every 7 days | The Google app is in **Testing**. Publish it at https://console.cloud.google.com/auth/audience. |
| X: requests fail with a payment error | Credit balance is used up. Top up in the X developer console. |
| Anything else | Settings shows the platform's own error message on the account. `docker logs factory-marketing-engine-queue-1` shows sync errors. |

---

## Settings you can change (`env/marketing.env`, optional)

| Variable | Default | Meaning |
|---|---|---|
| `SOCIAL_ACCOUNTS_INITIAL_DAYS` | 90 | Days fetched on first connect |
| `SOCIAL_ACCOUNTS_DAILY_DAYS` | 7 | Days re-fetched each day |
| `SOCIAL_ACCOUNTS_MAX_POSTS` | 50 | Recent posts kept per account |
| `META_GRAPH_VERSION` | v24.0 | Meta Graph API version |
| `LINKEDIN_API_VERSION` | 202611 | LinkedIn API version |

The daily metric names asked of Facebook and Instagram are in `backend/config/social_accounts.php`, so they can be changed without touching the code.

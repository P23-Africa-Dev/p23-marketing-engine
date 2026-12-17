# Connecting P23's social accounts

Analytics → Social media shows each platform's **views, engagement rate, followers and top posts** once P23's own account on that platform is connected in **Settings → Social accounts**. Until then, those cards show "—". Website visits and leads from social media are measured either way.

Each platform needs a one-time setup:

1. Create a developer app on the platform.
2. Put its keys in the server's `env/marketing.env` file.
3. Recreate the marketing containers.
4. Have an admin click **Connect** in Settings.

Access is read-only: nothing is ever posted. Tokens are stored encrypted, and **Disconnect** deletes the account and its figures.

## Callback URLs

Register this exact URL in each platform's app. It is also shown in Settings on every platform that isn't set up yet:

| Platform | Callback URL |
|---|---|
| Meta (Facebook + Instagram) | `https://<API host>/api/v1/social-accounts/oauth/meta/callback` |
| YouTube | `https://<API host>/api/v1/social-accounts/oauth/google/callback` |
| LinkedIn | `https://<API host>/api/v1/social-accounts/oauth/linkedin/callback` |
| X | `https://<API host>/api/v1/social-accounts/oauth/x/callback` |
| TikTok | `https://<API host>/api/v1/social-accounts/oauth/tiktok/callback` |

`<API host>` is the host in the server's `APP_URL`.

## 1. Meta: Facebook Page and Instagram

One connection covers both. P23's Instagram must be a Professional (Business or Creator) account linked to the Facebook Page.

1. At developers.facebook.com, create an app of type **Business** and add **Facebook Login for Business**.
2. Under Facebook Login → Settings, add the Meta callback URL to **Valid OAuth Redirect URIs**.
3. Request these permissions:
   - `pages_show_list`
   - `pages_read_engagement`
   - `read_insights`
   - `instagram_basic`
   - `instagram_manage_insights`
   - `business_management`

   Admins of the app can use them straight away. Anyone else needs App Review (Advanced Access) first.
4. Optional: create a Login for Business **configuration** with those permissions and use its id.

```
META_APP_ID=…
META_APP_SECRET=…
# optional
META_LOGIN_CONFIG_ID=…
META_GRAPH_VERSION=v24.0
```

The person connecting must be an admin of the Page. Page tokens obtained this way do not expire, so no reconnect is needed unless someone changes their password or removes the app.

## 2. YouTube

1. In Google Cloud Console, open the project used for Gmail sign-in, or create a new one.
2. Enable the **YouTube Data API v3** and the **YouTube Analytics API**.
3. On the OAuth consent screen, add these scopes:
   - `youtube.readonly`
   - `yt-analytics.readonly`
4. On the OAuth client (Web application), add the YouTube callback URL.

If no `YOUTUBE_*` keys are set, the Gmail client keys are reused (`GOOGLE_MAIL_CLIENT_ID` / `GOOGLE_MAIL_CLIENT_SECRET`). To use a separate client, set:

```
YOUTUBE_CLIENT_ID=…
YOUTUBE_CLIENT_SECRET=…
```

Sign in with the Google account that owns or manages P23's channel. For a Brand Account, choose the channel when Google asks.

YouTube's APIs don't provide thumbnail impressions or impression click-through rate, so the page never shows them.

## 3. LinkedIn Page

1. At linkedin.com/developers, create an app and link it to the P23 Africa company page. A page admin must verify it.
2. Request the **Community Management API** product. LinkedIn reviews this, and it can take a few days.
3. Under Auth, add the LinkedIn callback URL.
4. Once the product is approved, check that these scopes are listed:
   - `r_organization_social`
   - `rw_organization_admin`
   - `r_organization_followers`

```
LINKEDIN_CLIENT_ID=…
LINKEDIN_CLIENT_SECRET=…
# LinkedIn retires each monthly API version after about a year; update when calls start failing.
LINKEDIN_API_VERSION=202611
```

The person connecting must be an admin of the LinkedIn Page.

LinkedIn tokens last 60 days. Unless LinkedIn has granted refresh tokens to the app, the account shows "Reconnect needed" after that; click **Reconnect** in Settings.

## 4. X

1. At developer.x.com, create a project and app. Reading post metrics needs a paid API tier (Basic or above).
2. Under User authentication settings:
   - Turn on OAuth 2.0.
   - Set the type to **Web App (confidential client)**.
   - Set the permissions to Read.
   - Add the X callback URL.
3. Copy the OAuth 2.0 Client ID and Client Secret.

```
X_CLIENT_ID=…
X_CLIENT_SECRET=…
```

X reports figures per post only. A period's views and engagements are the lifetime figures of the posts published in that period. Follower change is counted from the daily follower count recorded since connection.

## 5. TikTok

1. At developers.tiktok.com, create an app and add **Login Kit**.
2. Request these scopes; TikTok reviews the app:
   - `user.info.basic`
   - `user.info.profile`
   - `user.info.stats`
   - `video.list`
3. Add the TikTok callback URL as the redirect URI.

```
TIKTOK_CLIENT_KEY=…
TIKTOK_CLIENT_SECRET=…
```

Like X, TikTok reports per video. Periods count the videos published in them.

## Applying the keys on the server

On the droplet, in `/opt/factory`:

1. Add the lines to `env/marketing.env`.
2. Recreate the marketing containers:

```
docker compose up -d --force-recreate --no-deps marketing-php marketing-queue marketing-scheduler marketing-engine-queue
```

The platform then shows a **Connect** button in Settings → Social accounts.

## Syncing

- **First connect:** fetches the last 90 days (`SOCIAL_ACCOUNTS_INITIAL_DAYS`).
- **Every day at 04:20:** fetches the last 7 days (`SOCIAL_ACCOUNTS_DAILY_DAYS`), because platforms revise recent figures.
- **Sync now:** queues the same 7-day fetch for one account.
- **Recent posts:** the latest 50 per account are kept with their lifetime figures (`SOCIAL_ACCOUNTS_MAX_POSTS`).
- **Missing metrics:** if a platform retires a metric, the sync skips it and says so on the account in Settings, rather than failing. Daily metric names are in `backend/config/social_accounts.php`.
- **Command line:** `php artisan social-accounts:sync --now` syncs every connected account immediately and prints the result.

# goodfolk

Employee-generated content for a small team. An admin posts something worth sharing, with suggested text for LinkedIn and X. Teammates edit the text to sound like themselves and share it from their own accounts in one click. A leaderboard shows who's sharing.

## Run it

```sh
npm install
cp .env.example .env   # fill in what you have; everything is optional
npm run dev
```

Open the app, create the first admin account, then invite teammates from **Team**. goodfolk doesn't send email: each invite gives you a one-time sign-in link to send over Slack or email. Admins can make a new link for anyone from the Team page.

Data lives in SQLite at `data/goodfolk.db`. OAuth tokens are encrypted with `APP_SECRET`, or with a key generated in `data/secret.key`.

## Two ways to share

**Open in LinkedIn / Open in X** works with no setup. It opens the network's composer with the text prefilled, and the teammate presses Post. goodfolk counts the click as a share.

**Post to LinkedIn / Post to X** posts directly through the API once a teammate connects their account under **Connections**. It appears when the matching client ID and secret are set.

## Set up the LinkedIn connector (about 15 minutes, no review)

1. Create an app at <https://www.linkedin.com/developers/apps>. LinkedIn requires a company Page to associate it with.
2. Under **Products**, add **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**. Both are self-serve.
3. Under **Auth**, add the redirect URL `BASE_URL/oauth/linkedin/callback`.
4. Copy the client ID and secret into `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`.

Limits: tokens last 60 days and self-serve apps get no refresh token, so teammates reconnect every two months. Reading posts back or getting per-post analytics needs LinkedIn's Community Management API, which requires a review.

## Set up the X connector (about 15 minutes, costs per post)

1. Create a project and app at <https://console.x.com> and buy credits. The X API is pay-per-use: $0.015 per post, or **$0.20 per post that contains a link**.
2. In the app's **User authentication settings**, turn on OAuth 2.0, choose **Web App** (confidential client) with **Read and write** permissions, and add the callback `BASE_URL/oauth/x/callback`.
3. Copy the OAuth 2.0 client ID and secret into `X_CLIENT_ID` and `X_CLIENT_SECRET`.

goodfolk refreshes X tokens itself, so teammates connect once.

## Layout

- `server.js`: routes and pages
- `db.js`: SQLite schema and token encryption
- `connectors/linkedin.js`, `connectors/x.js`: OAuth, publishing, and composer links per network. A new network is one more file with the same exports.

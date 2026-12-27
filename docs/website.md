# The public website

LIFEORA is a website of finished files, with Supabase behind it. Anyone can use it in a browser, without GitHub, an APK or a store.

After every change to `main`, GitHub runs all checks. Only if they pass does it build the website, publish it on Cloudflare and open the published pages to check them (`.github/workflows/ci.yml`).

## Why not GitHub Pages

- On GitHub's free plan, Pages needs a public repository. This one is private.
- [GitHub's rules](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) say not to use Pages for sending passwords. LIFEORA has a sign-in.
- All project sites of one GitHub account share one address, so another project's page could read the sign-in that LIFEORA saves in the browser.
- Pages cannot send security headers, and answers a refreshed page such as `/study` with an error status.

## Set it up once

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up). Open **Workers & Pages** once and choose a subdomain; the website becomes `https://lifeora.<subdomain>.workers.dev`.
2. Copy the **Account ID** shown on that page.
3. Under **My Profile > API Tokens**, create a token from the template **Edit Cloudflare Workers**, for this account only.
4. In this repository on GitHub, open **Settings > Secrets and variables > Actions**.

   | Tab | Name | Value |
   |---|---|---|
   | Secrets | `CLOUDFLARE_API_TOKEN` | The token. It is secret: paste it only here |
   | Variables | `CLOUDFLARE_ACCOUNT_ID` | The account ID |
   | Variables | `VITE_SUPABASE_URL` | Project URL, as in `web/.env.local` |
   | Variables | `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key, as in `web/.env.local` |
   | Variables | `VITE_CONTACT_EMAIL` | Public address for the privacy policy |

5. Under **Actions > CI**, choose **Run workflow**. The address is in the summary of the run.
6. Tell Supabase the address, or links in emails lead to the wrong place: in `supabase/config.toml`, set `site_url` to it, add its `/login` and `/reset-password` to `additional_redirect_urls`, and run `npx supabase config push`.
7. Connect an SMTP provider in Supabase under **Authentication > Emails**. Until then, only members of your Supabase team receive the confirmation email, so nobody else can register.

Never add the Supabase secret key, the `service_role` key or the database password to GitHub or Cloudflare. The website does not need them.

## Check it

In `web/`, `npm run check:site -- https://address` opens the pages directly and checks files, headers and policy. It signs in nowhere.

To try the finished website on this computer: `npm run build`, then `npx wrangler dev`.

## Go back to an earlier version

In Cloudflare, open **Workers & Pages > lifeora > Deployments** and choose **Rollback**. The database is not affected.

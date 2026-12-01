# trucks.stevensauto.com: developer handoff

## Quick start (what we need set up)

1. **Host the site** at `trucks.stevensauto.com`. The folder is ready for Cloudflare Pages (steps below). To host it on your own server instead, serve `public/` as static files and port `functions/api/lead.js` + `lib/relay.js` to your stack. It's plain Fetch-API JavaScript and works as-is on Workers, Vercel or Netlify.
2. **Connect the form to DriveCentric.** The form posts JSON to `/api/lead`. The handler validates it, builds an ADF/XML lead and emails it to the store's DriveCentric ADF intake address. Set `DRIVECENTRIC_ADF_EMAIL`, plus an email-sending service (`POSTMARK_TOKEN` and `FROM_EMAIL`, or swap in your own provider in `sendEmail()`). OCM will send the DriveCentric address separately.
3. **Install Google Analytics.** Add the standard GA4 `gtag.js` snippet to the `<head>` of both pages (`public/section-179/index.html` and `public/financing/index.html`), using Measurement ID **G-2RL7PQ34BF**. The pages already push all events to the dataLayer. OCM handles the GA4 key events, custom dimensions, conversions and testing once the tag is live.


This folder is one Cloudflare Pages project. It contains:

- `public/section-179/`: the landing page, with review notes and demo labels removed. The form posts to `/api/lead`.
- `public/_redirects`: short links for the QR codes (`/tv` and `/social`). They redirect to the page with tracking tags attached.
- `functions/api/lead.js` + `lib/relay.js`: the form handler. It sends each lead into DriveCentric as an ADF/XML email through Postmark.
- `assets/`: QR codes and video end cards.

## 1. Accounts (if hosting on Cloudflare)

- **Cloudflare:** a free account.
- **Email sending:** the form handler uses Postmark by default (verify a sender address on a domain you control). To use another provider, replace the `sendEmail()` function in `lib/relay.js`.

## 2. Deploy

```bash
npm i -g wrangler
wrangler login
cd stevens-trucks
wrangler pages project create stevens-trucks --production-branch main
wrangler pages deploy public --project-name stevens-trucks
```

Note the `*.pages.dev` address the deploy prints. It's normally `stevens-trucks.pages.dev`. If that name is taken, Cloudflare adds a suffix; update `ALLOWED_ORIGINS` in `wrangler.toml` to match.

## 3. Secrets (DriveCentric + email)

```bash
wrangler pages secret put DRIVECENTRIC_ADF_EMAIL --project-name stevens-trucks
wrangler pages secret put POSTMARK_TOKEN --project-name stevens-trucks
wrangler pages secret put FROM_EMAIL --project-name stevens-trucks
wrangler pages secret put NOTIFY_EMAIL --project-name stevens-trucks   # optional copy to sales manager
```

Redeploy after setting the secrets.

## 4. Custom domain (order matters)

1. In the Cloudflare dashboard, go to Workers & Pages → stevens-trucks → Custom domains → **Set up a custom domain**, and enter `trucks.stevensauto.com`.
2. Send Stevens' IT the record Cloudflare shows. It will be:

| Type | Name | Target | TTL |
|---|---|---|---|
| CNAME | `trucks` | `stevens-trucks.pages.dev` | Auto / 3600 |

3. Cloudflare issues the SSL certificate automatically once the record resolves, usually within minutes to a few hours.

Adding the domain in Cloudflare first, before the DNS record goes in, avoids certificate errors.

## 5. Tracking

- Install GA4 with Measurement ID **G-2RL7PQ34BF** on both pages (see the quick start, step 3).
- Events already pushed to the dataLayer: `cta_click`, `call_click`, `text_click`, `inventory_click`, `vehicle_interest_select`, `form_start`, `form_error`, `calculator_use`, `generate_lead` (only after `/api/lead` confirms the lead was sent) and `form_submit_failed`. Each carries `ab_variant`.
- QR traffic arrives tagged `utm_source=tv|social`, `utm_medium=qr`, `utm_campaign=s179_fall_2026`. The same tags are written into each DriveCentric lead.

## Pages

- `/section-179/`: the landing page.
- `/financing/`: Ford Pro FinSimple commercial financing page, with links to Ford's official guides.
- `/tv`, `/social`: QR short links.

## A/B test (built in)

Each visitor is randomly assigned, 50/50, to **version A** (truck photo in the right third of the top section) or **version B** (quote form in the right third). The assignment sticks for that visitor on return visits.

- Every dataLayer event carries `ab_variant` (`a` or `b`), so the versions can be compared in GA4 (OCM sets this up).
- Each DriveCentric lead includes "Landing page version: A/B" in the comments.
- Preview a version with `?v=a` or `?v=b`.
- To stop the test, set `abTest: false` in `CONFIG`. The page then always shows version A. To keep the winner as the default, swap which version is the default in the template.
- Rule of thumb: let the test run until each version has at least 30 to 50 quote requests before declaring a winner.


# After buying the domain

A checklist for Daily League's own address, `dailyleague.app` (bought on Vercel, Dec 2026, auto-renew on).

**Status (18 Dec 2026):** steps 1 and 2 are done and the site is live at https://dailyleague.app. The login carry-over
was checked on a real phone. Still to do: password reset emails (steps 3–6). Until then, recovery codes still work.

Claude can do steps 4 (records), 5 and 7 through the Vercel connection; steps 3 and 6 need you.

## 1. Buy and connect the domain ✅ Done
- Vercel → project `daily-league` → Settings → Domains → buy `dailyleague.app`.
  Vercel needs the registrant's name, email, phone and postal address. Auto-renew is on by default.
- Add `dailyleague.app` (and `www.dailyleague.app` redirecting to it) to the project.
- Set the environment variable `CANONICAL_HOST` = `dailyleague.app` (Production) and redeploy. This switches on
  the move: anyone who opens `dailyleague.vercel.app` or `daily-league-alpha.vercel.app` (an open tab, a
  bookmark, the home-screen app, an old link) is sent to the same page on `dailyleague.app`, **still logged in**.
  Score posts from a tab left open on the old address still go through, and the move happens on their next page.
- Links in emails and push notifications use Vercel's production domain automatically.
- Done: `www.dailyleague.app` forwards to `dailyleague.app`; `CANONICAL_HOST` and `APP_URL` are set in Production.

## 2. Tell friends ✅ Done
- Nobody needs to log in again. Installed home-screen apps keep working (they open the old address and get moved),
  but it's tidier to remove and re-add them from the new address.
- Push notifications are tied to the address by the browser, so they can't carry over. People who had them on see a
  one-time "Tap to switch your reminders back on" card on Today after the move.

## 3. Create a Resend account (you)
- Sign up at resend.com (free tier: about 3,000 emails a month).
- Domains → Add domain → `dailyleague.app`. Resend shows 3–4 DNS records (TXT/MX/CNAME).

## 4. Add Resend's DNS records
- Vercel → Domains → `dailyleague.app` → DNS records: add each record Resend lists, then press
  Verify in Resend. (Record values aren't secret; Claude can add them if you paste them.)

## 5. Environment variables (Vercel → project → Settings → Environment Variables, Production)
| Name | Value | Who |
|---|---|---|
| `RESEND_API_KEY` | API key from Resend → API Keys | **You** (it's a secret: don't paste it into chat) |
| `EMAIL_FROM` | `Daily League <hello@dailyleague.app>` | Claude or you |
| `APP_URL` | `https://dailyleague.app` | ✅ Already set |

Already set: `DATABASE_URL`, `ADMIN_USERNAMES=moppy11`, `CONTACT_EMAIL`, `CRON_SECRET`, `CANONICAL_HOST=dailyleague.app`, `APP_URL`.

## 6. Check it works (you)
- Redeploy (Deployments → latest → Redeploy) so the new variables are picked up.
- Log out, press "Forgot your password?", and confirm the email arrives (check spam the first time).

## 7. Nice to have afterwards
- One-tap sign-in (suggested in an outside review): "Sign in with Google" needs a free Google Cloud
  OAuth app with the domain as its redirect address; "magic link" sign-in by email needs Resend set up
  (steps 3–6). Either cuts sign-up friction for friends opening an invite on their phone. If the app ever
  goes to the App Store with Google sign-in, Apple also requires "Sign in with Apple".
- Link previews already work and switch to the new address automatically; after the move, re-share an
  invite link in a chat to check the preview.
- If you later go for the App Store: Apple needs a support URL and privacy policy URL on the
  domain (`/privacy` already exists).

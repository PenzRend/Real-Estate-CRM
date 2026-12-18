# Pilot launch: 15 January 2027

Decided 2026-12-18. Pilot testers get access on 15 January 2027; until then
applications are collected, nobody gets in early, and nothing is paid for
before it is needed. Price after the pilot: 9,900 Ft / user / month, VAT
included (about 7,795 Ft net).

Owner: **you** = Géza, **dev** = done in the codebase (Claude).

## 1. Pilot application (now – 22 Dec)

Live since 2026-12-18: nobody is accepted from the form. You pick about 10
testers by hand; they get a "you're in" email without a code, and the codes
go out on 15 Jan at 10:00.

- [x] dev: switch off immediate auto-accept on production (migration `20261218100000_pilot_selection`).
- [x] dev: homepage and form texts: the pilot starts on 15 January, testers are picked by hand; "egy munkanapon belül" removed, FAQ and steps match.
- [x] dev: confirmation email right after applying, through Brevo from the flavio.hu domain ("Pilot visszaigazolás" template or built-in text, with a copy of the accepted terms; replies go to info@).
- [ ] you: Brevo API key into Vercel (`BREVO_API_KEY`, and `.env.local` for dev); check the sender `noreply@flavio.hu` is allowed in Brevo. Until then applicants get no confirmation (Admin shows a warning).
- [x] dev: Admin "Kiválasztás" sends the "Pilot kiválasztás" email (no code allowed) and marks the applicant "Kiválasztva".
- [x] dev: codes to all selected testers automatically on 15 Jan 10:00 (start time editable in Admin), plus a "Kódok kiküldése most" button; push to you with the result.
- [x] ~~dev: "first 10 automatically"~~ decided: no automatic acceptance, you choose every tester.
- [x] dev: two-step form: page 2 explains what happens and requires the test-product, confidentiality and closing-feedback-call acknowledgments; accepted version and time shown on the application in Admin.
- [ ] you: create the "Pilot kiválasztás" and "Pilot elfogadása" templates (and optionally "Pilot visszaigazolás") in Admin → Megkeresések → Sablonok (prefilled texts are there).
- [ ] you: keep your mailbox connected in Flavio (selection emails and codes go out from it).
- [ ] you: collect testers (outreach tab, personal contacts) and select about 10.
- [ ] you: lawyer review of the form's acknowledgment texts (`src/lib/outreach/pilot-terms.ts`).

## 2. AI provider (now – 31 Dec)

Groq's paid tier can't be bought; Mistral is the candidate (one provider for
text, speech and ID scan, EU, pay as you go, ~400 Ft / typical user / month).

- [ ] you: Mistral account (console.mistral.ai), card, accept the DPA, check that training on data is off, ask support for zero retention. API key into `.env.local` on dev (not in chat).
- [ ] dev: test Hungarian: dictation and a call recording with Voxtral; 15–20 reply drafts, summaries and form fills with Small 4, side by side with Groq.
- [ ] dev: if it passes: switch config (reasoning off for Mistral, transcription settings, ID scan model), privacy notice + processor list (Groq out, Mistral in), env checklist in Admin.
- [ ] fallback if Hungarian fails: OpenAI (same work, US processing).

## 3. Paid plans (now – 10 Jan)

Payments are switched off (`PAYMENTS_ENABLED`). Everything below gets ready
and tested on dev; it goes live after the pilot, not on 15 Jan.

- [ ] dev: plan price 9,900 Ft/month VAT included (check the `plans` row on production, yearly price: your call); show it on /billing.
- [ ] dev: what happens at day 30 of a pilot: reminder emails before the end, then the paywall; data kept, nothing deleted.
- [ ] dev: test the Barion flow end to end in Barion's test mode on dev (checkout, recurring charge, failed card, cancellation).
- [ ] you: Barion live account active, shop approved.
- [ ] you + accountant: invoicing. Today invoice numbers are recorded by hand in Admin; decide manual vs. automatic (e.g. Számlázz.hu / Billingo integration = dev work).
- [ ] dev: ÁSZF price and payment sections reviewed for the 9,900 Ft plan.
- [ ] you: pilot agreement (limitation of liability, what happens to data after the pilot). Test product and confidentiality are already acknowledged on the application form. Lawyer to review.

## 4. Infrastructure (13–14 Jan, right before access)

- [ ] you: Supabase Pro (daily backups + DPA). ~9,000 Ft/month.
- [ ] you: Vercel Pro. ~7,200 Ft/month. (Until then the GitHub repo must stay public: Hobby blocks deploys of my commits from a private repo.)
- [ ] dev: put the Mistral settings live, remove `AI_FALLBACK_*`, run migrations if any, smoke test production.

## 5. Launch day, 15 Jan

- [ ] dev: check that the 10:00 code run went out to every selected tester (automatic; "Kódok kiküldése most" as backup).
- [ ] you: welcome call or short onboarding video for testers.
- [ ] dev: watch errors, AI limits and costs for the first week.

## Monthly cost during the pilot (≈10 testers)

Supabase Pro ~9,000 Ft + Vercel Pro ~7,200 Ft + Mistral ~4,000–12,000 Ft
≈ **20,000–28,000 Ft**. Three paying users cover it.

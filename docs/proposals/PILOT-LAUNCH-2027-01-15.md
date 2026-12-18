# Pilot launch: 15 January 2027

Decided 2026-12-18. Pilot testers get access on 15 January 2027; until then
applications are collected, nobody gets in early, and nothing is paid for
before it is needed. Price after the pilot: 9,900 Ft / user / month, VAT
included (about 7,795 Ft net).

Owner: **you** = Géza, **dev** = done in the codebase (Claude).

## 1. Pilot application (now – 22 Dec)

The form on flavio.hu works, but it promises a code "within one working day"
and the first 10 applicants get a code by email immediately. Both have to
change, or testers get in on the free tiers before 15 Jan.

- [ ] dev: switch off immediate auto-accept on production (Admin → pilot settings). Needs your OK: production setting.
- [ ] dev: homepage and form texts: the pilot starts on 15 January; we email every applicant before then. Remove "egy munkanapon belül"; FAQ and "Kérj meghívót" step to match.
- [ ] dev: confirmation email to the applicant right after applying ("megkaptuk, január 15-én indulunk"), from a template you can edit in Admin.
- [ ] dev: Admin: send the codes to all accepted applicants in one go on launch day (instead of one by one), with the "Pilot elfogadása" template.
- [ ] dev: decide what "first 10 automatically" means now: the first 10 applicants are accepted automatically but get their code on 15 Jan, the rest wait for your review. (Your call.)
- [ ] you: collect testers (outreach tab, personal contacts).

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
- [ ] you: pilot agreement (limitation of liability, test product, what happens to data after the pilot). Lawyer to review.

## 4. Infrastructure (13–14 Jan, right before access)

- [ ] you: Supabase Pro (daily backups + DPA). ~9,000 Ft/month.
- [ ] you: Vercel Pro. ~7,200 Ft/month.
- [ ] dev: put the Mistral settings live, remove `AI_FALLBACK_*`, run migrations if any, smoke test production.

## 5. Launch day, 15 Jan

- [ ] dev: send codes to accepted applicants (bulk send).
- [ ] you: welcome call or short onboarding video for testers.
- [ ] dev: watch errors, AI limits and costs for the first week.

## Monthly cost during the pilot (≈10 testers)

Supabase Pro ~9,000 Ft + Vercel Pro ~7,200 Ft + Mistral ~4,000–12,000 Ft
≈ **20,000–28,000 Ft**. Three paying users cover it.

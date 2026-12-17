# Career Studio — App Stores + $10/mo Subscription + AI Learning Synopsis

Dec 15, 2026. How it would work end to end.

## 1. Getting into the stores

- Developer accounts: Apple $99/year, Google Play $25 one-time.
- You do not need to rebuild natively. Wrap the existing web app with Capacitor
  (or rebuild key screens in React Native/Flutter later). One codebase, two stores.
  Apple rejects pure website wrappers with no native value (guideline 4.2), so add
  native touches: push notifications (job alerts, interview reminders), share sheet,
  offline saved resumes, biometric sign-in.
- Store review requirements you currently lack and must add first:
  privacy policy + terms URLs, in-app account deletion, support contact,
  data-safety/privacy labels (resume + email data, OpenAI processing),
  Sign in with Apple if you offer Google sign-in on iOS,
  demo account for reviewers, screenshots, age rating.
- Google Play new personal accounts may need closed testing with testers before
  production release — budget 2-4 weeks for both reviews.

## 2. The $10/month subscription

- Digital subscriptions inside the apps must use Apple In-App Purchase (StoreKit)
  and Google Play Billing. You cannot put a Stripe checkout inside the iOS app for
  the same digital service. (Web checkout on your site is separate and cheaper.)
- Use RevenueCat (free under $2.5k/mo revenue) to handle both stores, receipts,
  trials, refunds, and entitlement sync to your backend. Your backend stores one
  flag per user: plan = free | pro, source = apple | google | web, expiry date.
  The same account then works on web + iOS + Android.
- Money math at $10/mo:
  - Apple Small Business Program (under $1M proceeds, enroll — not automatic):
    15% cut, you keep $8.50. Without it 30% in year one ($7.00), 15% after.
  - Google Play subscriptions: 15% (10% service + 5% billing in US), keep $8.50.
  - Web (Stripe): ~2.9% + $0.30, keep ~$9.41. Encourage web signup where allowed.
  - Taxes: stores collect/remit sales tax/VAT for you in most regions.
- Free vs Pro gating (keep the honest-tailoring wedge free to try):
  - Free: 2 tailored resumes (guest), then account with daily fair-use AI limit,
    job search, first lesson steps, basic interview questions.
  - Pro $10/mo: unlimited tailoring (fair-use cap), full Learn + AI synopsis,
    interview prep with feedback, Network AI messages, job-email tracking,
    priority processing. Offer 7-day free trial — stores handle it.
- Churn reality: job seekers cancel when hired. That is fine — price for bursts:
  $10/mo, plus later a $79/year plan for career changers. Expect most users to stay
  1-3 months; lifetime value ~$17-25 net. Acquisition must be cheap (SEO, reels,
  communities), not paid ads.

## 3. AI skill-based learning synopsis — how it works

User picks a target role/skill (or it is inferred from resume + saved jobs).
Pipeline:
1. Skill extraction: parse resume into skills with evidence (already done: 59 skills).
2. Target skill graph: for the chosen role, a curated graph of required skills
   (e.g. Senior .NET: C#, ASP.NET Core, EF Core, SQL tuning, Angular, Azure,
   system design, behavioral). Curate top 20 roles by hand; AI fills long tail.
3. Gap analysis: match user skills vs graph -> have / partial / missing, ordered
   by job-market frequency (from your Find-jobs listings) and interview weight.
4. Synopsis generation: AI writes a personal study plan — modules in order, each
   with: why it matters for this role, what to learn (concepts, not fluff),
   estimated hours, a practice task, and 3 interview questions to self-test.
   Map modules to your existing lessons where they exist; generate the rest.
5. Caching + cost control: cache synopses by (role + skill-set hash); regenerate
   only when resume/role changes. One generation per user per role keeps AI cost
   to cents. This is a Pro feature, so cost sits inside the $8.50 net.
6. Progress loop: check off modules, quiz/flashcard checks, re-run gap analysis
   after adding a job or updating resume; show readiness % per role.
7. Guardrails: same honesty rule — synopsis is a study plan, not a credential;
   never add unlearned skills to the resume automatically. When a module is
   completed, offer "add to resume" only with user confirmation (your Yes/No pattern).

Example: user chooses "Senior .NET Developer". Synopsis: Week 1 system design
basics (your existing course), Week 2 SQL tuning deep-dive (partial skill),
Week 3 Azure services gaps, Week 4 behavioral stories from their own experience.
Each module ends with interview questions tied to jobs they saved.

## 4. Build order

1. Privacy/terms/footer + account deletion (needed for stores and web trust).
2. Entitlement backend (plan flag) + RevenueCat + StoreKit/Play Billing products.
3. Capacitor wrapper + native touches (push, share, offline).
4. Skill graph for top 5 roles + synopsis generation + caching (Pro gate).
5. Closed testing (Google) + TestFlight (Apple), fix review feedback, launch.

## 5. Before charging

Get your own legal and tax advice on how to structure income from subscriptions before charging money.

## Auto-apply (Tsenta model) — assessment Dec 15, 2026

How Tsenta works: YC-backed agent watches ~50,000 company career pages, tailors
resume/cover letter, signs in/creates account on employer's ATS (30+ systems),
fills fields, drafts screening answers, submits from its cloud. 25 free, then
$19/600, $39/1,500, $99/4,500 applications; hands-off Auto Apply only on $99 Power
(match threshold, daily cap up to 150, per-company limit, pause after interview).
Lower tiers: user approves each role (tap or yes by text).

Risks: LinkedIn/Indeed prohibit bots automating their apply flows (account
restriction risk) — employer-site application avoids that. ATS/employer side:
Greenhouse/Ashby spam caps and reject-as-spam, fraud guidance flags bulk/bot
applications; screening-question wrong answers (work authorization!) are the
biggest user harm; AI-invented claims; duplicate applications.

Recommendation for Career Studio: adopt review-first "assisted apply", not blind
auto-apply. It fits the honesty brand and the $10 price (volume auto-apply at
2-3 cents/application is a scale/infra game Tsenta already plays).
- Phase 1: one-tap apply queue — matched jobs, tailored resume ready, screening
  answers drafted from profile, user reviews and taps Submit; Career Studio fills
  and submits on employer ATS (start Greenhouse, Lever, Ashby, Workable forms).
- Guardrails: match threshold, daily cap (e.g. 10), per-company limit, dedupe,
  never auto-answer work-authorization/sponsorship without explicit profile answer,
  show every answer before submit, pause on interview, full audit log + screenshots.
- Phase 2 (only with data): optional auto-submit for high-match roles within
  user-set filters, still capped, still honest-resume only.
- Pricing: assisted apply inside $10 Pro with monthly cap (e.g. 100 submissions);
  do not promise thousands.

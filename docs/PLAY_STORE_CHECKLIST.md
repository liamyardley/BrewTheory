# Getting BrewTheory on the Play Store

The plan: friends and family first (who also count as the closed test Google
requires), then an open invitation to coffee lovers on Reddit. Everything is run
from one dedicated email. No company until there's money involved.

Tick items off as you go (`- [x]`). Items marked **(me)** are code or build
work I can do; the rest need you, your accounts or your cards.

---

## 0. Decide first (these are hard to change later)

- [x] **App name: BrewTheory** (December 2026). "BrewLab" was taken on the
      Play Store by two coffee apps. Checked: no app called BrewTheory; a
      London coffee roaster called Brew Theory exists (company registered
      September 2026, `brewtheory.coffee`). Accepted, as it's a café/roaster,
      not an app. Store title: **BrewTheory: Coffee Journal**, one word, to
      set it apart.
  - [ ] Optional: a quick UK IPO trademark search for "Brew Theory", to see
        whether the roaster has registered it, and in which classes.
  - [x] **(me)** Renamed in the app, its install details and the docs. Internal
        names (database, storage keys, Drive backup file) stay `brewlab`, so
        existing data and backups still work.
  - [ ] Google Cloud → OAuth consent screen: change the app name to BrewTheory.
- [ ] **Domain.** `brewtheory.app` looked free in December 2026 (`.com` and
      `.coffee` are taken). Prefer `.app` over `.xyz`: it always uses HTTPS
      (which the Play Store wrapper needs), looks more trustworthy in a
      store listing, and `.xyz` is often associated with spam. Check the
      **renewal** price, not just the first-year deal.
- [x] **Package name: `uk.brewtheory.app`** (December 2026), the domain
      backwards. It can **never** be changed once published.
- [ ] **AI for the public launch.** Recommended: bArIsta's AI stays "bring your
      own OpenRouter key" (hidden until a key is added). Everything else is
      free and works offline. Paid AI comes later (section 9).

## 1. One email for everything

- [x] Create a dedicated Google account for BrewTheory:
      **`brewtheory.app@gmail.com`** (December 2026).
- [ ] Turn on 2-step verification for it (an authenticator app or passkey,
      not SMS only), with a strong password.
- [ ] Save its recovery codes somewhere safe, offline.
- [ ] Use this account for:
  - [ ] Google Play Console **as an admin user** on your personal developer
        account (see section 5)
  - [ ] Google Cloud (the Drive sign-in project): add it as **Owner** of
        the existing project, so it isn't tied to your personal account
  - [ ] the domain registrar
  - [ ] OpenRouter, if the app ever pays for AI itself (section 9)
  - [ ] the support address shown on the store listing (it's public)
- [x] `hello@brewtheory.uk` forwards to this Gmail (Cloudflare Email
      Routing, December 2026). It's the public address in the app, on the
      website and for the store listing. DNS checked 12 December 2026: MX,
      SPF, DKIM and DMARC all correct.
- [x] Test it: from your personal email, send a message to
      `hello@brewtheory.uk` and check it arrives in this Gmail (look in Spam
      the first time). If not, check Cloudflare → Email → Email Routing:
      the rule `hello@` → this Gmail is on and the destination is **Verified**.
- [ ] Send as `hello@brewtheory.uk` too (later). Gmail's "Send mail as" works,
      but the domain's DMARC record (`p=reject`) and SPF must allow Gmail first,
      or replies bounce; a free Zoho Mail mailbox is the cleaner option.
- [ ] Keep the GitHub repo on your account for now; a GitHub organisation
      can come later if others ever help.

## 2. Domain and a one-page site

- [x] Buy the domain with the BrewTheory email: **brewtheory.uk** (Cloudflare,
      auto-renew on, December 2026).
- [x] DNS at Cloudflare, all "DNS only": four `A` and four `AAAA` records for
      GitHub Pages, `www` CNAME to `liamyardley.github.io`. DNSSEC on.
- [x] Point it at GitHub Pages (custom domain on the repo, HTTPS on).
      Hosting stays free. The website is at the root (`site/`), the app at
      `/app/`.
- [ ] Move your own data across: back up to Drive on the old address, install
      from brewtheory.uk, restore. (A new address is a new app to the phone.)
- [x] Add the new address in Google Cloud → OAuth client →
      **Authorised JavaScript origins**, or Drive sign-in will stop working.
- [x] **(me)** A simple home page: what BrewTheory is, screenshots, "Get it on
      Google Play" (coming soon) and "Open the app" (for iPhone users and
      Reddit readers without Android). In `site/`; screenshots from sample
      data, originals in `branding/screenshots/`.
- [x] **(me)** Privacy policy written, in the app at `#/privacy` (done
      December 2026; reachable from Settings → About).
- [x] **(me)** The same privacy policy as a plain page on the website,
      https://brewtheory.uk/privacy/
      (Google Play and Google's sign-in want a normal web address). It says:
  - your coffee log stays on your device
  - Google Drive backup is optional and goes to a private app folder in *your* Drive
  - bArIsta's AI is optional; with it on, coffee details and bag photos go to
    OpenRouter and the AI providers it uses
  - there are no ads, no analytics and no tracking
  - how to delete everything (Settings → Delete everything; Delete Drive backup)
  - the contact email
- [x] **(me)** `/.well-known/assetlinks.json` on the domain (proves the
      app and site belong together), in `site/.well-known/`.

## 3. Get the app ready for strangers

- [x] **(me)** First-run welcome that explains the app in two lines and
      what's optional (Drive, AI).
- [x] **(me)** bArIsta's AI buttons stay hidden until a key is added; hints
      link to a "Setting up bArIsta's AI" help page (`#/help/ai`).
- [x] **(me)** A "Report this answer" link on starting recipes and dial-in
      help. Google Play's policy on AI-generated content expects a way to
      flag bad output. It emails the support address with the answer.
- [x] **(me)** "Send feedback" in Settings → About (opens an email to support).
- [x] **(me)** An About page: version, privacy policy, AI help, credits
      (flavour wheel licence, Natural Earth, Gemma via OpenRouter).
- [x] **Support address set** to `hello@brewtheory.uk` in
      `src/config.ts`, so Send feedback and Report this answer now show.
- [ ] **Flavour wheel licence, before the public launch:** CC BY-NC-ND 4.0
      is non-commercial *and* "no derivatives", and BrewTheory reshapes the
      wheel into its own picker. Email the SCA from the BrewTheory address to
      ask whether a free app may use it like this. If not, **(me)** write an
      original flavour list.
- [x] **(me)** Version bumped to 1.0.0 for the first store release
      (shown in Settings and About).
- [ ] Check the 14 † facts in `docs/BARISTA_PLAN.md` (currently left out).
- [x] Check nothing personal is in the repo: the `personal/` folder stays
      gitignored and no keys are in the history (both checked December 2026;
      re-check just before launch).
- [ ] Google Drive sign-in for the public:
  - [ ] OAuth consent screen: app name, logo, home page and privacy policy
        on the new domain, support email = the BrewTheory email.
  - [ ] Closed test (step 6): leave it in **Testing** and add each tester's
        Google email as a test user (limit 100).
  - [ ] Before the Reddit launch: switch to **In production**, and complete
        any verification Google asks for. BrewTheory only uses `drive.appdata`,
        the narrowest Drive scope.

## 4. Wrap it for Android (Trusted Web Activity)

- [x] **(me)** Android project generated with Bubblewrap in `android/`
      (settings in `android/twa-manifest.json`; how to rebuild in
      `android/README.md`).
- [x] **(me)** Signed app bundle built: `android/app-release-bundle.aab`
      (not committed; upload it to Play).
- [ ] Keep the **upload key** safe: `Documents\BrewTheory-signing\` holds the
      keystore and a README with its password. Move the password into a
      password manager and back the folder up somewhere other than this
      computer. Let Google hold the real signing key (Play App Signing).
- [x] **(me)** Upload key fingerprint in `assetlinks.json`.
- [ ] After the first upload: Play Console → Test and release → App
      integrity → copy the **app signing key** SHA-256 and send it to me to
      add to `assetlinks.json`. Until then the Play-installed app shows a
      browser bar.
- [ ] Install on your phone and check: no browser bar, works offline,
      camera scan works, Drive sign-in works **inside the installed app**.
      (Google's sign-in pop-up opens in a Chrome tab and returns to the app,
      which is allowed in a Trusted Web Activity, unlike a plain WebView.)

## 5. Google Play Console

- [x] Sign up with **your personal Google account** as a **personal**
      developer account ($25, once, and it covers any future apps too).
      Turn on 2-step verification on that account first. Verify identity
      (photo ID, and proof of address may be asked for) and contact details.
      Verified 14 December 2026.
- [ ] **Developer name**: "BrewTheory" (or a studio name if you plan other
      apps). It can differ from your legal name; changes are reviewed.
- [ ] **Trader status** (asked because the app is offered in the UK and EEA):
      declare **not a trader** while BrewTheory is free with no ads or sales.
      Non-traders show only their email and country. If you add the paid AI
      tier, you become a trader and your name, address and phone are shown,
      so use a business address and number by then.
- [ ] Check Play Console → **Play developer profile** to see exactly what is
      public, and set the developer email to `hello@brewtheory.uk`.
- [ ] Users and permissions → invite the BrewTheory Gmail as an **admin**,
      so the business account can manage the app too.
- [ ] Later, if you form a company: open an organisation account and
      transfer the app to it (Play supports app transfers).
- [ ] Create the app: name, default language (English UK), app, free.
      **Every answer for the forms below is in `docs/PLAY_STORE_LISTING.md`.**
- [ ] Store listing:
  - [x] Short and full descriptions **(me)**: in `PLAY_STORE_LISTING.md`
  - [x] Icon 512 × 512: `branding/play-store-icon-512.png`
  - [x] Feature graphic 1024 × 500: `branding/play-feature-graphic-1024x500.png`
  - [x] Eight phone screenshots, 1080 × 1920 **(me)**:
        `branding/play-screenshots/`
  - [ ] Category: Food & Drink. Contact email, website, privacy policy URL.
- [ ] App content ("Set up your app" on the dashboard; every item must be
      done before even a closed test can be published):
  - [ ] Privacy policy URL (needed for closed testing too)
  - [ ] Data safety form: answers in `PLAY_STORE_LISTING.md`. Google counts
        data as collected when it leaves the phone, so Drive backup and the
        AI features must be declared (optional, for app functionality).
  - [ ] Ads: none
  - [ ] Content rating questionnaire (food and drink, no violence or gambling:
        should come out as suitable for everyone)
  - [ ] Target audience: 18 and over (it's about caffeine, and it avoids
        children's privacy requirements)
  - [ ] App access: **all functionality is available without special access**
        (there's no login). Note for reviewers that bArIsta's AI is optional
        and needs the user's own OpenRouter key.
  - [ ] News app: no. Government app: no. Financial features: none.
        Health app: no (it's a coffee log, not a health tracker).

## 6. Closed test: friends and family (required)

Google requires new personal accounts to run a closed test with **at least
12 testers, opted in for at least 14 days in a row**, before you can apply
for production. Internal testing doesn't count.

- [ ] Collect 15–18 testers' Google account emails (spares in case people
      drop out). They need Android phones. Friends and family first; a few
      Reddit volunteers can make up the numbers.
- [ ] Make a Google Group for them with the BrewTheory account (e.g.
      `brewtheory-testers@googlegroups.com`, invited members only) and add
      their Play Store email addresses. Easier than editing a list in the
      Console.
- [ ] Closed testing → manage track: countries (UK, or everywhere if
      friends live abroad), testers = the Google Group. Copy the
      **join on the web** link.
- [ ] Create a release on the track: upload the `.aab`, let Google manage
      the signing key, short release notes. Then Publishing overview →
      **Send changes for review**. Google's review of a test build
      typically takes a few days.
- [ ] Once it shows **Available to selected testers**, send everyone the
      link with these exact steps: open it **on your Android phone**, signed
      into the same Google account you gave me, tap **Become a tester**,
      then **Download it on Google Play**. Keep it installed for at least
      two weeks.
- [ ] Check the Console dashboard: it shows how many testers have opted in
      and the day count. **The 14 days only count while 12 or more are
      opted in.**
- [ ] A loose plan for the fortnight:
  - Days 1–2: log a brew or two, try Drive backup, check it looks right on
    their phone.
  - Days 5–7: ask for feedback (form or reply-to email): what confused
    them, what's missing, anything broken.
  - Days 8–10: push at least one update with fixes from their feedback.
  - Days 12–14: a quick nudge so everyone opens it again.
- [ ] **Keep a short log as you go:** how you recruited, what testers did,
      the feedback, and what you changed. Google's production questions
      ask exactly this.
- [ ] After 14+ days: **Apply for production** unlocks on the dashboard.
      Answer its questions (about the test, the feedback and fixes, who the
      app is for) from your log. Review typically takes up to a week. Then
      promote the release to Production.

## 7. Launch on Reddit

- [ ] Read the rules of each subreddit (e.g. r/Coffee, r/espresso,
      r/pourover). Many limit self-promotion or want mods asked first.
      Message the mods if unsure.
- [ ] Write the post as a maker, not an ad: why you built it, what's free,
      what's private (no accounts, no tracking), a few screenshots, and
      that iPhone users can use it in the browser.
- [ ] Links: Play Store listing and the website.
- [ ] Be around for the first few hours to answer questions.
- [ ] Have a way to collect feedback and bugs (support email, or a simple
      GitHub issues link if you're happy for that to be public).
- [ ] Watch: Play Console crashes/ANRs, reviews, Drive sign-in errors.

## 8. Keeping it running

- [ ] Each release: bump the version, run tests, build, check on a phone,
      then upload (web updates go live on their own; the Android wrapper
      only needs a new bundle when its own settings change).
- [ ] Answer reviews, especially early ones.
- [ ] Renew the domain (turn on auto-renew).
- [ ] Back up the upload key and BrewTheory account recovery codes yearly.

## 9. Later, if it takes off (don't do yet)

- [ ] Register as a sole trader with HMRC once there's income; a limited
      company only when the income justifies the paperwork.
- [ ] Switch to (or add) a Play **organisation** account. That needs a
      D-U-N-S number (free) and a registered business. Apps can be
      transferred between developer accounts.
- [ ] Paid bArIsta (around $10–15 a year, AI capped at about $0.50 a month
      per user): a small server that gives each paying user their own capped
      OpenRouter key, plus a payment provider that handles VAT (e.g. Paddle
      or Lemon Squeezy), or Google Play Billing.
- [ ] **Flavour wheel licence:** before charging, get the SCA's permission or
      replace it with an original flavour list (its licence forbids
      commercial use).
- [ ] An iPhone app (App Store: $99 a year), or keep iPhone users on the
      web version.

---

**Sources:** Google Play Console Help, [testing requirements for new personal
developer accounts](https://support.google.com/googleplay/android-developer/answer/14151465);
Chrome for Developers, [Trusted Web Activity quick start](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start)
and [Android concepts for web developers](https://developer.chrome.com/docs/android/trusted-web-activity/android-for-web-devs).

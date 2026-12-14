# Google Play: what to type where

Answers for each Play Console form, checked against Google's help pages on
14 December 2026. Copy and paste as you go. You check and submit: the forms are
your legal declarations.

## 1. Create app

| Field | Answer |
|---|---|
| App name (max 30) | `BrewTheory: Coffee Journal` |
| Package name, if asked | `uk.brewtheory.app` (**can never be changed or reused**) |
| Default language | English (United Kingdom) – en-GB |
| App or game | App |
| Free or paid | Free |
| Declarations | Developer Program Policies, US export laws, Play App Signing terms: read and tick these yourself |

## 2. Main store listing

**App name:** `BrewTheory: Coffee Journal`

**Short description** (max 80):

```text
Log your coffee, dial in each brew and remember every bean. Private and offline.
```

**Full description** (max 4,000):

```text
BrewTheory is a coffee journal that helps you dial in. Log each brew, rate the coffee you have out, and get clear tips on what to change next time.

It's quick when you're in a hurry and detailed when you want it. Every extra field is optional.

LOG EVERY BREW
• Espresso, moka pot, pour-over, immersion and cold brew
• Dose, grind, ratio, time and temperature, on your own grinder's scale
• Pressure profiles and pour steps drawn as a graph
• 28 built-in recipes, or save your own
• Brew again with yesterday's settings in one tap
• See how much is left in each bag and how fresh it is

TASTE IT PROPERLY
• Rate each cup out of five beans and say what went wrong, if anything did
• Five quick questions draw the shape of your cup
• A flavour wheel helps you name what you taste

MEET bArIsta
• Tips and coffee facts matched to your own log, which work offline
• Reminders of what to change next time
• Suggestions only ever use the kit you have

TASTING OUT
• Rate what you drink at cafés, with the same taste profile as at home
• See your top cafés, ranked by you
• Save a café's beans to buy later

EXPLORE
• A map of every country your coffee came from
• A drinks menu of 25 classics, from cortado to Vietnamese egg coffee
• Charts of the origins, processes and methods you rate highest
• Over 200 badges to collect, with a few hidden ones

OPTIONAL AI
With your own OpenRouter key, bArIsta can also scan a coffee bag, suggest a starting recipe, help you dial in and come up with something to make with a bean. These features are off until you add a key, and OpenRouter charges you directly for what you use. AI can be wrong, so you can report any answer from inside the app.

PRIVATE BY DESIGN
• No account, no ads and no tracking
• Your log stays on your phone
• Optional backup to a private folder in your own Google Drive
• Delete everything at any time in Settings

Questions or ideas? hello@brewtheory.uk
```

**Graphics**

| Field | File |
|---|---|
| App icon | `branding/play-store-icon-512.png` |
| Feature graphic | `branding/play-feature-graphic-1024x500.png` |
| Phone screenshots (8, in order) | `branding/play-screenshots/1-home.png` to `8-badges.png` |

**Store settings:** category **Food & Drink** · email `hello@brewtheory.uk` ·
website `https://brewtheory.uk` · no phone number needed.

## 3. App content

| Section | Answer |
|---|---|
| Privacy policy | `https://brewtheory.uk/privacy/` |
| Ads | No, my app does not contain ads |
| App access | All functionality is available without special access |
| Target audience | 18 and over only |
| News app | No |
| Government app | No |
| Financial features | None |
| Health | None of the listed health features |
| Advertising ID | No (the bundle asks for no such permission) |

If App access lets you add a note:

```text
No login is needed. bArIsta's AI features are optional and stay hidden until a user adds their own OpenRouter API key in Settings. Everything else works without it.
```

**Content rating.** Category: the general "all other app types" one. Answer
truthfully; the likely questions:

- Violence, sex, gambling, drugs: **no**. Two badges are for an espresso martini
  and an Irish coffee, so if it asks about **references to alcohol, say yes**.
  That may raise the rating slightly, which is fine as the app is for adults.
- Can users interact or share content with each other? **No.**
- Does it share the user's location with other users? **No.**
- AI-generated content, if asked: **yes**, text only, optional, with a report link.

## 4. Data safety

Google counts data as **collected** when it leaves the phone, even if it never
reaches you. BrewTheory sends data in two cases, both started by the user:
Google Drive backup, and the AI features. So the accurate answer is **yes**, not
"no data collected". (An earlier draft of the checklist said otherwise.)

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of it encrypted in transit? | **Yes** (HTTPS) |
| Account creation methods | My app does not allow users to create an account |
| Can users log in with accounts created outside the app? | **No**: connecting Google Drive is only for backup |
| Do you provide a way to request that data is deleted? | **Yes**: `https://brewtheory.uk/delete-data/` |

**Data types to tick**

| Type | Why | Collected / shared | Required? | Purpose |
|---|---|---|---|---|
| Photos and videos → **Photos** | Bag scan sends the photo to the AI provider | Collected | Optional | App functionality |
| App activity → **Other user-generated content** | Brews, tastings and notes: in the Drive backup, and the ones an AI answer needs | Collected | Optional | App functionality, Personalisation |
| Location → **Precise location** | Only if the user pins a café; it's then part of their own Drive backup | Collected | Optional | App functionality |

- **Processed ephemerally?** No for all three. The backup is stored, and we
  can't promise that the AI provider only holds data in memory.
- **Shared?** Not ticked. Google exempts a transfer the user starts and expects:
  they connect their own Drive, add their own AI key and press the button. This
  is our reading; Google's page doesn't name this exact case.
- Nothing else: no name, email, contacts, device IDs, analytics or crash logs
  are sent by the app.

## 5. Closed test

Google needs **12 testers opted in for 14 days in a row**. Anyone who leaves and
comes back starts again, so aim for 15–18.

1. Test and release → Testing → **Closed testing** → the Alpha track.
2. Countries: wherever your testers are.
3. Testers: a Google Group is easiest to manage.
4. Create release → upload `android/app-release-bundle.aab` → let Google manage
   the signing key.
5. Release name `1.0.0`, and these notes:

```text
<en-GB>
The first test version of BrewTheory. Log a brew, rate it, and tell us what's confusing or missing: hello@brewtheory.uk
</en-GB>
```

6. Publishing overview → **Send changes for review**.
7. Then App integrity → **App signing** → copy the SHA-256 of the *app signing
   key* and give it to me, so the installed app opens without a browser bar.

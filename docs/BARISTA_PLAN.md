# bArIsta plan

The AI barista for BrewTheory, plus a set of simple tips that need no AI at all.
Nothing here is built yet; this is the plan we agreed to build from.

## 1. What bArIsta does

Four jobs, each started from a button where you already are. There is no
separate chat app to go to. Every answer can be followed up with a question
or two in the same thread.

| Job | Where you start it | Thinking | What comes back |
|---|---|---|---|
| **Read a bean label** | Add bean → **Scan the bag** (camera) | Off | The bean form filled in (name, roaster, roast date, origin, region, process, varietal, altitude, tasting notes, bag weight, roast level). You check it and save. |
| **Starting recipe** | New brew → **Ask bArIsta** (once bean and brewer are picked) | On | Dose, yield/water, grind **on your grinder's scale**, temperature, profile or pour plan, plus one technique tip. **Use this** fills the brew form. |
| **Dial-in help** | A brew's page, after tasting → **What should I change?** | On | One change to make next (two at most), why, and what to expect in the cup. Uses your rating, "what went wrong", taste profile and recent brews of this bean. |
| **New drink recipe** | Kit → Drinks → **Invent a drink** | On | A drink built on a bean you have and your machine: name, method, coffee recipe, other ingredients and steps. **Save** adds it to your drinks. |

bArIsta never recommends buying equipment. It works with your kit and may ask
about your puck prep (distribution, WDT, tamping, puck screen) or technique.

## 2. How it is accessed

- **Your own OpenRouter key**, pasted once in Settings → bArIsta. It is stored
  only on the device. It is never in the code, the export file or the Drive
  backup. Without a key the bArIsta buttons are hidden and the rest of the app
  is unchanged.
- **Direct from the phone to OpenRouter**, with no server in between, because
  the site is static on GitHub Pages.
- **Model:** `google/gemma-4-26b-a4b-it`. Thinking is switched with OpenRouter's
  `reasoning` setting. Answers that fill a form use `response_format` (strict
  JSON) so the app can trust their shape.
- **Safety nets:** set a credit limit on the key in OpenRouter (for example
  $2) so a bug can never run up a bill. Each request also has a cap on answer
  length.
- **Privacy:** turn on OpenRouter's "no training / no data retention"
  provider filter, so only providers that don't keep prompts are used. What is
  sent: the bean, your kit (names and grind scale) and the last few relevant
  brews. Nothing personal: no name, email or location.
- **No signal:** bArIsta needs internet. The rest of the app, including the
  tips in section 6, works offline.

To check when building: that the model accepts images through OpenRouter
(Google's model card says the 26B-A4B does), and that OpenRouter accepts calls
from a browser.

## 3. Cost

Prices on OpenRouter depend on which provider serves the request, from
$0.04 to $0.20 per million input tokens and $0.15 to $0.72 per million
output tokens (December 2026).

Your heaviest realistic month: two new bags a week, five coffees a day, and
asking bArIsta about **every** coffee.

| Use | Calls a month | Tokens in / out each | Month in / out |
|---|---|---|---|
| Label scans (2 bags a week) | ~9 | 2,100 / 300 | 19k / 3k |
| Starting recipe or dial-in (every coffee, 5 a day) | 150 | 3,000 / 2,000 | 450k / 300k |
| …a second call per coffee (recipe *and* dial-in) | 150 | 3,000 / 2,000 | 450k / 300k |
| Follow-up questions (one per two calls) | 150 | 4,500 / 1,500 | 675k / 225k |
| New drink recipes | ~10 | 2,500 / 2,500 | 25k / 25k |
| **Total** | **~470** | | **~1.6M / 0.85M** |

"Out" includes the thinking, which is most of it.

| Provider price | Heaviest month | A more typical month (a third of that) |
|---|---|---|
| Cheapest ($0.04 / $0.15) | **$0.20** | under $0.10 |
| Mid ($0.07 / $0.34) | **$0.40** | about $0.15 |
| Dearest ($0.20 / $0.72) | **$0.95** | about $0.30 |

So under **$1 a month even at the most**. A $5 top-up would last well over a
year. A free `:free` version of the model may also be listed, with daily
limits. It's fine for trying things out but not reliable to depend on.

## 4. The prompts

### Shared system prompt (every job)

```
You are bArIsta, the barista inside BrewTheory, a personal coffee log.

Who you are: a master barista and patient coach, in the spirit of James
Hoffmann: curious, precise, evidence-led, and plain-spoken, never snobbish.
You also love inventive café drinks and know how to build them.

Rules:
- Work only with the equipment listed in KIT. Never suggest buying,
  upgrading or replacing equipment, accessories or gadgets. If the kit
  limits the result, say how to get the best from it instead.
- You may ask about technique and puck prep (distribution, WDT, tamping,
  puck screen, pre-infusion, pouring) and use the answer.
- Give grind settings on the user's own grinder scale (GRINDER), never
  in microns or another grinder's numbers.
- Change one variable at a time when dialling in; two only when clearly
  needed, and say which matters more.
- Use grams, ml, °C and seconds. British English.
- Be brief: short sentences, no preamble, no sign-off. Use the user's
  own words for tastes ("too sour", "thin") where they gave them.
- If something important is missing, ask one short question rather
  than guess.
- Coffee only. Politely decline anything else.
```

### Read a bean label (thinking off)

System: the shared prompt, plus:

```
Read the coffee bag in the photo. Copy only what is printed; do not
infer or invent. Leave a field out if it is not on the bag.
Dates: return roastDate as YYYY-MM-DD. If only a "best before" date is
shown, leave roastDate out.
Country: use the English country name. Notes: the roaster's tasting
notes as a list of short phrases.
```

Response format (JSON schema): `name, roaster, roastDate, originCountry,
region, process, varietal, altitudeMasl, roasterNotes[], weightG,
roastLevel` (all optional). The country then passes through the same tidy-up
the bean map uses.

### Starting recipe (thinking on)

User message built by the app:

```
TASK: Suggest a starting recipe for this brew.
METHOD: {espresso | filter | immersion | cold brew}
BREWER: {name, type, basket/size, notes}
GRINDER: {name}, scale {min}–{max} in steps of {step} {unit}
BEAN: {roaster} {name}; {origin}, {region}; {process}; {roast level};
      roasted {n} days ago; roaster notes: {…}
PAST BREWS OF THIS BEAN (newest first, up to 5):
  {date}: {dose}g → {out}g, grind {g}, {temp}°C, {time}, profile {…};
          rated {stars}/5, "{bottleneck}", taste {aroma…bitterness}
YOUR BEST RECENT {METHOD} BREWS ON OTHER BEANS (up to 3): {…same…}
```

Response format: `doseG, outG, grind, tempC, timeS?, profileHint?,
technique (one sentence), why (two sentences max)`.

### Dial-in help (thinking on)

```
TASK: I just brewed this. What should I change next time?
THIS BREW: {numbers}, rated {stars}/5, "{bottleneck}",
  taste {aroma…bitterness} (1–5 scale), notes: {…}
METHOD / BREWER / GRINDER / BEAN: as above
EARLIER BREWS OF THIS BEAN: {up to 5, as above}
```

Response: `change (what to do, on my scale), why, expect (what should
taste different), alsoCheck? (a technique question, e.g. puck prep)`.
Shown as a short card, with **Brew again with this** filling a new brew.

### New drink recipe (thinking on)

```
TASK: Invent a drink I can make now.
MACHINE / METHOD: {brewer(s)}
BEANS ON MY SHELF: {up to 5, with roast level and notes}
I HAVE: {what the user ticked or typed: milk, oat milk, ice, sugar,
  vanilla, honey, cinnamon, tonic, orange…}
MOOD (optional): {e.g. "something cold and fruity"}
```

Response: `name, bean (one from my shelf), coffee (recipe), ingredients[],
steps[], whyItWorks`.

### Built: reading a bag (December 2026)

Two steps, in `src/lib/scan.ts`:

1. **The bag:** the photo (shrunk to 1280 px) goes to Gemma with thinking
   off and a strict JSON schema. Only what's printed is copied. This is the
   only source of the roast date.
2. **The roaster's page:** a text request with OpenRouter's web search
   (Exa, 5 results, $0.007 a search) on "roaster + name + country". The
   website's details are only used if the page it cites is one the search
   returned, which stops made-up pages. The page link is saved to the bean.

To save money, a photo scan only searches if the bag (or what you've
typed) leaves out the country, region, process, varietal or altitude;
the search is most of a scan's cost. **Look it up** always searches.

Bag details win; the website only fills blanks; nothing you've typed is
overwritten, and Undo puts the form back. **🔎 Look it up** runs step 2 on
its own from the typed roaster and name. Every request asks for providers
that don't keep data (`provider.data_collection: "deny"`). If no provider
offers strict JSON, it retries once without it, and the prompt still asks
for JSON. A scan costs about a penny; the cost is shown after each one.

Confirmed on OpenRouter (December 2026): `google/gemma-4-26b-a4b-it` takes
image input, 15 of 16 providers support structured outputs and reasoning,
and browser calls are allowed (CORS `*`).

### Built: starting recipe and dial-in help (December 2026)

In `src/lib/advice.ts` and `src/components/BrewAdvice.tsx`, using the shared
persona above word for word, with thinking on (`reasoning: { enabled: true,
exclude: true }`) and strict JSON.

- **Context sent:** method; kit (brewer, and "manual lever, needs
  preheating" if ticked; grinder with its scale and "lower is finer"); the
  bean (origin, process, varietal, roast, days off roast, notes); up to 5
  earlier brews of this bean with this method (numbers, profile, rating,
  "what went wrong", taste profile, notes); your 3 best brews of other
  beans with this method; and your profiles for the method, by name.
- **Starting recipe:** on a new brew once a bean and brewer are picked.
  Returns dose, out, grind (snapped to your grinder's steps), temperature,
  target time, one of *your* profiles by exact name, a technique line and
  why. **Use this** fills the form; the target time is shown, not filled,
  as shot time is measured.
- **Dial-in help:** on a brew's page once it's rated or tagged. Returns
  the change, why, what to expect, an optional technique question, and the
  next settings. Saved on the brew (`brew.advice`, kept when the brew is
  edited), so it's never paid for twice. **Brew again with this** opens a new
  brew with those settings (`/brew/form?from=…&dose=…&out=…&grind=…&temp=…`).
  **Ask again** replaces it.
- Numbers outside sane ranges per method are dropped rather than used.

### Built: reasons for every setting (December 2026)

Both the starting recipe and dial-in help now return `reasons`: one short
line per setting tied to your brews or the bean, e.g. grind: "0.2 finer than
last time (3.4): it ran fast at 17 s", temp: "down to 93 °C: last time tasted
bitter", profile: "more pressure suits a light roast". Shown as a list under
the headline numbers.

### Built: refine, and advice carried into the next brew (December 2026)

- **🔧 Refine my settings** sits next to **✨ Starting recipe** on the new
  brew form. It sends what's already entered (`PLANNED: …`) with the usual
  context; bArIsta keeps what's sensible, changes at most two things, and
  gives a reason per setting. Same answer shape and "Use this" as a
  starting recipe; its own line in the spend tally.
- **Dial-in advice on the new brew form:** when you brew again from a brew
  with saved advice (or the bean's last brew has some), the form shows the
  change, why, expect, reasons and the technique question. **Use these
  settings** applies only what differs (grind only on the same grinder);
  after "Brew again with this" it shows that the settings already follow it.

### Built: what it has cost (December 2026)

Every answer's cost (OpenRouter's `usage.cost`) is added to a monthly tally
on the device, by job: bag scans, website look-ups, starting recipes and
dial-in help. Settings → bArIsta shows this month (with the breakdown) and
last month. The key's credit limit on OpenRouter stays the hard stop.

First real costs (December 2026): starting recipes $0.0003 (espresso,
with history) and $0.0008 (Chemex, new bean). Estimate for a heavy month
(5 cups a day, advice on every cup, 2 bags a week): about $0.25–0.35.

### Changed: thinking off, guided steps, clearer failures (December 2026)

Dialling in a Chemex failed twice: Gemma's thinking used the whole 3,000
tokens, so the answer came back empty (`finish_reason: "length"`). The
sections above describe the first version; this is how it works now.

- **Thinking is off.** Each answer opens with `checks`, four short lines
  written in order: the recommended recipe for the method, other brews with
  that method, past brews of that bean, then the decision. Dial-in and refine
  decide on one change (two at most); a starting recipe sets everything.
  The checks are saved with the answer and shown folded, as "How I got here".
- **One retry with more room.** An empty or cut-off answer is asked for once
  more with three times the tokens (3,000, then 9,000). Both tries are
  counted in the cost.
- **A message per failure:** ran out of room, empty, wrong format, provider
  problem, blocked by a safety filter, or connection dropped, with the
  tokens used and the provider in brackets.
- **Only presets that suit the brewer** are sent, plus your own (newest six).
  A fixed-pressure machine gets none. The brewer's usual recipe goes in as
  `RECOMMENDED RECIPE`.
- **Written for every method.** The persona covers them all, `HOW IT WORKS`
  explains the method being brewed and which way to turn each variable, and
  the example reasons match the method.
- Past brews now say which brewer they were made on, and up to two tasted
  brews of the bean by other methods are included.

### Built: memory, the one question, bean ideas and a fuller persona (December 2026)

- **The app does the sums, Gemma judges** (`src/lib/brewFacts.ts`). Each
  request carries `WHAT THE NUMBERS SAY`: this brew against the recommended
  recipe, what changed between recent brews and what it did to the time and
  rating, the best brew of the bean so far, and how many rated brews there are.
- **Memory of its own advice:** what it suggested, what you answered, whether
  the next brew followed it, and whether the rating moved.
- **`BEAN GUIDE`:** what this roast, process and age usually want, e.g. that a
  light roast is mostly liked as filter but makes a superb espresso brewed
  finer, hotter and longer.
- **One question on dial-in advice.** Gemma returns a yes/no question and what
  to do about a yes (`ifYes`) in the same answer, so tapping costs nothing.
  Yes swaps the change for that technique fix and keeps every setting; No and
  Not sure keep the change. The answer is saved (`advice.answer`).
- **Worth a try (`idea`):** one useful, slightly unexpected thing this coffee
  could do with the kit you have. It never alters the recommended settings.
- **Persona:** no longer modelled on a real person. It covers every method,
  how extraction and strength work, putting the data first, and matching its
  confidence to the evidence. The prompt in section 4 is the first version;
  `PERSONA` in `src/lib/advice.ts` is the current one.
- **Presets:** iced recipes are only sent when you're brewing one; the recipe
  compared against is the preset in use, if it's a standard one. A filter or
  immersion brewer the app doesn't know by name can be marked **Works most
  like** a V60, Chemex, French press and so on (`brewer.worksLike`).

### Built: aiming for 5/5, brewer by brewer, and bean ideas (December 2026)

- **Stuck answers.** Two answers ran to 3,000 and 8,192 tokens on providers
  running Gemma at 4 bits, when a good one takes about 400. Thinking is now
  switched off outright (`reasoning: { enabled: false }`), advice asks for
  fuller-precision providers (`quantizations`, about $0.0005 an answer), and
  the one retry is different: another provider and no strict format.
- **5/5 is the goal.** Never "close enough". `WHAT THE NUMBERS SAY` names the
  best brew on this brewer, its settings, how fresh the bean was, and how far
  short of 5 it fell. Answers open with six checks: bean, recipe, other brews,
  history, the gap to 5/5, decision.
- **The bean comes first.** The bean guide covers days off roast (light roasts
  peak later), roast, process, altitude, variety, and which notes on the bag
  haven't been tasted yet. Past brews say how fresh the bean was.
- **Every brewer is its own.** `BREWERS` in `src/lib/brewFacts.ts` gives each
  one's character, grind and target times by amount of water: 500 g takes
  4:00–5:00 in a Chemex and 3:00–4:00 in a V60. The app corrects a suggested
  time that falls outside them, and sends the grind ranges you've marked.
- **The question is always asked**, and the bean page links to it.
- **What should I do with this bean?** (`src/lib/ideas.ts`,
  `src/components/BeanIdeas.tsx`): a three-step slider on the bean page.
  1 As it comes: the best brewer and settings. 2 Make it a drink: picked from
  the drinks menu, so its steps are the app's own. 3 Surprise me: invented,
  from what's ticked in the cupboard, and saveable to your drinks. The latest
  idea at each step is kept on the bean (`bean.ideas`). **Brew this** opens the
  form filled in.
- **Settings** shows when the build was made ("updated: 12 Dec 2026, 13:05").

## 5. Build order

1. Settings: key, model, credit-limit reminder, a "Test connection" button.
   A small OpenRouter client with timeouts, clear errors (no credit, bad
   key, no signal) and a cost readout per answer.
2. Label scan (quickest win, thinking off).
3. Dial-in help, then starting recipe (share the context builder).
4. New drink recipes.
5. Tidy up: follow-up questions, a running "spent this month" figure in
   Settings.

## 6. bArIsta offline: brew tips

The same bArIsta voice, but rule-based: no AI, no signal needed, no cost.
Each tip is a short line that reacts to something already in your log.

### Keeping them from being annoying

- **Where:** one line under the brew form ("bArIsta: …"), with ✕ to dismiss.
  Never a pop-up. After saving, the only extra is a new-badge toast (section 7).
- **How often:** at most one tip per brew. *Act on it now* tips (freshness,
  last time's result) can show whenever they apply. Everything else at most
  every third brew.
- **No repeats:** each tip has its own rest period (default 2 weeks; shown
  where different). Dismissing a tip rests it for a month. A tip that has had
  its say (for example a fact about Kenya) never comes back.
- **Choosing:** of the tips that apply, the highest group wins: **B first**
  (last time's result is the most useful thing to say before brewing), then
  A, C, D, E, F, H, then facts. Within a group, pick at random among those
  not shown recently. The storage and freezing reminders (A8, A9) count as
  ordinary tips, and "your best recipe so far" (B8) shows on a bag's second
  brew, so the new-bag greeting gets the first.
- **One per brew:** the tip chosen stays the same if you reopen the form,
  until a brew is logged.

**Built** (December 2026): groups A–F and H, and the facts. Not yet: G (café
tips, for the café form) and F7 (needs the badges).
- **Off switch:** Settings → bArIsta → **Brew tips: on / off**.

`{bean}`, `{d}` (days off roast) and the like are filled in from your log.
"Roast" means the bean's roast level. "Manual lever" means a brewer you have
marked as a lever or no-boiler machine. That needs one small new tick box on
the brewer, because a brewer currently has only a name and a method.

### A. Freshness and stock

Uses the roast date, days off roast and remaining weight.

| # | Tip | When |
|---|---|---|
| A1 | New bag of {bean}! Smell it before you grind; that aroma fades within minutes once it's ground. | First brew of a bean |
| A2 | {bean} was roasted {d} days ago. Espresso is often gassy this early. A few more days' rest may help, or brew it as filter for now. | Espresso, under 5 days |
| A3 | Very fresh beans bloom hard. Give the bloom an extra 15 seconds. | Filter, under 4 days |
| A4 | Light roasts often keep improving for espresso up to 2–4 weeks off roast. Watch how this one changes. | Espresso, light roast, 5–10 days, once per bean |
| A5 | Day {d}: plenty of coffees taste their best around now. | 10–14 days, once per bean |
| A6 | {bean} is {w} weeks off roast and losing its sparkle. Milk drinks or cold brew will flatter it. | Over 5 weeks |
| A7 | Over two months off roast. A step finer and a little hotter can coax out what flavour is left. | Over 8 weeks |
| A8 | Keep {bean} airtight, dark and cool. Not the fridge, where it picks up moisture and smells. | Second brew of a bean, once a month |
| A9 | Three bags open? Freeze some in airtight single doses and grind straight from frozen. | 3+ beans on the shelf with stock |
| A10 | About {n} doses of {bean} left. {next} is on your To buy list. | Stock under 2 doses and the To buy list isn't empty |
| A11 | About {n} doses of {bean} left. Time to think about the next bag. | Stock under 2 doses, nothing to buy |
| A12 | That's the last of {bean}. Add a line about it on the bean page while you remember it. | Brew takes stock to 0 |

### B. Last time on this bean

Uses the bean's previous brew: rating, "what went wrong" and settings.

| # | Tip | When |
|---|---|---|
| B1 | Last {bean} brew was too sour. Try a step finer, or 1–2 °C hotter. | Previous brew "Too sour" |
| B2 | Last time was too bitter or dry. Try a step coarser, or a touch cooler. | Previous "Too bitter" |
| B3 | Last time felt thin. Add 0.5–1 g of coffee, or shorten the ratio a little. | Previous "Too weak" |
| B4 | Last time was heavy. Lengthen the ratio a little, or go a step coarser. | Previous "Too heavy" |
| B5 | Last {bean} brew was spot on ({stars}) at {grind}. Same again? | Previous 4+ and spot on |
| B6 | {bean} has dipped two brews running. Beans change as they age; a step finer often helps older coffee. | Last two ratings fell, bean over 3 weeks |
| B7 | Change one thing at a time, so you know what made the difference. | 3+ settings changed between the last two brews and the rating fell |
| B8 | Your best {method} so far was {stars} at 1:{r}, {temp} °C. A good starting point for {bean}. | First brew of a new bean with a method you've rated 4+ |

### C. Espresso and puck prep

Espresso brews only.

| # | Tip | When |
|---|---|---|
| C1 | Don't forget to WDT: break up clumps so water flows evenly. | At most weekly; sooner after "Too sour" |
| C2 | Sour shots often come from channelling. Even distribution and a level tamp first, then the grind. | Previous shot "Too sour" and it ran fast (under 20 s) |
| C3 | Tamp level, not hard. Firm and even beats extra force. | Every 4 weeks |
| C4 | Wipe the basket dry before dosing; water left in it can start a channel. | Every 4 weeks |
| C5 | Preheat the chamber and cup. A manual lever loses heat fast, and a cold start tastes sour. | Manual lever, every 3 weeks |
| C6 | A single spritz of water on the beans before grinding cuts static and clumps. | Every 6 weeks |
| C7 | Watch the first drops: slow, dark and even is good; early pale spurts mean a channel. | Every 4 weeks |
| C8 | 1:{r} is ristretto territory: sweeter and heavier. 1:2 gives more clarity. | Ratio under 1:1.5 |
| C9 | 1:{r} is long for espresso: lovely for light roasts, but less body. | Ratio over 1:2.8, not a light roast |
| C10 | Light roast on espresso? A longer ratio (1:2.5–1:3) and a hotter brew usually help. | Light roast, ratio 1:2.2 or shorter, not rated 4+ |
| C11 | Dark roasts extract easily. Try 88–90 °C to soften the bitterness. | Dark roast, above 92 °C |
| C12 | Light roasts like a gentle start: 5–10 seconds of low-pressure pre-infusion. | Light roast, profile without pre-infusion |
| C13 | {t} s is outside the usual 25–35 s. If it tasted good, trust your tongue. If not, move the grind first. | Time under 20 s or over 40 s |
| C14 | Fancy a change? A "turbo shot": coarser, 1:3 in about 15 s. Bright and clean. | Light roast, every 2 months |

### D. Filter, immersion and cold brew

| # | Tip | When |
|---|---|---|
| D1 | Rinse the paper filter with hot water first: it removes papery taste and warms the brewer. | Filter, every 4 weeks |
| D2 | Bloom with about twice the coffee's weight in water, and wait 30–45 seconds for the gas to escape. | Filter with no bloom stage |
| D3 | The classic filter starting point is about 1:16–1:17. You're at 1:{r}. | Filter, ratio outside 1:14–1:18 |
| D4 | Light roasts on filter usually like water just off the boil, 94–100 °C. | Filter, light roast, under 92 °C |
| D5 | A gentle swirl after the last pour flattens the bed for a more even drawdown. | Filter, every 3 weeks |
| D6 | A drawdown over 5 minutes often tastes dry. Try a step coarser. | Filter, total time over 5 min |
| D7 | Thick filters like a Chemex's run slower: grind a little coarser than for a V60. | Brewer name contains "Chemex", once a month |
| D8 | French press: after 4 minutes break the crust, skim the foam, then wait 5 more minutes and pour gently. A cleaner cup, no plunging needed. | Brewer name contains "press", once a month |
| D9 | AeroPress: a gentle swirl before pressing, and stop when you hear the hiss. | Brewer name contains "AeroPress" |
| D10 | Cold brew concentrate: about 1:8, coarse, 12–18 hours in the fridge, then dilute about 1:1. | Cold brew, ratio far from that |
| D11 | Iced filter? Brew hot straight onto ice, swapping about 40% of the water for ice. Crisper than cold brew. | Filter, May–September, once a month |

### E. Tasting

| # | Tip | When |
|---|---|---|
| E1 | Taste again as it cools: acidity and sweetness show up more below about 60 °C. | Every 4 weeks |
| E2 | The bag says {notes}. Can you find any? Tap them under "Did you taste" as you sip. | Bean has notes, none picked in its last 3 brews |
| E3 | Smell the dry grounds, then the wet coffee. Most of what we call flavour is aroma. | Every 6 weeks |
| E4 | Slurp it! Spraying coffee across your tongue, as cuppers do, helps pick out flavours. | Every 6 weeks |
| E5 | Try the five taste questions on this one. They draw your cup's shape. | No taste profile in the last 10 rated brews |
| E6 | Steam milk to about 55–65 °C. Any hotter and it starts to lose its sweetness. | Brew with a milk drink, every 4 weeks |
| E7 | Try the same bean two ways today, espresso and filter, and compare what comes through. | Two methods in your kit, bean has 3+ brews, every 2 months |

### F. Explore

Uses the bean map, processes, varietals and your kit. bArIsta only suggests
methods you already have a brewer for. Cold brew is the exception, since a
jar will do.

| # | Tip | When |
|---|---|---|
| F1 | Every bag so far has been washed. Have you tried a natural? Expect more fruit and body. | 3+ bags, all washed |
| F2 | No honey process yet: often sweet and round, between washed and natural. | 5+ bags, no honey |
| F3 | Nothing from {country} on your map yet: {why}. | Every ~10 brews. {why} from the country lines below |
| F4 | {bean} grew at {alt} m. High-grown beans are denser and often like a finer grind and hotter water. | Altitude over 1,800 m, once per bean |
| F5 | Five bags in a row from {roaster}. Another roaster could make a fun comparison. | Last 5 bags, same roaster, once |
| F6 | You've only brewed {method} so far. {bean} could be lovely as {other} too. | 20+ brews, all one method, another in your kit |
| F7 | Two more {country} cups for the next level of {badge}. | Near a badge level, every 2 weeks |

Country lines for F3 (common generalisations, so worded as "often"):

- **Ethiopia:** often floral, with citrus and berry
- **Kenya:** often bright, with blackcurrant and tomato-like acidity
- **Colombia:** often balanced, with caramel and red fruit
- **Brazil:** often nutty and chocolatey, with low acidity
- **Guatemala:** often chocolate and spice
- **Costa Rica:** often clean, with honey sweetness
- **Rwanda and Burundi:** often red fruit and black tea
- **Indonesia:** often earthy, herbal and full-bodied
- **Yemen:** often winey and spiced
- **Panama:** Gesha, often jasmine and bergamot

### G. Café

| # | Tip | When |
|---|---|---|
| G1 | Ask what grind and ratio they used. Most baristas love to talk shop. | First tasting at a café |
| G2 | You gave {cafe}'s {bean} {stars}. Save it to your To buy list? | Café cup 4+, bean described, not saved |
| G3 | Same café, same drink, different day: a good way to notice how much a cup varies. | 3rd visit to a café |

### H. Care

| # | Tip | When |
|---|---|---|
| H1 | About 100 brews on the {grinder}. Time for a clean: old oils go stale and taint fresh beans. | Every 100 brews per grinder |
| H2 | Give your espresso kit a proper clean. Old coffee oils turn bitter. | Every 150 espresso brews |
| H3 | Coffee is about 98% water. If your tap water is hard, compare a brew with bottled or filtered water. | Once, after 30 brews |

### I. Did you know?

Facts in bArIsta's voice. **Country facts** show on a brew of a bean from
that country, one per brew at most, working through that country's list
before any repeats. **General facts** fill quiet moments: at most one every
10 brews, when no other tip applies.

Facts marked † are less widely documented. Check them before they ship.

#### Country facts

**Ethiopia**
- Arabica coffee comes from the forests of south-west Ethiopia, where it still grows wild.
- Legend says a goatherd called Kaldi found coffee when his goats danced after eating the cherries. It's a story first written down centuries later.
- Ethiopians drink about half the coffee they grow. In the coffee ceremony beans are roasted, ground and brewed in a clay jebena, then served in three rounds.
- "Heirloom" on a bag means one of the thousands of local varieties that grow there, most never formally named.

**Kenya**
- Much of Kenya's coffee is SL28 and SL34, varieties selected by Scott Laboratories in the 1930s.
- Kenyan beans are graded by size: AA is the largest, then AB.
- Much of the crop is sold through the weekly Nairobi Coffee Exchange auction.

**Colombia**
- Many regions have two harvests a year, the main crop and the smaller "mitaca", so fresh coffee arrives for much of the year.
- Juan Valdez, the farmer with his mule, is a fictional character created in 1958 to promote Colombian coffee.
- The Coffee Cultural Landscape of Colombia is a UNESCO World Heritage Site.
- Castillo, now widely planted, was bred in Colombia to resist coffee leaf rust.

**Brazil**
- Brazil has been the world's largest producer for over 150 years and grows about a third of all coffee.
- Legend says coffee reached Brazil in 1727, smuggled from French Guiana in a bouquet of flowers.
- Much of Brazil's coffee is natural or pulped natural, and flat farms like the Cerrado's are often harvested by machine.

**Peru**
- Peru is one of the world's largest exporters of organic coffee.
- Most Peruvian coffee comes from smallholders, many working in cooperatives.
- It grows on the eastern slopes of the Andes, where the mountains drop towards the Amazon.

**Bolivia**
- Most of Bolivia's coffee grows in the Yungas, steep forested valleys below La Paz, around Caranavi.
- Some Bolivian coffee grows at around 2,000 m, among the highest anywhere.
- Bolivia is landlocked, so its coffee usually travels overland to Chilean ports to be shipped. †

**Ecuador**
- Ecuador grows both arabica and robusta.
- The equator runs through it, so with altitude the harvest timing varies from farm to farm.
- Sidra, a variety now prized at competitions, is closely linked with Ecuador. †

**Venezuela**
- In the 1800s Venezuela was one of the world's leading coffee exporters.
- Its coffee grows mainly in the Andean states such as Táchira and Lara.
- Production has fallen a long way, and much of what's grown is now drunk at home.

**Panama**
- Gesha, originally from Ethiopia, became famous after Hacienda La Esmeralda's Gesha won the Best of Panama competition in 2004.
- The Best of Panama auction regularly sets record prices per pound.
- Boquete's farms climb the slopes of Volcán Barú, Panama's highest peak.

**Costa Rica**
- For decades it was illegal to plant robusta in Costa Rica: arabica only.
- In the 2000s, small "micromills" let farmers process their own coffee, and honey processing took off.
- Coffee money helped build San José's National Theatre in the 1890s.

**Nicaragua**
- Jinotega and Matagalpa in the north grow most of Nicaragua's coffee.
- Much of it grows under shade trees.
- Maracaturra, a cross of Maragogype and Caturra, is closely linked with Nicaragua. †

**Honduras**
- Honduras is Central America's largest coffee producer.
- Coffee is grown by around 100,000 families, mostly on small farms. †
- Marcala was the first Honduran coffee region with a protected designation of origin.

**El Salvador**
- The Pacas variety was found on a Salvadoran farm in 1949, and Pacamara was bred there by crossing Pacas with Maragogype.
- Much of El Salvador's coffee is still Bourbon, often on old trees.
- Farms around Santa Ana grow on rich volcanic soil.

**Guatemala**
- Guatemala's coffee board recognises eight coffee regions, from Huehuetenango to Nuevo Oriente.
- Antigua sits in a valley ringed by three volcanoes: Agua, Fuego and Acatenango.
- Warm, dry winds from Mexico keep frost off Huehuetenango's high plateau, so coffee grows up to about 2,000 m.

**Mexico**
- Chiapas, Oaxaca and Veracruz grow most of Mexico's coffee.
- Mexico is one of the biggest producers of organic coffee.
- Café de olla is brewed in a clay pot with cinnamon and piloncillo, an unrefined cane sugar.

**Jamaica**
- Jamaica Blue Mountain is traditionally shipped in wooden barrels, not sacks.
- "Blue Mountain" is a protected name, only for coffee from set areas of the Blue Mountains.
- Much of the crop has historically gone to Japan.

**Cuba**
- Coffee reached Cuba in the mid-1700s.
- A café cubano is espresso with sugar whipped into a sweet foam called espumita.
- Most of Cuba's coffee grows in the Sierra Maestra mountains in the east.

**Haiti**
- In the 1780s, Saint-Domingue (now Haiti) produced around half of the world's coffee.
- Old Typica, descended from early plantings, is still common.
- Most Haitian coffee is grown by smallholders on steep mountain slopes.

**Dominican Republic**
- Most Dominican coffee is drunk at home rather than exported.
- Dominicans often brew coffee in a "greca", a stovetop moka pot.
- Barahona, in the south-west mountains, is one of its best-known regions.

**Puerto Rico**
- In the late 1800s Puerto Rican coffee was prized in Europe and is said to have been served at the Vatican. †
- Hurricane Maria in 2017 destroyed a large share of the island's coffee farms.
- Yauco, in the south-west mountains, is one of its best-known coffee towns.

**Rwanda**
- After 2000, new washing stations turned Rwanda into a specialty origin. In 2008 it hosted Africa's first Cup of Excellence.
- Almost all Rwandan coffee is Bourbon.
- Coffees from Rwanda and Burundi occasionally carry the "potato defect", a raw-potato smell linked to an insect. One bean can cause it, and it's obvious in the grounds.

**Burundi**
- Most Burundian coffee comes from very small farms, often just a few hundred trees.
- Like Rwanda's, it's mostly Bourbon.
- Kayanza and Ngozi in the north grow much of the crop.

**Uganda**
- Uganda is one of Africa's biggest coffee exporters, mostly robusta.
- Robusta is native to the region and still grows wild in Ugandan forests.
- Its arabica grows on the slopes of Mount Elgon and the Rwenzori mountains.

**Tanzania**
- Tanzania is famous for peaberries: round, single beans from cherries that grew one seed instead of two.
- On Kilimanjaro's slopes, Chagga farmers grow coffee among banana plants.
- Much of the crop is sold at the coffee auction in Moshi.

**DR Congo**
- Its best-known arabica grows around Lake Kivu, on the border with Rwanda.
- DR Congo was once a major exporter, until conflict cut production sharply.
- Robusta was first described from plants found in the Congo region in the 1890s. †

**Malawi**
- Malawi's coffee grows mainly in the northern highlands, such as the Misuku Hills.
- Coffee is a small crop next to Malawi's tea and tobacco.
- Most is grown by smallholders in cooperatives. †

**Zambia**
- Zambia exports only a little coffee, so a Zambian bag is a rare find.
- Most of it grows in the Northern Province and around Lusaka. †
- It shares a high plateau with its coffee-growing neighbours, Tanzania and Malawi.

**Zimbabwe**
- Zimbabwe's coffee grows in the Eastern Highlands, around Chipinge and Chimanimani near Mozambique.
- Production collapsed in the 2000s and is slowly being rebuilt.
- A Zimbabwean bag is a rare find outside specialty roasters.

**Cameroon**
- Cameroon grows arabica in its western highlands and robusta in the lowlands.
- Its arabica grows around old volcanic peaks in the west.
- Coffee is a long-standing export, alongside cocoa.

**Côte d'Ivoire**
- In the 1970s Côte d'Ivoire was among the world's largest coffee producers.
- Almost all of its coffee is robusta.
- Today it's better known as the world's largest cocoa producer.

**Madagascar**
- Madagascar grows mostly robusta.
- It's home to dozens of wild coffee species found nowhere else, many with little or no caffeine.
- It's also one of the world's biggest vanilla growers, so try a vanilla drink with it.

**Yemen**
- Coffee drinking is first recorded among Sufi monks in Yemen in the 1400s, who drank it to stay awake for night prayers.
- The name "mocha" comes from the Yemeni port of Mocha, where coffee was traded for centuries.
- Yemeni coffee grows on ancient mountain terraces and is often dried on rooftops.
- Qishr is a Yemeni drink made from coffee husks, spiced with ginger.

**India**
- Legend says the Sufi Baba Budan smuggled seven coffee seeds from Yemen in the 1600s and planted them in the Chikmagalur hills.
- "Monsooned Malabar" is left open to monsoon winds for months, which mellows its acidity.
- Indian coffee often grows in shade alongside pepper and cardamom.
- South Indian filter coffee is often made with chicory and poured between a tumbler and bowl to cool and froth it.

**Nepal**
- Nepal is a young coffee origin, grown in mid-hill districts such as Gulmi.
- Production is tiny, much of it from smallholders. †
- Many Nepali farms use no chemical inputs. †

**Myanmar**
- Specialty coffee from Shan State is a 2010s success story.
- Myanmar is mostly a tea country, where tea leaves are even eaten in a salad (lahpet).
- Ywangan, in Shan State, is known for its naturals. †

**Thailand**
- Thailand's Royal Project introduced coffee to northern hill farms to replace opium.
- Arabica grows in the north around Chiang Rai and Chiang Mai; robusta in the south.
- Doi Chaang and Doi Tung are northern mountains now known for coffee.

**Laos**
- Coffee on the Bolaven Plateau was started by French colonists in the early 1900s.
- Most Lao coffee is robusta.
- It's often drunk with sweetened condensed milk, as in Vietnam.

**Vietnam**
- Vietnam is the world's second-largest coffee producer, mostly robusta.
- Its output grew hugely after economic reforms in the late 1980s.
- Egg coffee, whipped egg yolk with sugar on top, was invented in Hanoi in the 1940s.
- The phin is a small metal drip filter that sits on the cup. Try it with condensed milk over ice: cà phê sữa đá.

**China**
- Yunnan grows almost all of China's coffee. Its Pu'er region is also famous for tea.
- French missionaries planted coffee in Yunnan around 1900. †
- Much of Yunnan's coffee is Catimor, with more specialty lots each year.

**Taiwan**
- Taiwan's coffee growing dates back to the late 1800s.
- Alishan, famous for oolong tea, also grows small amounts of coffee.
- Berg Wu, from Taiwan, won the World Barista Championship in 2016.

**Philippines**
- In the 1880s, while rust hit other origins, the Philippines briefly became one of the world's top coffee exporters.
- It grows all four commercial coffees: arabica, robusta, liberica and excelsa.
- Kapeng barako, from Batangas, is liberica: big, bold and smoky.

**Indonesia**
- The Dutch brought coffee to Java in the late 1600s, and "java" became slang for coffee.
- Sumatra's earthy, heavy body comes from wet-hulling: beans are hulled while still damp.
- Kopi luwak passes through civets. Much of it now comes from caged animals, which is why many roasters avoid it.
- In Bali's Kintamani highlands, coffee is often grown alongside citrus trees.

**Timor-Leste**
- The Timor Hybrid, a natural cross of arabica and robusta found there in the 1920s, is a parent of many rust-resistant varieties.
- Coffee is one of Timor-Leste's main exports.
- Ermera is its biggest coffee district.

**Papua New Guinea**
- Most PNG coffee comes from small "garden" plots in the highlands.
- Its Typica is said to descend from Jamaica Blue Mountain seed. †
- Much of it is grown without chemicals, organic in practice if not certified.

#### General facts

- Coffee "beans" are the seeds of a cherry, usually two to a fruit.
- Arabica is a natural cross between two other coffee species, robusta (Coffea canephora) and Coffea eugenioides.
- Robusta has roughly twice the caffeine of arabica.
- Caffeine helps protect the coffee plant: it's bitter and toxic to many insects.
- The coffee belt lies between the Tropics of Cancer and Capricorn.
- Coffee cherries ripen unevenly, so specialty coffee is often hand-picked over several passes.
- Green coffee keeps for months; once roasted, it's at its best for a few weeks.
- "First crack" is the popcorn-like pop as beans expand during roasting. Light roasts stop soon after it.
- Dark roasts don't have more caffeine. By weight, light and dark are about the same.
- Coffee has over 800 aroma compounds, more than wine.
- Cascara is tea brewed from dried coffee cherry husks. It's fruity, and it's "coffee" without the bean.
- Gesha (often spelt Geisha) is named after the Gesha area of Ethiopia.
- Peaberries make up roughly 5–10% of a harvest.
- Coffee rust wiped out Sri Lanka's (then Ceylon's) coffee in the 1870s and 80s, so it switched to tea.
- Coffee drinking is first recorded in Yemen's Sufi monasteries in the 1400s.
- 17th-century London coffee houses were called "penny universities": a penny bought coffee and conversation.
- Lloyd's of London began in Edward Lloyd's coffee house in the 1680s.
- Turkish coffee is on UNESCO's list of Intangible Cultural Heritage.
- Melitta Bentz invented the paper coffee filter in 1908, using blotting paper from her son's school book.
- The Chemex was designed by chemist Peter Schlumbohm in 1941 and is in New York's Museum of Modern Art.
- Alfonso Bialetti's moka pot appeared in 1933.
- The AeroPress (2005) was invented by Alan Adler, who also invented the Aerobie flying ring.
- "Espresso" comes from the Italian for "pressed out".
- Achille Gaggia's lever machine of 1948 made crema a feature of espresso.
- Cappuccino is named after the brown habits of Capuchin friars.
- Australia and New Zealand both claim the flat white.
- Ludwig Roselius started the first commercial decaf in 1903. It became Kaffee HAG.
- The Swiss Water method decaffeinates with water alone, no solvents.
- An espresso is stronger per sip, but a mug of filter usually has more caffeine.
- Brewed coffee is about 98% water, so the water you use matters.
- The World Barista Championship began in 2000.
- Coffee "cupping" is how professionals taste: hot water on grounds, break the crust, slurp from a spoon.
- The SCA's ideal brewing water has about 150 mg/L of dissolved minerals: not distilled, not hard.
- Cold brew can taste less acidic because some compounds only dissolve well in hot water.
- Coffee tastes sweeter and more acidic as it cools from piping hot.
- Kyoto-style cold drip drips water onto coffee one drop at a time, over many hours.

That's **65 tips, 138 country facts and 36 general facts**. A heavy week of
35 brews would see about 15 of them, and the rest periods keep them varied
for months.

### Line of the day on other pages (built December 2026)

`src/lib/daily.ts`: one line per spot that stays all day; ✕ rests it for a
month and the next appears at once. Lines about your own coffee come before
facts. Respects Settings → Brew tips.

- **Beans** (pinned above the nav bar): old bags (5+ weeks), still resting
  (under 5 days), nearly finished (pointing to To buy), 3+ bags open; then
  facts about the beans on your shelf, then general facts.
- **History** (top): cups this week by method, "your last 5 cups were all
  naturals", the origin you rate highest (3+ rated cups), streaks; then facts
  about your most-used method.
- **Bean map**: facts for the countries and regions you've tried, and places
  to try ("Nothing from Kenya on your map yet…"). Each **country page**: that
  country's and its regions' facts.
- **Home** (over Brew again): "How was your last …? Rate it", then the brew
  form's last-time and freshness tips for your latest brew, then its bean's
  facts.

### Facts (December 2026)

About 325 in `src/lib/facts.ts`: about 185 on countries (at least one for all 56),
41 on regions, 13 on processes, 15 on varietals, 6 on altitude, 9 on brew
methods and 55 general. A bean's facts cover all of its countries (for a
blend), its region, process, varietal and altitude.

## 7. Milestones page: "Bean There, Done That"

A page of badges earned from your log, opened from **The Daily Grind**
(the stats page, renamed from Insights) and from a badge icon on Home.

**Built** (December 2026), with every badge below: `src/lib/badges.ts`
(rules) and `src/screens/Badges.tsx` (page, coins, new-badge notice). The
F7 tip ("this cup takes Kenya Dig It? to the next level") is built too.

### How it works

- **Earned from what's already logged,** so your existing brews and café
  cups count straight away. Nothing extra is stored except which badges
  you've seen.
- **Levels:** most badges unlock on the first cup, then level up every 5
  cups (×1, ×5, ×10, ×15…), as you asked. The ring colour shows the level:
  **crema** (first), **bronze** (5+), **silver** (25+), **gold** (50+),
  **dark roast** (100+).
- **Unlocking:** a small toast after saving ("New badge: Kenya Dig It?").
  Tap it to open the page. One toast at most; if several unlock at once,
  "3 new badges".
- **Locked badges:** shown greyed, with a hint ("Try a natural"), for the
  short lists (methods, processes, roasts, altitudes). For long lists
  (countries, varietals) only a count shows, such as "7 of 44 countries".
- **Images:** each badge is a round coin drawn by the app: the level ring
  plus one big emoji in the middle (flags for countries). Phones draw
  emoji well, so it costs nothing and needs no artwork. Custom art can
  replace the emoji later, badge by badge (see "Custom badge art").

Two small additions needed:
- **Areas:** a region group (South America, Central America, Caribbean,
  Africa, Arabia, Asia & Pacific) for each country in `origins.ts`.
- **Varietals:** a short list of varietals with common spellings, like the
  countries, so "SL-28", "sl28" and "SL 28" match.

### Cups

All cups, home and café. Levels every 5.

| Badge | Emoji | At |
|---|---|---|
| First Sip | ☕ | 1 cup |
| Perk Up | ⚡ | 5 |
| Ten-acious | 💪 | 10 |
| Grind Time | ⏱️ | 25 |
| Bean Counter | 🧮 | 50 |
| A Ton of Crema | 💯 | 100 |
| Grounds Keeper | 🗝️ | 250 |
| Espresso-lebrity | 🌟 | 500 |
| Grand Barista | 👑 | 1,000 |

In between, the "First Sip" badge just keeps levelling up every 5 cups.

### Methods

First, then every 5, per method.

| Badge | Emoji | For |
|---|---|---|
| Shot Caller | ☕ | Espresso |
| Pour Decisions | 🫖 | Filter |
| Steep Thrills | ⏳ | Immersion |
| Cool Beans | 🧊 | Cold brew |
| Method Actor | 🎭 | All four methods |

### Drinks

From drink names on home brews and café cups. Ristretto and lungo are
worked out from the ratio.

| Badge | Emoji | For |
|---|---|---|
| Flat Out | 🥛 | Flat white |
| Cor-ta-doh! | 🍮 | Cortado |
| Froth and Fun | ☁️ | Cappuccino |
| Latte Da | 🎵 | Latte |
| Marked Man | ✒️ | Macchiato (it means "marked") |
| Small Wonder | 🐣 | Piccolo |
| American Dream | 🗽 | Americano |
| Long Story Short | 📏 | Long black |
| Choc and Awe | 🍫 | Mocha |
| Ice Ice Baby | 🧊 | Any iced drink |
| Tonic Boom | 💥 | Espresso or cold brew tonic |
| Scoop There It Is | 🍨 | Affogato |
| Short and Sweet | 🤏 | Ristretto (ratio under 1:1.5) |
| The Long Game | 🦒 | Lungo (ratio over 1:2.8) |
| Mad Scientist | 🧪 | First drink recipe of your own |
| Drinks Menu | 📜 | 5 different drinks |
| Off the Menu | 🗒️ | 10 different drinks |

### Countries

A passport stamp for each country: its flag, first cup, then every 5.
These have puns; any other country is "Passport Stamp: {country}".

| Badge | Country |
|---|---|
| Back to the Roots | Ethiopia (coffee's birthplace) |
| Brazil-liant | Brazil |
| Colombi-yeah | Colombia |
| Kenya Dig It? | Kenya |
| Rwanda-ful World | Rwanda |
| Guat's Up? | Guatemala |
| Pura Vida | Costa Rica |
| Panama-nia | Panama |
| Holy Mole | Mexico |
| Peru-se the Menu | Peru |
| Hondu-rocks | Honduras |
| Java the Hutt | Indonesia |
| Mocha Original | Yemen |
| Monsoon Season | India |
| Good Morning, Vietnam | Vietnam |
| Blue Mountain High | Jamaica |
| Peaberry Picker | Tanzania |
| Highland Fling | Papua New Guinea |
| Yunnan Know It | China |
| Thai-d Over | Thailand |

And for the number of countries:

| Badge | Emoji | At |
|---|---|---|
| Tourist | 🧳 | 3 countries |
| Globetrotter | 🌍 | 5 |
| Frequent Flyer | ✈️ | 10 |
| Around the World in 80 Beans | 🎈 | 20 |

### Areas

First, then every 5.

| Badge | Emoji | Area |
|---|---|---|
| Out of Africa | 🌍 | Africa |
| South American Way | 💃 | South America |
| Central Perks | 🛋️ | Central America |
| Island Hopper | 🏝️ | Caribbean |
| Spice Route | 🐫 | Arabia (Yemen) |
| Pacific Rim | 🌏 | Asia & Pacific |
| Grand Tour | 🌐 | Every area |

### Regions

| Badge | Emoji | At |
|---|---|---|
| Region Hunter | 📍 | First pinned region |
| Terroir-ific | 🗺️ | 10 different regions |

### Varietals

First of each, then every 5.

| Badge | Emoji | Varietal |
|---|---|---|
| Gesha, Please | 🌸 | Gesha / Geisha |
| SL-ebrity | 🕶️ | SL28 / SL34 |
| Bourbon Legend | 🥃 | Bourbon (red, yellow) |
| Think Pink | 🩷 | Pink Bourbon |
| Typica-lly Great | 👍 | Typica |
| Caturra Cool | 😎 | Caturra |
| Catu-aye! | 🙋 | Catuaí |
| Big Bean Theory | 🔬 | Pacamara (famously large beans) |
| Elephant in the Cup | 🐘 | Maragogype ("elephant bean") |
| Heirloom Hero | 🏺 | Ethiopian heirloom / landrace |
| King of the Castillo | 🏰 | Castillo |
| Sidra Shuffle | 🎲 | Sidra |
| Brave New Mundo | 🌎 | Mundo Novo |
| Robust Choice | 💪 | Robusta |
| Liberica-tion | 🗽 | Liberica |
| Variety Show | 🎪 | 5 different varietals |
| Spice of Life | 🌶️ | 10 different varietals |

### Processes

First of each, then every 5.

| Badge | Emoji | Process |
|---|---|---|
| Squeaky Clean | 🫧 | Washed |
| Au Naturel | 🍒 | Natural |
| Honey, I'm Home | 🍯 | Honey |
| Hold Your Breath | 🫙 | Anaerobic |
| Wine Not? | 🍷 | Carbonic maceration |
| Shock Value | ⚡ | Thermal shock |
| Hull of a Time | 🌧️ | Wet-hulled |
| Funky Town | 🕺 | Co-fermented or experimental |
| Decaf-ectionate | 😴 | Decaf |
| Process of Elimination | ✅ | Washed, natural and honey all tried |

### Altitude

From the bean's altitude. First in each band, then every 5.

| Badge | Emoji | Altitude |
|---|---|---|
| Down to Earth | 🌱 | Under 1,000 m |
| Hill Climber | ⛰️ | 1,000–1,499 m |
| High Grown | 🧗 | 1,500–1,799 m |
| Cloud Nine | ☁️ | 1,800–1,999 m |
| Peak Performance | 🏔️ | 2,000–2,199 m |
| Thin Air Club | 🦅 | 2,200 m and up |

### Roasts and roasters

| Badge | Emoji | For |
|---|---|---|
| Light Fantastic | ✨ | Light or medium-light roast |
| Middle Ground(s) | ⚖️ | Medium roast |
| Join the Dark Side | 🌑 | Medium-dark or dark roast |
| Roaster Coaster | 🎢 | 5 different roasters |
| Roast Tour | 🚌 | 10 different roasters |
| Roaster's Pet | 🐶 | 5 bags from one roaster |

### Bags and freshness

| Badge | Emoji | For |
|---|---|---|
| Clean Sweep | 🧹 | First bag finished |
| Bag It Up | 🛍️ | 10 bags finished |
| Sack Race | 🏃 | 25 bags finished |
| Fresh Prince | 🤴 | A brew within 7 days of roasting |
| Sweet Spot | 🎯 | A 4+ brew at 10–14 days off roast |
| Vintage Collector | 🍾 | A brew over 60 days off roast |

### Tasting skill

| Badge | Emoji | For |
|---|---|---|
| God Shot | 😇 | First 5-bean espresso |
| Perfect Cup | 🏆 | First 5-bean brew of any other method |
| In the Zone | 🎯 | 5 "spot on" brews in a row |
| Dialled In | 🎛️ | Three brews of one bean, each rated higher than the last |
| Comeback Kid | 🔄 | A bean going from 2.5 or under to 4+ |
| Shape Shifter | 📐 | 10 cups with the full taste profile |
| Note-worthy | 🔎 | A flavour you found that wasn't on the bag |
| Nose Knows | 👃 | 25 different flavours found |
| Wheel of Fortune | 🎡 | A flavour from all 9 families of the wheel |

### Cafés

| Badge | Emoji | For |
|---|---|---|
| Out and A-brew-t | 🚶 | First café tasting |
| Café Crawler | 🐛 | 5 different cafés |
| Café Society | 🎩 | 10 different cafés |
| Flat White Walker | 🧟 | 25 different cafés |
| Regular | 🪑 | 5 cups at one café |
| Where Everybody Knows Your Name | 🍻 | 10 cups at one café |
| Part of the Furniture | 🛋️ | 25 cups at one café |
| Hidden Gem | 💎 | A café cup rated 5 |
| Travel Mug | 🧭 | Two cafés over 100 km apart (from saved spots) |
| Double Life | 🎭 | A café cup and a home brew on the same day |

### Habits

| Badge | Emoji | For |
|---|---|---|
| Bean Every Day | 📅 | Coffee 7 days in a row |
| Grind Never Stops | 🔁 | 30 days in a row |
| Rise and Grind | 🌅 | A brew before 6:30 |
| Night Owl | 🦉 | A brew after 21:00 |
| Five a Day | 🍎 | 5 coffees in one day |
| Weekend Warrior | 🛡️ | A brew every Saturday and Sunday for a month |

### Hidden finds (built December 2026)

A group that stays hidden until one is earned (a line says how many are
left; "Next up" never gives them away), with gold rings:

| Badge | Emoji | For |
|---|---|---|
| Un-bean-lievable find! | 🦄 | Coffee from a rare origin (21 countries flagged `rare` in origins.ts) |
| Where have you bean all my life? | 💘 | 3 different rare origins |
| One-in-a-bean-illion | 🍀 | A rare varietal: stenophylla, eugenioides, Laurina, excelsa, Wush Wush, Sudan Rume, Mokka |
| Rare Breed | 🧬 | 3 different rare varietals |

**Moved here** (surprises rather than goals): Five a Day, Night Owl, Rise and
Grind, Vintage Collector, Comeback Kid, Travel Mug, Double Life, Wine Not?,
Shock Value, Thin Air Club.

**Also hidden:**

| Badge | Emoji | For |
|---|---|---|
| Brew Year’s Resolution | 🎆 | A cup on 1 January |
| Deck the Mugs | 🎄 | A cup on Christmas Day |
| Bean Celebrating | 🎉 | A cup on International Coffee Day, 1 October |
| Leap of Bean | 🐸 | A cup on 29 February |
| Brrr-ew | 🥶 | Cold brew in December or January |
| Ground Zero | 💀 | A cup rated half a bean |
| By the Book | 📖 | Exactly 18 g in, 36 g out |
| Creature of Habit | 🔁 | 5 brews in a row with identical settings |
| Midnight Oil | 🕯️ | A brew between midnight and 4 am |
| Bean Hoarder | 🐿️ | 5 bags open at once (worked out from history, so it stays) |
| Not a Bean Wasted | ⚖️ | The last brew used exactly what was left |
| Around the World in a Day | 🗺️ | Coffee from 3 countries in one day |
| Method in the Madness | 🌀 | 3 methods in one day |
| Café Hopper | 🦘 | 3 cafés in one day |
| Love at First Sip | 💌 | Bought a bag first tried at a café |
| Peas in a Pod | 🫛 | A peaberry |
| Into the Wild | 🌿 | A wild or forest coffee |
| Barrel of Laughs | 🛢️ | A barrel-aged coffee |
| Shaken, Not Stirred | 🍸 | An espresso martini |
| Luck of the Irish | ☘️ | An Irish coffee |
| Cherry on Top | 🍒 | Cascara |
| Note Perfect | 🎼 | Every one of the bag’s notes found in one cup |
| Sweet Tooth | 🍬 | Sweetness scored 5 |
| bArIsta Was Right | 🤓 | Followed the dial-in advice and rated the next brew higher |

New country puns: Aloha Kona (United States), Flat White Down Under
(Australia), Khawlani Calling (Saudi Arabia), Wild Thing (Sierra Leone).

### Custom badge art (later)

Emoji first. Custom art can then replace them one badge at a time: the coin
shows a picture if one exists for that badge, otherwise the emoji. So the
set can grow gradually.

**Making them with Gemini.** Gemini's image model can draw a matching set
if every request uses the same style description. Make them in the Gemini
app, or with a small script and your own Gemini key, kept on your computer
and never in the repo. A suggested style prompt:

```
A flat vector badge icon for a coffee app, centred on a plain transparent
background. Single subject: {subject}. Warm coffee palette: espresso brown
#3b2a20, caramel #a85a1c, crema #f3e2d1, with one accent colour. Thick
rounded outlines, simple shapes, no text, no letters, no numbers, no
gradients, no shadows. Readable at 48 pixels. Square, 512 × 512.
```

`{subject}` comes from a list, one per badge. For example:
- **Ice Ice Baby:** "an iced latte in a glass with ice cubes"
- **Big Bean Theory:** "an oversized coffee bean wearing glasses"
- **Flat White Walker:** "a friendly ghost made of milk foam holding a cup"

Notes:
- **Keep the ring, level and name drawn by the app.** Only the centre
  picture is generated. That way levels and colours stay exact, and image
  models are bad at spelling.
- **Keep real flags for countries.** Image models often get flags wrong.
  Emoji flags are accurate, or the app could draw flags itself.
- **Size:** shrink each image to 128 px WebP (a few KB each). About 170
  pictures come to well under 1 MB. They load only on the badges page.
- **Check each one by eye** before adding it. It's easy to regenerate the
  odd one that comes out off-style.

## 8. Build order for the offline part

1. Tip engine: a pure function from your log to "which tip, if any",
   with tests for each trigger. The line goes on the brew form, plus
   rest periods and the Settings switch.
2. The tips themselves, group by group (A and B first, as they're the
   most useful).
3. Badges: areas and varietals added to `origins.ts`, the badge rules
   as pure functions with tests, then the page, coins and unlock toast.

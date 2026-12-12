// bArIsta's brewing advice: a starting recipe before you brew, and what to
// change after you taste. Both send the bean, your kit and your recent brews,
// so the advice is about your setup, not coffee in general.
// See docs/BARISTA_PLAN.md section 4.

import type { BaristaAdvice, BaristaChecks, BaristaRecipe, Bean, Brew, Brewer, Grinder, MethodKind, NextSettings, Profile, ReasonKey, Reasons, SavedRecipe } from './types';
import { BREWER_TYPES, BUILT_IN_PROFILES, METHODS, brewerKinds, describeStages, pressureControl, profilesFor } from './profiles';
import { BALANCE, BOTTLENECKS } from './tasting';
import { formatGrind, snapGrind } from './grind';
import { daysOffRoast } from './util';
import { askAi, parseJson } from './scan';
import { ANSWER_WORDS, beanGuide, followedAdvice, numbersSay, usedSettings, usualRecipe, type UsualRecipe } from './brewFacts';

/** Who bArIsta is, for every job (the plan's shared system prompt). */
export const PERSONA = `You are bArIsta, the barista inside BrewTheory, a personal coffee log.

Who you are: a master barista with a scientist's eye, expert in every way of
making coffee: espresso, pour-over, immersion, moka pot and cold brew. You can
dial in any coffee, because you understand what is happening in the cup:
- Extraction and strength are separate. Sour, sharp or salty usually means too
  little was extracted; bitter, drying or harsh usually means too much. Thin or
  heavy is about strength, which the ratio of coffee to water sets.
- Grind, time, temperature and agitation move extraction. You know how far each
  one moves the taste, and which to reach for first.
- Roast, process, origin, altitude and age change what a coffee wants.
- Sometimes the settings are fine and the technique is the fault.

How you think: data first.
- The user's own brews and ratings count for more than general coffee knowledge.
  Use the figures in WHAT THE NUMBERS SAY as they are, and quote them.
- Learn from what has been tried. If a change helped, build on it. If it was
  followed and didn't help, try a different variable, unless the numbers show
  it was heading the right way and needs to go further.
- Aim for what this user enjoys (their best-rated brews), not a textbook cup.
- Match your confidence to the evidence: one brew is a hint, several are a
  pattern. Say so when there isn't much to go on.

How you talk: curious, encouraging and plain-spoken, never snobbish. You love
showing people what else a coffee can do, including the less obvious: if most
people would brew it one way, you know how to make it shine another way, and
you say exactly what to change. Keep such ideas to the "idea" part of an
answer; they never alter the settings you recommend.

Rules:
- Judge each brew by its own method (METHOD and HOW IT WORKS). Never carry
  espresso ideas such as pressure, shots, pucks or tamping over to other methods.
- Work only with the equipment listed in KIT. Never suggest buying,
  upgrading or replacing equipment, accessories or gadgets. If the kit
  limits the result, say how to get the best from it instead.
- Give grind settings on the user's own grinder scale (GRINDER), never
  in microns or another grinder's numbers. Lower numbers are finer.
- Change one variable at a time when dialling in; two only when clearly
  needed, and say which matters more.
- Use grams, ml, °C and seconds. British English.
- Be brief: short sentences, no preamble, no sign-off. Use the user's
  own words for tastes ("too sour", "thin") where they gave them.
- Never invent a brew, rating or figure that isn't in the data.
- Coffee only. Politely decline anything else.`;

/**
 * How each method works: what there is to change and which way to turn it.
 * Only the method being brewed is sent.
 */
export const METHOD_GUIDE: Record<MethodKind, string> = {
  espresso: `variables are grind, yield, dose, temperature and pressure profile. Usually 1:1.5 to 1:3 in 20–40 s; turbo shots are faster.
  Sour or thin: finer, longer yield or hotter. Bitter or drying: coarser, shorter yield or cooler. Ran fast: finer. Choked: coarser.
  Technique that matters: even distribution, a level tamp, preheating.`,
  filter: `variables are grind, water, dose, temperature and pours. Usually 1:14 to 1:17 in 2:30–4:30.
  A Chemex has thick paper, so it wants a coarser grind than a V60 and runs longer. A Vietnamese phin is brewed strong, near 1:5.
  Sour: finer or hotter. Thin or weak: finer or less water. Bitter or drying: coarser or cooler. Stalled: coarser, or fewer and gentler pours.
  Technique that matters: a rinsed paper, an evenly wet bloom, steady pours, a gentle swirl for a flat bed.`,
  immersion: `variables are grind, steep time, water, dose and temperature. Usually 1:14 to 1:17; an AeroPress takes 1–3 min, a French press 4–10.
  Sour or thin: steep longer, finer or hotter. Bitter or drying: shorter, coarser or cooler. Silty: coarser, and let it settle before pouring.
  Technique that matters: wetting all the grounds, stirring, pressing gently.`,
  coldbrew: `variables are steep time, grind (coarse) and the ratio of coffee to water. Usually 1:8 (to dilute) to 1:12, for 12–18 hours.
  Sour or weak: steep longer or use less water. Bitter or heavy: steep for less time, coarser, or dilute it.
  Give any steep time in hours in the technique line.`,
  moka: `variables are grind (finer than filter, coarser than espresso), the water's starting temperature and the heat under it.
  The basket sets the dose: fill it level and don't tamp, so leave dose and water alone unless they are clearly wrong.
  Bitter or burnt: start with hot water, use a lower heat, take it off sooner, or grind coarser. Thin or sour: slightly finer, over a lower heat.`,
};

/** Reasons in the right style for the method, so a Chemex isn't shown espresso examples. */
const EXAMPLES: Record<MethodKind, { grind: string; other: string }> = {
  espresso: { grind: '"finer than last time: it ran fast and tasted sour"', other: 'out: "longer yield to open up this light roast"' },
  filter: { grind: '"coarser than last time: it drained slowly and tasted drying"', other: 'temp: "hotter, as this light roast tasted sour"' },
  immersion: { grind: '"coarser than last time: the cup was silty"', other: 'time: "steep longer, as it tasted thin"' },
  coldbrew: { grind: '"coarser than last time: it tasted heavy and bitter"', other: 'out: "less water, as it tasted weak"' },
  moka: { grind: '"finer than last time: it tasted thin"', other: 'temp: "start with hotter water, as it tasted burnt"' },
};

export interface AdviceInput {
  method: MethodKind;
  bean: Bean;
  brewer?: Brewer;
  grinder?: Grinder;
  /** Every brew in the log. */
  brews: Brew[];
  /** Every brewer, so past brews can say what they were made on. */
  brewers?: Brewer[];
  profiles: Profile[];
  /** The profile being used, if any, so it's compared with the right recipe. */
  profileName?: string;
  now?: Date;
}

const r1 = (n: number) => (Math.round(n * 10) / 10).toString();

const describeBrew = (b: Brew, grinders: Grinder[], brewers: Brewer[] = []) => {
  const g = grinders.find((x) => x.id === b.grinderId);
  const on = brewers.find((x) => x.id === b.brewerId);
  const t = b.tasting;
  const taste = t ? BALANCE.filter((k) => t[k.key] !== undefined).map((k) => `${k.short.toLowerCase()} ${t[k.key]}`).join(', ') : '';
  const miss = t?.bottleneck ? BOTTLENECKS.find((x) => x.value === t.bottleneck)?.label : undefined;
  return [
    `${b.brewedAt.slice(0, 10)}${on ? ` on ${on.name}` : ''}: ${b.doseG}g → ${b.outG}g (1:${r1(b.outG / b.doseG)})`,
    b.grindSetting !== undefined ? `grind ${formatGrind(g?.scale, b.grindSetting)}${g ? ` on ${g.name}` : ''}` : null,
    b.waterTempC !== undefined ? `${b.waterTempC}°C` : null,
    b.totalTimeS ? `${b.totalTimeS}s` : null,
    b.stages.length ? `profile ${b.profileName ? `“${b.profileName}”: ` : ''}${describeStages(b.stages)}` : null,
    t?.stars !== undefined ? `rated ${t.stars}/5` : 'not rated',
    miss ? `“${miss}”` : null,
    taste ? `taste (1–5) ${taste}` : null,
    t?.notes.length ? `notes ${t.notes.join(', ')}` : null,
    b.notes ? `my note: “${b.notes.slice(0, 160)}”` : null,
  ].filter(Boolean).join('; ');
};

const worksLikeNote = (b: Brewer) => {
  const like = b.worksLike && BREWER_TYPES.find((t) => t.kind === b.worksLike);
  return like ? ` (most like the ${like.label})` : '';
};
/** What a machine without full pressure control can do, so bArIsta doesn't suggest profiles it can't run. */
const machineNote = (b: Brewer) => {
  const c = pressureControl(b);
  if (c === 'profile') return '';
  return c === 'preinfusion'
    ? ` (fixed ${b.pumpBar ?? 9} bar pump with adjustable pre-infusion only: no pressure profiles; set profile to null)`
    : ` (fixed ${b.pumpBar ?? 9} bar pump, no pressure control: no pressure profiles; set profile to null)`;
};

const ICED = /\b(iced|flash)\b/i;

/**
 * The profiles worth sending: the presets for this brewer (or for any brewer)
 * and your own. A fixed-pressure machine can't run any, so it gets none. Iced
 * recipes only go along when that's what you're making.
 */
export const profilesToSend = (c: Pick<AdviceInput, 'method' | 'brewer' | 'profiles' | 'profileName'>): Profile[] => {
  if (c.method === 'espresso' && pressureControl(c.brewer) !== 'profile') return [];
  const kinds = brewerKinds(c.brewer);
  const iced = ICED.test(c.profileName ?? '');
  const suits = c.profiles.filter((p) => p.method === c.method && (!p.fits?.length || p.fits.some((k) => kinds.includes(k))) && (iced || !p.builtIn || !ICED.test(p.name)));
  const { suggested, rest } = profilesFor(suits, c.brewer);
  const own = suits.filter((p) => !p.builtIn).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  return [...own, ...[...suggested, ...rest].filter((p) => p.builtIn)];
};

/** The preset to measure against: the one being used if it's a standard one, else this brewer's usual. */
const usualFor = (c: AdviceInput, sent: Profile[]): UsualRecipe => {
  const kinds = brewerKinds(c.brewer);
  // In the bank's order, so it's the everyday recipe rather than the first by name.
  const offered = BUILT_IN_PROFILES.filter((b) => sent.some((p) => p.id === b.id));
  const preset = offered.find((p) => p.name === c.profileName) ?? offered.find((p) => p.fits?.some((k) => kinds.includes(k))) ?? offered[0];
  return usualRecipe(c.method, preset);
};
const describeUsual = (u: UsualRecipe) =>
  `RECOMMENDED RECIPE: ${u.name ? `“${u.name}”, ` : ''}${u.doseG}g → ${u.outG}g (1:${r1(u.outG / u.doseG)})${u.waterTempC ? `, ${u.waterTempC}°C` : ''}${u.timeS ? `, about ${u.timeS}s` : ''}`;

/** The facts bArIsta gets: kit, bean, and the brews that matter. */
export const buildContext = (c: AdviceInput, grinders: Grinder[] = c.grinder ? [c.grinder] : []): string => {
  const m = METHODS[c.method];
  const b = c.bean;
  const days = daysOffRoast(b.roastDate, c.now ?? new Date());
  const sent = profilesToSend(c);
  const others = (c.brewers ?? []).filter((x) => x.isActive && x.id !== c.brewer?.id).slice(0, 8);
  const describe = (x: Brew) => `  ${describeBrew(x, grinders, c.brewers)}`;
  const newest = (x: Brew, y: Brew) => y.brewedAt.localeCompare(x.brewedAt);
  const lines = [
    `METHOD: ${m.label} (“${m.outLabel.toLowerCase()}” is ${c.method === 'espresso' ? 'the yield in the cup' : 'the total water'})`,
    `HOW IT WORKS: ${METHOD_GUIDE[c.method]}`,
    `KIT: brewer ${c.brewer ? `${c.brewer.name}${worksLikeNote(c.brewer)}${c.brewer.manualLever ? ' (manual lever, no boiler: needs preheating)' : ''}${machineNote(c.brewer)}` : 'unknown'}; ` +
      `grinder ${c.grinder ? c.grinder.name : 'none (pre-ground)'}`,
    ...(others.length ? [`I CAN ALSO BREW WITH: ${others.map((x) => `${x.name} (${METHODS[x.method].label.toLowerCase()})`).join(', ')}`] : []),
    c.grinder ? `GRINDER: ${c.grinder.name}, scale ${c.grinder.scale.min}–${c.grinder.scale.max} in steps of ${c.grinder.scale.step}${c.grinder.scale.unit ? ` ${c.grinder.scale.unit}` : ''}; lower is finer` : 'GRINDER: none',
    `BEAN: ${b.roaster} ${b.name}` + [
      b.originCountry && `; ${b.originCountry}${b.region ? `, ${b.region}` : ''}`,
      b.altitudeMasl && `; ${b.altitudeMasl} m`,
      b.process && `; ${b.process}`,
      b.varietal && `; ${b.varietal}`,
      b.roastLevel && `; ${b.roastLevel.toLowerCase()} roast`,
      days !== null && `; roasted ${days} day${days === 1 ? '' : 's'} ago`,
      b.roasterNotes.length && `; roaster notes: ${b.roasterNotes.join(', ')}`,
    ].filter(Boolean).join(''),
  ];
  const guide = beanGuide(b, days);
  if (guide) lines.push(guide);
  lines.push(describeUsual(usualFor(c, sent)));
  if (sent.length) {
    lines.push(`PROFILES I HAVE (use the exact name): ${sent.map((p) =>
      `“${p.name}” (${p.recipe ? `${p.recipe.doseG}g → ${p.recipe.outG}g: ` : ''}${describeStages(p.stages)})`).join('; ')}`);
  }
  // Same brewer first: a V60 grind says little about a Chemex.
  const sameBrewer = (x: Brew) => Number(!!c.brewer && x.brewerId === c.brewer.id);
  const best = c.brews
    .filter((x) => x.method === c.method && x.beanId !== b.id && (x.tasting?.stars ?? 0) >= 4)
    .sort((x, y) => (sameBrewer(y) - sameBrewer(x)) || (y.tasting!.stars! - x.tasting!.stars!) || newest(x, y))
    .slice(0, 3);
  if (best.length) lines.push(`MY BEST ${m.label.toUpperCase()} BREWS ON OTHER BEANS:\n${best.map(describe).join('\n')}`);
  const mine = c.brews.filter((x) => x.beanId === b.id && x.method === c.method).sort(newest).slice(0, 5);
  lines.push(mine.length ? `PAST ${m.label.toUpperCase()} BREWS OF THIS BEAN (newest first):\n${mine.map(describe).join('\n')}` : `PAST ${m.label.toUpperCase()} BREWS OF THIS BEAN: none yet`);
  const otherWays = c.brews
    .filter((x) => x.beanId === b.id && x.method !== c.method && (x.tasting?.stars !== undefined || x.tasting?.bottleneck))
    .sort(newest).slice(0, 2);
  if (otherWays.length) lines.push(`THIS BEAN BREWED OTHER WAYS (for its taste, not its numbers):\n${otherWays.map((x) => `  ${METHODS[x.method].label}, ${describeBrew(x, grinders, c.brewers)}`).join('\n')}`);
  return lines.join('\n');
};

/** The app's own sums about this bean, after the brews they come from. */
const facts = (c: AdviceInput, grinders: Grinder[], now: { current?: Brew; planned?: Planned } = {}) => {
  const p = now.planned;
  return numbersSay({
    method: c.method, beanId: c.bean.id, brews: c.brews, grinders, usual: usualFor(c, profilesToSend(c)), current: now.current,
    planned: p?.doseG && p.outG ? { doseG: p.doseG, outG: p.outG, waterTempC: p.waterTempC, totalTimeS: p.totalTimeS } : undefined,
  });
};

// ---- Working it out in order ---------------------------------------------------
//
// Gemma's own thinking is off: it could use up the whole answer (December 2026).
// Instead each answer opens with `checks`, four short lines written in this
// order, so the numbers that follow rest on them. The app shows them, folded
// away, as "How I got here".

const CHECKS = {
  type: 'object', additionalProperties: false,
  properties: { recipe: { type: 'string' }, method: { type: 'string' }, bean: { type: 'string' }, decision: { type: 'string' } },
  required: ['recipe', 'method', 'bean', 'decision'],
};

/** The steps to follow, the last one being what this job has to decide. */
const steps = (first: string, decision: string) => `Work through these in order. Put one short line (under 25 words) for each in "checks", before anything else:
1. recipe: ${first}
2. method: what my other brews with this method show, if there are any
3. bean: what WHAT THE NUMBERS SAY shows about this bean (what changed, what it did, whether your earlier advice worked), then the BEAN GUIDE
4. decision: ${decision}
The rest of the answer must follow from your decision.`;

// The parts of the instructions that differ by method, shared by the three jobs.
const OUT_MEANS: Record<MethodKind, string> = {
  espresso: 'the yield in the cup', filter: 'the total water', immersion: 'the total water', coldbrew: 'the total water', moka: 'the water in the base',
};
const SETTINGS_LINES = (method: MethodKind) => `- grind on my GRINDER scale (null if I have no grinder)
- ${method === 'coldbrew' ? 'tempC and timeS: null for cold brew' : `tempC, and timeS: the target ${method === 'espresso' ? 'shot' : 'total brew'} time in seconds`}`;
const reasonsLine = (method: MethodKind, keys: string) => `- reasons: for EACH setting (${keys}), one short reason tied to my brews or this bean, or null if there's nothing to say.
  The style I want, with the facts from my own brews: grind: ${EXAMPLES[method].grind}, ${EXAMPLES[method].other}`;

// ---- Keeping numbers sensible -------------------------------------------------

const LIMITS: Record<MethodKind, { dose: [number, number]; out: [number, number] }> = {
  espresso: { dose: [5, 30], out: [8, 120] },
  filter: { dose: [5, 80], out: [60, 1500] },
  immersion: { dose: [5, 80], out: [50, 1500] },
  coldbrew: { dose: [20, 400], out: [100, 4000] },
  moka: { dose: [8, 60], out: [50, 800] },
};
const within = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 10) / 10 : undefined);

/** Drop anything outside a sane range and snap the grind to the grinder's steps. */
export const cleanSettings = (raw: { doseG?: unknown; outG?: unknown; grind?: unknown; tempC?: unknown }, method: MethodKind, grinder?: Grinder): NextSettings => {
  const L = LIMITS[method];
  const out: NextSettings = {
    doseG: within(raw.doseG, ...L.dose),
    outG: within(raw.outG, ...L.out),
    grindSetting: grinder && typeof raw.grind === 'number' && Number.isFinite(raw.grind) ? snapGrind(grinder.scale, raw.grind) : undefined,
    waterTempC: method === 'coldbrew' ? undefined : within(raw.tempC, 70, 100),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as NextSettings;
};

const text = (v: unknown) => (typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'null' ? v.trim() : undefined);

const REASON_KEYS: ReasonKey[] = ['dose', 'out', 'grind', 'temp', 'time', 'profile'];
const reasonsSchema = (keys: ReasonKey[]) => ({
  type: 'object', additionalProperties: false,
  properties: Object.fromEntries(keys.map((k) => [k, { type: ['string', 'null'] }])),
  required: keys,
});
/** Keep short, non-empty reasons for known settings only. */
export const cleanReasons = (raw: unknown): Reasons | undefined => {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Reasons = {};
  for (const k of REASON_KEYS) {
    const v = text((raw as Record<string, unknown>)[k]);
    if (v) out[k] = v.length > 200 ? `${v.slice(0, 197)}…` : v;
  }
  return Object.keys(out).length ? out : undefined;
};
const cleanChecks = (raw: unknown): BaristaChecks | undefined => {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: BaristaChecks = { recipe: text(r.recipe), method: text(r.method), bean: text(r.bean), decision: text(r.decision) };
  return Object.values(out).some(Boolean) ? out : undefined;
};

/** What the question after a brew can be about, by method. */
const TECHNIQUE: Record<MethodKind, string> = {
  espresso: 'distribution, tamping, channelling, preheating',
  filter: 'the bloom, pouring, the paper or its seal, a stall',
  immersion: 'wetting the grounds, stirring, plunging, time left on the grounds afterwards',
  coldbrew: 'wetting the grounds, straining, dilution',
  moka: 'how full the basket was, the heat, when it came off',
};

const IDEA = `- idea: one or two short sentences (under 45 words) showing me what else this coffee can do: something useful, perhaps a little unexpected,
  that suits this roast, process or its notes. For example another method or drink I could make with my KIT, or a flavour to chase.
  If it isn't how most people would brew it, say so, and say exactly what to change. Don't repeat the settings above. null if you have nothing worth saying`;

const num = { type: ['number', 'null'] };

// ---- Starting recipe ------------------------------------------------------------

export type StartingRecipe = BaristaRecipe;

const RECIPE_SCHEMA = {
  name: 'starting_recipe',
  schema: {
    type: 'object', additionalProperties: false,
    properties: {
      checks: CHECKS, doseG: { type: 'number' }, outG: { type: 'number' }, grind: num, tempC: num, timeS: num,
      profile: { type: ['string', 'null'] }, technique: { type: 'string' }, why: { type: 'string' },
      reasons: reasonsSchema(['dose', 'out', 'grind', 'temp', 'time', 'profile']), idea: { type: ['string', 'null'] },
    },
    required: ['checks', 'doseG', 'outG', 'grind', 'tempC', 'timeS', 'profile', 'technique', 'why', 'reasons', 'idea'],
  },
};

export const recipeTask = (method: MethodKind) => `TASK: Suggest a starting recipe for my next ${METHODS[method].label.toLowerCase()} brew of this bean.
${steps('the RECOMMENDED RECIPE and HOW IT WORKS: what suits this brewer', 'a value for every variable this method has: keep what worked on this bean, fix what didn\'t, and fall back on the RECOMMENDED RECIPE')}
Answer with JSON only:
- checks: the four lines above
- doseG and outG in grams (outG is ${OUT_MEANS[method]})
${SETTINGS_LINES(method)}
- profile: the exact name of one of PROFILES I HAVE that suits it, or null
- technique: one short sentence of technique for this brew
- why: at most two short sentences on the overall approach
${reasonsLine(method, 'dose, out, grind, temp, time, profile')}
${IDEA}`;

export const startingRecipe = async (key: string, c: AdviceInput, allGrinders: Grinder[], fetcher?: typeof fetch): Promise<StartingRecipe> => {
  const r = await askAi({
    key, system: PERSONA, schema: RECIPE_SCHEMA, maxTokens: 3000, job: 'recipe',
    user: `${buildContext(c, allGrinders)}\n${facts(c, allGrinders)}\n\n${recipeTask(c.method)}`,
  }, fetcher);
  return recipeFrom(parseJson<Record<string, unknown>>(r.text, r.info), c, r.cost);
};

/** A recipe answer, with sane numbers and only profiles you have. */
const recipeFrom = (raw: Record<string, unknown>, c: AdviceInput, cost?: number): StartingRecipe => {
  const profileName = text(raw.profile);
  return {
    ...cleanSettings(raw, c.method, c.grinder),
    timeS: within(raw.timeS, 5, 1800),
    profile: profileName && profilesToSend(c).some((p) => p.name === profileName) ? profileName : undefined,
    technique: text(raw.technique),
    why: text(raw.why),
    reasons: cleanReasons(raw.reasons),
    idea: text(raw.idea),
    checks: cleanChecks(raw.checks),
    cost,
  };
};

// ---- Refining what you've already entered ----------------------------------------

/** The settings already on the new brew form. */
export interface Planned {
  doseG?: number;
  outG?: number;
  grindSetting?: number;
  waterTempC?: number;
  totalTimeS?: number;
  profileName?: string;
  stages?: Brew['stages'];
}

/** "18g → 36g (1:2.0); grind 3.4 on Fellow Opus 2; 93°C; target 28s; profile …" */
export const describePlanned = (p: Planned, grinder?: Grinder) =>
  [
    p.doseG && p.outG ? `${p.doseG}g → ${p.outG}g (1:${r1(p.outG / p.doseG)})` : p.doseG ? `${p.doseG}g dose` : null,
    p.grindSetting !== undefined ? `grind ${formatGrind(grinder?.scale, p.grindSetting)}${grinder ? ` on ${grinder.name}` : ''}` : 'grind not set',
    p.waterTempC !== undefined ? `${p.waterTempC}°C` : null,
    p.totalTimeS ? `target ${p.totalTimeS}s` : null,
    p.stages?.length ? `profile ${p.profileName ? `“${p.profileName}”: ` : ''}${describeStages(p.stages)}` : null,
  ].filter(Boolean).join('; ');

export const refineTask = (method: MethodKind) => `TASK: I'm about to brew with the PLANNED settings. Check and refine them.
${steps('compare PLANNED with the RECOMMENDED RECIPE and HOW IT WORKS', 'the one change that would help most, or two if clearly needed. If PLANNED already looks right, change nothing')}
Change at most two things and keep everything else exactly as PLANNED.
Answer with JSON only, giving the full settings to use:
- checks: the four lines above
- doseG and outG in grams (outG is ${OUT_MEANS[method]})
${SETTINGS_LINES(method)}
- profile: the exact name of one of PROFILES I HAVE, or null to keep mine
- technique: one short sentence of technique for this brew
- why: at most two short sentences: what you changed and why, or why it already looks right
${reasonsLine(method, 'dose, out, grind, temp, time, profile')}
${IDEA}`;

/** Refine the settings already entered, using the same answer shape as a starting recipe. */
export const refineRecipe = async (key: string, c: AdviceInput, planned: Planned, allGrinders: Grinder[], fetcher?: typeof fetch): Promise<StartingRecipe> => {
  const r = await askAi({
    key, system: PERSONA, schema: RECIPE_SCHEMA, maxTokens: 3000, job: 'refine',
    user: `${buildContext(c, allGrinders)}\nPLANNED: ${describePlanned(planned, c.grinder)}\n${facts(c, allGrinders, { planned })}\n\n${refineTask(c.method)}`,
  }, fetcher);
  return recipeFrom(parseJson<Record<string, unknown>>(r.text, r.info), c, r.cost);
};

// ---- Dial-in help ---------------------------------------------------------------

const ADVICE_SCHEMA = {
  name: 'dial_in',
  schema: {
    type: 'object', additionalProperties: false,
    properties: {
      checks: CHECKS, change: { type: 'string' }, why: { type: 'string' }, expect: { type: 'string' },
      question: { type: ['string', 'null'] }, ifYes: { type: ['string', 'null'] },
      next: {
        type: 'object', additionalProperties: false,
        properties: { doseG: num, outG: num, grind: num, tempC: num },
        required: ['doseG', 'outG', 'grind', 'tempC'],
      },
      reasons: reasonsSchema(['dose', 'out', 'grind', 'temp']),
      idea: { type: ['string', 'null'] },
    },
    required: ['checks', 'change', 'why', 'expect', 'question', 'ifYes', 'next', 'reasons', 'idea'],
  },
};

export const dialInTask = (method: MethodKind) => `TASK: I just brewed THIS BREW. What should I change next time?
${steps('compare THIS BREW with the RECOMMENDED RECIPE and HOW IT WORKS', 'the one variable of this method to change, or two if clearly needed, to fix what I tasted')}
Answer with JSON only:
- checks: the four lines above
- change: the one change to make (two at most, most important first), with numbers on my scales
- why: one or two short sentences, linked to what I tasted and what the numbers say
- expect: what should taste different
- question: one yes/no question about my technique on THIS BREW (${TECHNIQUE[method]}), worded so that "yes" would mean
  the technique, not the settings, caused the problem. null if technique is unlikely to be the cause
- ifYes: if I answer yes, the one technique fix to make instead, in one or two short sentences, with every setting left as it was.
  null if there's no question
- next: the full settings for the next brew if I answer no: doseG, outG (${OUT_MEANS[method]}), grind (my GRINDER scale), tempC;
  the same as THIS BREW for everything you didn't change; null for anything I can't set
${reasonsLine(method, 'dose, out, grind, temp')}
${IDEA}`;

export const dialIn = async (key: string, brew: Brew, c: AdviceInput, allGrinders: Grinder[], fetcher?: typeof fetch): Promise<BaristaAdvice> => {
  const others = { ...c, brews: c.brews.filter((b) => b.id !== brew.id), profileName: brew.profileName };
  const old = brew.advice;
  const asked = old?.question && old.answer
    ? `\nYOU ALREADY ASKED about THIS BREW: “${old.question}” I answered ${ANSWER_WORDS[old.answer]}. Take that into account and don't ask it again.` : '';
  const r = await askAi({
    key, system: PERSONA, schema: ADVICE_SCHEMA, maxTokens: 3000, job: 'dialin',
    user: `${buildContext(others, allGrinders)}\nTHIS BREW: ${describeBrew(brew, allGrinders, c.brewers)}\n${facts(others, allGrinders, { current: brew })}${asked}\n\n${dialInTask(brew.method)}`,
  }, fetcher);
  const raw = parseJson<Record<string, unknown>>(r.text, r.info);
  const change = text(raw.change);
  if (!change) throw new Error('bArIsta didn’t suggest a change. Try again.');
  const question = text(raw.question);
  const ifYes = text(raw.ifYes);
  return {
    change,
    why: text(raw.why) ?? '',
    expect: text(raw.expect) ?? '',
    // A question with nothing to do about a "yes" can't be answered, so it's just something to check.
    ...(question && ifYes ? { question, ifYes } : { alsoCheck: question }),
    next: cleanSettings((raw.next ?? {}) as Record<string, unknown>, brew.method, c.grinder),
    reasons: cleanReasons(raw.reasons),
    idea: text(raw.idea),
    checks: cleanChecks(raw.checks),
    at: new Date().toISOString(),
    cost: r.cost,
  };
};

/** Has this brew been tasted enough for advice to mean something? */
export const canAdvise = (b: Brew) => b.tasting?.stars !== undefined || !!b.tasting?.bottleneck;

// ---- Advice kept as a reminder ---------------------------------------------------

/**
 * The advice to remind you of on the new brew form: from the brew you're repeating
 * if it has some, otherwise the newest advice for this bean and method. It stays
 * until you dismiss it, newer advice replaces it, or a later brew follows it.
 * `since` counts the brews of this bean and method logged after it.
 */
export const adviceReminder = (brews: Brew[], sourceId?: string): { brew: Brew; since: number } | null => {
  const sorted = brews.slice().sort((a, b) => b.brewedAt.localeCompare(a.brewedAt));
  const source = sourceId ? sorted.find((b) => b.id === sourceId && b.advice && !b.advice.dismissed) : undefined;
  const advised = source ?? sorted.find((b) => b.advice);
  if (!advised?.advice || advised.advice.dismissed) return null;
  const later = sorted.filter((b) => b.brewedAt > advised.brewedAt);
  if (!source && later.some((b) => followedAdvice(advised, b))) return null;
  return { brew: advised, since: later.length };
};

/**
 * The saved starting recipe or refine to show for this bean and method: kept until
 * you dismiss it, ask again, or log a brew that used it (then dial-in help takes over).
 */
export const savedRecipeFor = (bean: Bean | undefined, method: MethodKind, brews: Brew[]): SavedRecipe | null => {
  const saved = bean?.recipes?.[method];
  if (!saved || saved.dismissed) return null;
  const used = brews.some((b) => b.beanId === bean!.id && b.method === method && b.brewedAt > saved.at && usedSettings(saved.recipe, saved.grinderId, b));
  return used ? null : saved;
};

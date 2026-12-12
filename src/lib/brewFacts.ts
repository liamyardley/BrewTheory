// What the app works out for bArIsta, so the AI judges and never does sums:
// what a bean like this usually wants, how this brew compares with the usual
// recipe, what changed between brews, and whether earlier advice worked.

import type { BaristaAdvice, Bean, Brew, Brewer, Grinder, MethodKind, NextSettings, Profile } from './types';
import { METHODS, brewerKinds, totalSeconds } from './profiles';
import { daysOffRoast, formatDuration } from './util';
import { bottleneckLabel } from './tasting';
import { formatGrind } from './grind';

const r1 = (n: number) => (Math.round(n * 10) / 10).toString();
const ratio = (doseG: number, outG: number) => `1:${r1(outG / doseG)}`;
const day = (b: Brew) => b.brewedAt.slice(0, 10);

// ---- What a bean like this usually wants ---------------------------------------

const ROAST_GUIDE: Record<string, string> = {
  light: 'light roasts are dense and harder to extract, with bright acidity and clear origin flavours. They want a finer grind, hotter water (about 94–98 °C) and a longer ratio. Most people prefer them as filter, but brewed with care they make a superb, fruity espresso: finer, hotter and longer, about 1:2.5 to 1:3',
  'medium-light': 'medium-light roasts keep their fruit but are easier to extract than a light roast. They like fairly hot water (about 93–96 °C), shine as filter, and make a lively espresso at about 1:2 to 1:2.5',
  medium: 'medium roasts are balanced and forgiving, at home as espresso or filter (about 92–95 °C)',
  'medium-dark': 'medium-dark roasts extract easily, with chocolate, nuts and more body. They like slightly cooler water (about 90–93 °C). Classic for espresso, moka and milk drinks, and a cooler, coarser filter keeps them sweet',
  dark: 'dark roasts extract very easily and turn bitter or ashy fast. They want cooler water (about 85–91 °C), a coarser grind and a shorter ratio. Good with milk, in a moka pot or phin, or as cold brew',
};

const PROCESS_GUIDE: [RegExp, string][] = [
  [/decaf/i, 'decaf often runs fast, so it may need a finer grind, and it stales sooner'],
  [/anaerobic|carbonic|ferment|co-?ferment/i, 'fermented coffees have bold, boozy fruit; a slightly cooler or coarser brew keeps that in check'],
  [/natural|dry process/i, 'naturals are fruity, sweet and fuller; if they taste funky or heavy, go slightly cooler or coarser'],
  [/honey|pulped/i, 'honey process sits between washed and natural: sweet and round'],
  [/wet.?hull|giling/i, 'wet-hulled coffees are earthy and full-bodied with low acidity'],
  [/washed|wet process/i, 'washed coffees are clean and bright, so the origin shows clearly'],
];

const VARIETAL_GUIDE: [RegExp, string][] = [
  [/ge[i]?sha/i, 'Gesha is delicate and floral: a clean, gentle brew keeps the jasmine and bergamot'],
  [/\bSL ?-?(28|34)\b/i, 'SL28 and SL34 are known for vivid blackcurrant and bright acidity'],
  [/pacamara|maragogi/i, 'large beans like Pacamara grind unevenly, so go gently on agitation'],
  [/robusta|canephora/i, 'robusta is strong, bitter and heavy: cooler water, and it loves milk and sugar'],
];

/** Where the bean is in its life. Light roasts take longer to open up and last longer. */
export const ageGuide = (bean: Bean, days: number | null, method?: MethodKind): string | undefined => {
  if (days === null || days < 0) return undefined;
  const late = /light/i.test(bean.roastLevel ?? '') ? 7 : 0;
  const at = `${days} day${days === 1 ? '' : 's'} off roast`;
  const gas = method === 'espresso' ? 'a longer pre-infusion helps, and shots will change from day to day' : 'give it a longer bloom';
  if (days < 5 + late / 2) return `${at}, so very fresh and full of gas, which fights the water: ${gas}. It should open up over the next week or two`;
  if (days <= 28 + late) return `${at}, so in its prime: the best time to chase a 5/5`;
  if (days <= 50 + late) return `${at}, so just past its peak: aroma starts to fade and it extracts less readily, so go a touch finer or hotter than when it was fresh`;
  return `${at}, so getting old: flavours fade. Grind finer, brew hotter, and use it up soon`;
};

/** General knowledge about this roast, process, altitude, variety and age, for the one bean being brewed. */
export const beanGuide = (bean: Bean, days: number | null, method?: MethodKind): string | null => {
  const match = (list: [RegExp, string][], v?: string) => (v ? list.find(([re]) => re.test(v))?.[1] : undefined);
  const high = bean.altitudeMasl === undefined ? undefined
    : bean.altitudeMasl >= 1700 ? `grown high (${bean.altitudeMasl} m), so the beans are dense: they take a finer grind and hotter water, and reward it with acidity and sweetness`
      : bean.altitudeMasl < 1100 ? `grown low (${bean.altitudeMasl} m), so the beans are softer and extract easily: go gentler`
        : undefined;
  const found = new Set(bean.discoveredNotes.map((n) => n.toLowerCase()));
  const missing = bean.roasterNotes.filter((n) => !found.has(n.toLowerCase()));
  const notes = !bean.roasterNotes.length ? undefined
    : !missing.length ? `I have already tasted every note on the bag (${bean.roasterNotes.join(', ')})`
      : found.size ? `notes on the bag I have not tasted yet: ${missing.join(', ')}. Bringing those out is part of a 5/5`
        : `the bag promises ${missing.join(', ')}, and I have not picked any of them out yet. Bringing them out is part of a 5/5`;
  const parts = [
    ageGuide(bean, days, method), bean.roastLevel ? ROAST_GUIDE[bean.roastLevel.toLowerCase()] : undefined,
    match(PROCESS_GUIDE, bean.process), high, match(VARIETAL_GUIDE, bean.varietal), notes,
  ].filter((x): x is string => !!x).map((x) => x[0].toUpperCase() + x.slice(1));
  return parts.length ? `BEAN GUIDE (general knowledge; my own brews count for more):\n${parts.map((x) => `  - ${x}.`).join('\n')}` : null;
};

// ---- What makes each brewer different -------------------------------------------

interface BrewerFacts {
  about: string;
  /** [water in g, shortest, longest] total brew times in seconds, smallest first. */
  times?: [number, number, number][];
}

/** Keyed by brewerKinds. A Chemex and a V60 are both "filter", but they aren't brewed alike. */
const BREWERS: Record<string, BrewerFacts> = {
  v60: {
    about: 'a cone with thin paper and one large hole, so it drains fast and depends on the grind and the pour. Medium-fine grind. The cup is bright and clear, and lifts fruit and acidity',
    times: [[250, 150, 210], [500, 180, 240]],
  },
  chemex: {
    about: 'much thicker paper than a V60, so it drains more slowly: it needs a clearly COARSER grind (medium-coarse) AND a LONGER brew than a V60. Never judge it by V60 times. The cup is very clean, light-bodied and tea-like, with low bitterness and softer fruit than a V60',
    times: [[300, 210, 270], [500, 240, 300], [800, 300, 360]],
  },
  kalita: {
    about: 'a flat bed with three small holes, so it drains evenly and forgives an uneven pour. Medium grind, a little coarser than a V60. The cup is sweet, round and balanced',
    times: [[300, 180, 220], [500, 210, 240]],
  },
  phin: { about: 'a slow metal drip with no paper, brewed small and strong (near 1:5). The cup is heavy and intense, made for condensed milk', times: [[100, 240, 360]] },
  frenchpress: { about: 'full immersion with a metal filter: coarse to medium grind, 4–10 minutes. The cup is heavy and full-bodied, with oils and some silt' },
  aeropress: { about: 'a short immersion (1–3 minutes) pressed through paper: medium-fine grind. Small, flexible and forgiving, from clean to concentrated' },
  clever: { about: 'immersion, then a paper filter: medium grind, 2–4 minutes. Full flavour with a clean finish, and hard to get wrong' },
  moka: { about: 'steam pressure pushes water up through the basket: strong and intense, between filter and espresso' },
  lever: { about: 'a manual espresso lever: preheat it well, and use the pressure by hand. It can be gentle on light roasts' },
};

const factsFor = (b?: Pick<Brewer, 'name' | 'manualLever' | 'worksLike'>) => brewerKinds(b).map((k) => BREWERS[k]).find(Boolean);

/** "a cone with thin paper…", or nothing for a brewer the app doesn't know. */
export const aboutBrewer = (b?: Pick<Brewer, 'name' | 'manualLever' | 'worksLike'>) => factsFor(b)?.about;

/** The time this brewer should take with this much water, in seconds. */
export const targetTime = (b: Pick<Brewer, 'name' | 'manualLever' | 'worksLike'> | undefined, waterG: number): [number, number] | undefined => {
  const t = factsFor(b)?.times;
  if (!t) return undefined;
  const round = (n: number) => Math.round(n / 5) * 5;
  const hi = t.findIndex(([w]) => w >= waterG);
  if (hi === 0) return [t[0][1], t[0][2]];
  if (hi < 0) return [t[t.length - 1][1], t[t.length - 1][2]];
  const [a, b2] = [t[hi - 1], t[hi]];
  const f = (waterG - a[0]) / (b2[0] - a[0]);
  return [round(a[1] + f * (b2[1] - a[1])), round(a[2] + f * (b2[2] - a[2]))];
};
export const describeTarget = ([lo, hi]: [number, number]) => `${formatDuration(lo)}–${formatDuration(hi)} (${lo}–${hi} s)`;

// ---- Advice, once the question has been answered --------------------------------

export interface EffectiveAdvice { change: string; why: string; next: NextSettings; techniqueOnly: boolean }

/**
 * What the advice comes to. A "yes" to its question means technique was the
 * cause, so that's the one thing to fix and every setting stays as it was.
 */
export const effectiveAdvice = (brew: Brew): EffectiveAdvice | null => {
  const a = brew.advice;
  if (!a) return null;
  if (a.answer === 'yes' && a.question && a.ifYes) {
    const same: NextSettings = { doseG: brew.doseG, outG: brew.outG, grindSetting: brew.grindSetting, waterTempC: brew.waterTempC };
    return {
      change: a.ifYes,
      why: 'Fix this first and keep your settings the same, so you can taste what it does.',
      next: Object.fromEntries(Object.entries(same).filter(([, v]) => v !== undefined)) as NextSettings,
      techniqueOnly: true,
    };
  }
  return { change: a.change, why: a.why, next: a.next, techniqueOnly: false };
};

/** True when a brew used every suggested setting (the grind only counts on the same grinder). */
export const usedSettings = (next: NextSettings, grinderId: string | undefined, b: Brew): boolean => {
  let compared = 0;
  for (const k of ['doseG', 'outG', 'grindSetting', 'waterTempC'] as const) {
    if (next[k] === undefined) continue;
    if (k === 'grindSetting' && b.grinderId !== grinderId) continue;
    if (b[k] !== next[k]) return false;
    compared++;
  }
  return compared > 0;
};

/** True when a later brew followed a brew's dial-in advice. */
export const followedAdvice = (advised: Brew, later: Brew): boolean => {
  const a = effectiveAdvice(advised);
  return !!a && usedSettings(a.next, advised.grinderId, later);
};

// ---- What the numbers say ---------------------------------------------------------

export interface UsualRecipe { name?: string; doseG: number; outG: number; waterTempC?: number; timeS?: number }

/** A preset's recipe, with the method's defaults for anything it doesn't give. */
export const usualRecipe = (method: MethodKind, preset?: Profile): UsualRecipe => ({
  ...METHODS[method].defaults, ...preset?.recipe, name: preset?.name,
  timeS: preset && method !== 'coldbrew' ? totalSeconds(preset.stages) || undefined : undefined,
});

type Numbers = Pick<Brew, 'outG' | 'doseG'> & Partial<Pick<Brew, 'waterTempC' | 'totalTimeS'>>;

const againstUsual = (b: Numbers, u: UsualRecipe): string => {
  const mine = b.outG / b.doseG;
  const usual = u.outG / u.doseG;
  const parts = [
    Math.abs(mine - usual) < 0.1 ? `same ratio (${ratio(b.doseG, b.outG)})`
      : `ratio ${ratio(b.doseG, b.outG)}, ${mine > usual ? 'longer' : 'shorter'} than ${ratio(u.doseG, u.outG)}`,
  ];
  if (b.waterTempC !== undefined && u.waterTempC !== undefined) {
    const d = r1(Math.abs(b.waterTempC - u.waterTempC));
    parts.push(d === '0' ? 'same temperature' : `${d} °C ${b.waterTempC > u.waterTempC ? 'hotter' : 'cooler'}`);
  }
  // Times only compare when the brews are about the same size.
  if (b.totalTimeS && u.timeS && Math.abs(b.outG - u.outG) <= u.outG * 0.2) {
    const d = Math.round(b.totalTimeS - u.timeS);
    parts.push(Math.abs(d) < 5 ? 'about the same time' : `${Math.abs(d)} s ${d > 0 ? 'slower' : 'faster'}`);
  }
  return parts.join(', ');
};

const result = (from: Brew, to: Brew): string => {
  const a = from.tasting?.stars;
  const b = to.tasting?.stars;
  const was = bottleneckLabel(from.tasting?.bottleneck);
  const now = bottleneckLabel(to.tasting?.bottleneck);
  return [
    a !== undefined && b !== undefined ? `rating ${a} → ${b} (${b > a ? 'better' : b < a ? 'worse' : 'no change'})` : b === undefined ? 'not rated' : `rated ${b}`,
    now ? (was === now ? `still “${now}”` : was ? `“${was}” → “${now}”` : `“${now}”`) : null,
  ].filter(Boolean).join(', ');
};

/** "grind 6.5 → 6.8 (coarser); 30 s faster; rating 3 → 3 (no change), still “Too bitter / dry”" */
const compare = (from: Brew, to: Brew, grinder?: Grinder): string => {
  const set: string[] = [];
  const g = (v: number) => formatGrind(grinder?.scale, v);
  if (from.grindSetting !== undefined && to.grindSetting !== undefined && from.grindSetting !== to.grindSetting) {
    set.push(`grind ${g(from.grindSetting)} → ${g(to.grindSetting)} (${to.grindSetting < from.grindSetting ? 'finer' : 'coarser'})`);
  }
  if (from.doseG !== to.doseG) set.push(`dose ${from.doseG} → ${to.doseG} g`);
  if (from.outG !== to.outG) set.push(`${METHODS[to.method].outLabel.toLowerCase()} ${from.outG} → ${to.outG} g`);
  if (from.waterTempC !== undefined && to.waterTempC !== undefined && from.waterTempC !== to.waterTempC) {
    set.push(`${from.waterTempC} → ${to.waterTempC} °C`);
  }
  const d = from.totalTimeS && to.totalTimeS ? Math.round(to.totalTimeS - from.totalTimeS) : 0;
  return [
    set.length ? set.join(', ') : 'same settings',
    d ? `${Math.abs(d)} s ${d > 0 ? 'slower' : 'faster'}` : null,
    result(from, to),
  ].filter(Boolean).join('; ');
};

/** What bArIsta said after a brew, whether the next one followed it, and what came of it. */
const adviceRecord = (advised: Brew, next?: Brew): string | null => {
  const a = effectiveAdvice(advised);
  if (!a) return null;
  const asked = advised.advice!.answer && advised.advice!.question
    ? ` (you asked “${advised.advice!.question}”, I answered ${ANSWER_WORDS[advised.advice!.answer]})` : '';
  const outcome = !next ? 'I haven’t brewed it since'
    : followedAdvice(advised, next) ? `I ${a.techniqueOnly ? 'kept the settings as you said' : 'followed it'} on ${day(next)}: ${result(advised, next)}`
      : `I didn’t follow it on ${day(next)}`;
  return `After ${day(advised)} you advised “${a.change}”${asked}. ${outcome}.`;
};
export const ANSWER_WORDS: Record<NonNullable<BaristaAdvice['answer']>, string> = { yes: 'yes', no: 'no', unsure: 'not sure' };

/**
 * The sums, done for bArIsta. `current` is the brew being dialled in; `planned`
 * the settings about to be used. Grinds and times are only compared between
 * brews on the same brewer and grinder.
 */
export const numbersSay = (input: {
  method: MethodKind; bean: Bean; brews: Brew[]; grinders: Grinder[]; usual: UsualRecipe; current?: Brew; planned?: Numbers;
  /** The brewer in use: its times, and the 5/5 being chased, are its own. */
  brewer?: Brewer; brewers?: Brewer[];
  /** Iced recipes run to their own clock. */
  noTarget?: boolean;
}): string => {
  const { current, planned, usual, brewer } = input;
  const mine = input.brews
    .filter((b) => b.beanId === input.bean.id && b.method === input.method && b.id !== current?.id && (!current || b.brewedAt < current.brewedAt))
    .concat(current ? [current] : [])
    .sort((a, b) => a.brewedAt.localeCompare(b.brewedAt));
  const lines: string[] = [];
  if (current) lines.push(`THIS BREW against the RECOMMENDED RECIPE: ${againstUsual(current, usual)}.`);
  if (planned) lines.push(`PLANNED against the RECOMMENDED RECIPE: ${againstUsual(planned, usual)}.`);

  const now = current ?? planned;
  const target = brewer && !input.noTarget ? targetTime(brewer, now?.outG ?? usual.outG) : undefined;
  if (brewer && target) {
    const t = now?.totalTimeS;
    const verdict = !t ? '' : t < target[0] ? ` ${current ? 'THIS BREW' : 'PLANNED'} is ${target[0] - t} s too fast for it.`
      : t > target[1] ? ` ${current ? 'THIS BREW' : 'PLANNED'} is ${t - target[1]} s too slow for it.` : ` ${current ? 'THIS BREW' : 'PLANNED'} is inside that.`;
    lines.push(`Target time for the ${brewer.name} with ${now?.outG ?? usual.outG} g of water: ${describeTarget(target)}.${verdict}`);
  }

  const pairs = mine.slice(1).map((b, i) => [mine[i], b] as const).filter(([a, b]) => a.brewerId === b.brewerId && a.grinderId === b.grinderId);
  for (const [a, b] of pairs.slice(-3)) lines.push(`${day(a)} → ${day(b)}: ${compare(a, b, input.grinders.find((g) => g.id === b.grinderId))}.`);

  const advised = mine.filter((b) => b.advice && b.id !== current?.id).slice(-3);
  for (const b of advised) {
    const said = adviceRecord(b, mine[mine.indexOf(b) + 1]);
    if (said) lines.push(said);
  }

  // The goal: 5/5 with this bean on this brewer, starting from the best so far.
  const rated = mine.filter((b) => b.tasting?.stars !== undefined);
  const top = (list: Brew[]) => (list.length ? list.reduce((x, y) => (y.tasting!.stars! >= x.tasting!.stars! ? y : x)) : undefined);
  const nameOf = (b: Brew) => (brewer && b.brewerId === brewer.id ? brewer.name : input.brewers?.find((x) => x.id === b.brewerId)?.name);
  const settings = (b: Brew) => [
    `${b.doseG}g → ${b.outG}g`,
    b.grindSetting !== undefined ? `grind ${formatGrind(input.grinders.find((g) => g.id === b.grinderId)?.scale, b.grindSetting)}` : null,
    b.waterTempC !== undefined ? `${b.waterTempC} °C` : null, b.totalTimeS ? `${b.totalTimeS} s` : null,
  ].filter(Boolean).join(', ');
  const best = top(brewer ? rated.filter((b) => b.brewerId === brewer.id) : rated);
  const on = brewer ? ` on the ${brewer.name}` : '';
  if (!best) {
    lines.push(`GOAL: 5/5 with this bean${on}. No rated brew of it${on} yet.`);
  } else {
    const stars = best.tasting!.stars!;
    const age = daysOffRoast(input.bean.roastDate, best.brewedAt);
    const which = best.id === current?.id ? 'THIS BREW' : day(best);
    const tag = bottleneckLabel(best.tasting?.bottleneck);
    const detail = `${which}, rated ${stars}${age !== null && age >= 0 ? `, ${age} days off roast` : ''}: ${settings(best)}${tag ? `; marked “${tag}”` : ''}`;
    lines.push(stars >= 5
      ? `GOAL REACHED${on}: ${detail}. Repeat it, adjusting only for the bean's age.`
      : `GOAL: 5/5 with this bean${on}. Best so far is ${detail}. Still ${r1(5 - stars)} short.`);
    const g = input.grinders.find((x) => x.id === best.grinderId);
    const compared = pairs.slice(-3).some(([a, b]) => a.id === best.id && b.id === current?.id);
    if (current && best.id !== current.id && best.grinderId === current.grinderId && best.brewerId === current.brewerId && !compared) {
      lines.push(`From that best to THIS BREW: ${compare(best, current, g)}.`);
    }
  }
  const elsewhere = brewer ? top(rated.filter((b) => b.brewerId !== brewer.id)) : undefined;
  if (elsewhere && elsewhere.tasting!.stars! > (best?.tasting?.stars ?? 0)) {
    lines.push(`It has done better on another brewer: ${elsewhere.tasting!.stars} on ${day(elsewhere)}${nameOf(elsewhere) ? ` with the ${nameOf(elsewhere)}` : ''}. Its grind and time don't carry over, but its taste shows what the bean can do.`);
  }
  lines.push(rated.length
    ? `Evidence: ${rated.length} rated brew${rated.length === 1 ? '' : 's'} of this bean with this method.`
    : 'Evidence: no rated brews of this bean with this method yet.');
  return `WHAT THE NUMBERS SAY (worked out by the app, so trust these):\n${lines.map((l) => `  ${l}`).join('\n')}`;
};

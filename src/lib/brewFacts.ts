// What the app works out for bArIsta, so the AI judges and never does sums:
// what a bean like this usually wants, how this brew compares with the usual
// recipe, what changed between brews, and whether earlier advice worked.

import type { BaristaAdvice, Bean, Brew, Grinder, MethodKind, NextSettings, Profile } from './types';
import { METHODS, totalSeconds } from './profiles';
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

/** General knowledge about this roast, process and age, for the one bean being brewed. */
export const beanGuide = (bean: Bean, days: number | null): string | null => {
  const process = bean.process ? PROCESS_GUIDE.find(([re]) => re.test(bean.process!))?.[1] : undefined;
  const age = days === null || days < 0 ? undefined
    : days < 7 ? 'very fresh, so still gassy: bloom or pre-infuse for longer, and expect it to settle over the next week'
      : days > 60 ? 'getting old, so flavours fade: a slightly finer grind helps'
        : undefined;
  const parts = [bean.roastLevel ? ROAST_GUIDE[bean.roastLevel.toLowerCase()] : undefined, process, age].filter((x): x is string => !!x).map((x) => x[0].toUpperCase() + x.slice(1));
  return parts.length ? `BEAN GUIDE (general knowledge; my own brews count for more): ${parts.join('. ')}.` : null;
};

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
  method: MethodKind; beanId: string; brews: Brew[]; grinders: Grinder[]; usual: UsualRecipe; current?: Brew; planned?: Numbers;
}): string => {
  const { current, planned, usual } = input;
  const mine = input.brews
    .filter((b) => b.beanId === input.beanId && b.method === input.method && b.id !== current?.id && (!current || b.brewedAt < current.brewedAt))
    .concat(current ? [current] : [])
    .sort((a, b) => a.brewedAt.localeCompare(b.brewedAt));
  const lines: string[] = [];
  if (current) lines.push(`THIS BREW against the RECOMMENDED RECIPE: ${againstUsual(current, usual)}.`);
  if (planned) lines.push(`PLANNED against the RECOMMENDED RECIPE: ${againstUsual(planned, usual)}.`);

  const pairs = mine.slice(1).map((b, i) => [mine[i], b] as const).filter(([a, b]) => a.brewerId === b.brewerId && a.grinderId === b.grinderId);
  for (const [a, b] of pairs.slice(-3)) lines.push(`${day(a)} → ${day(b)}: ${compare(a, b, input.grinders.find((g) => g.id === b.grinderId))}.`);

  const advised = mine.filter((b) => b.advice && b.id !== current?.id).slice(-3);
  for (const b of advised) {
    const said = adviceRecord(b, mine[mine.indexOf(b) + 1]);
    if (said) lines.push(said);
  }

  const rated = mine.filter((b) => b.tasting?.stars !== undefined);
  if (new Set(rated.map((b) => b.tasting!.stars)).size > 1) {
    const best = rated.reduce((x, y) => (y.tasting!.stars! >= x.tasting!.stars! ? y : x));
    lines.push(`My best of this bean so far: ${best.id === current?.id ? 'THIS BREW' : day(best)}, rated ${best.tasting!.stars}.`);
  }
  lines.push(rated.length
    ? `Evidence: ${rated.length} rated brew${rated.length === 1 ? '' : 's'} of this bean with this method.`
    : 'Evidence: no rated brews of this bean with this method yet.');
  return `WHAT THE NUMBERS SAY (worked out by the app, so trust these):\n${lines.map((l) => `  ${l}`).join('\n')}`;
};

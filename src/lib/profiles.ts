// Brew profiles: what each method's stages are, their slider ranges, the
// built-in starting profiles, and the maths that turns stages into a graph.

import type { Brewer, MethodKind, Profile, Stage, StageType } from './types';
import { formatDuration, uid } from './util';

export interface ParamDef {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  /** How to show the value: plain number, or as a duration. */
  display?: 'duration' | 'hours';
}

export interface StageDef {
  type: StageType;
  label: string;
  hint: string;
  params: ParamDef[];
}

const seconds = (max: number, step = 1, min = 0, label = 'Time'): ParamDef => ({
  key: 'seconds', label, unit: 's', min, max, step, display: 'duration',
});
const bar = (label = 'Pressure'): ParamDef => ({ key: 'bar', label, unit: 'bar', min: 0, max: 12, step: 0.5 });

export const STAGES: Record<StageType, StageDef> = {
  preinfusion: { type: 'preinfusion', label: 'Pre-infusion', hint: 'Gentle soak before full pressure', params: [bar(), seconds(30)] },
  hold: { type: 'hold', label: 'Hold', hint: 'Stay at one pressure', params: [bar(), seconds(60, 1, 1)] },
  taper: { type: 'taper', label: 'Taper', hint: 'Move smoothly from the last pressure to a new one', params: [bar('To pressure'), seconds(60, 1, 1)] },
  bloom: {
    type: 'bloom', label: 'Bloom', hint: 'Wet the grounds and let them degas',
    params: [{ key: 'water', label: 'Water', unit: 'g', min: 0, max: 150, step: 5 }, seconds(120, 5)],
  },
  pour: {
    type: 'pour', label: 'Pour', hint: 'Pour up to a total weight, then wait',
    params: [{ key: 'water', label: 'Pour to', unit: 'g', min: 0, max: 1200, step: 5 }, seconds(240, 5, 5)],
  },
  drawdown: { type: 'drawdown', label: 'Drawdown', hint: 'Let it drain through', params: [seconds(300, 5)] },
  steep: { type: 'steep', label: 'Steep', hint: 'Leave it to brew', params: [seconds(1200, 15, 15)] },
  stir: { type: 'stir', label: 'Stir', hint: 'Stir or break the crust', params: [seconds(60, 5)] },
  press: { type: 'press', label: 'Press', hint: 'Plunge or press through', params: [seconds(120, 5)] },
  heat: { type: 'heat', label: 'On the heat', hint: 'Until the coffee starts to flow', params: [seconds(600, 5, 5)] },
  flow: { type: 'flow', label: 'Flowing', hint: 'Take it off the heat as it starts to sputter', params: [seconds(180, 5, 5)] },
  coldsteep: {
    type: 'coldsteep', label: 'Steep', hint: 'Long, cold steep',
    params: [{ key: 'hours', label: 'Time', unit: 'h', min: 1, max: 48, step: 1, display: 'hours' }],
  },
};

export interface MethodMeta {
  kind: MethodKind;
  label: string;
  /** Label for Brew.outG on this method. */
  outLabel: string;
  /** Stage that always opens a profile (cannot be removed), if any. */
  firstStage?: StageType;
  /** Stages offered by "+ Stage". */
  addable: StageType[];
  /** 'line' draws a value over time; 'segments' just shows the steps. */
  graph: 'line' | 'segments';
  graphLabel?: string;
  graphUnit?: string;
  defaults: { doseG: number; outG: number; waterTempC?: number };
  blurb: string;
}

export const METHODS: Record<MethodKind, MethodMeta> = {
  espresso: {
    kind: 'espresso', label: 'Espresso', outLabel: 'Yield', firstStage: 'preinfusion', addable: ['hold', 'taper'],
    graph: 'line', graphLabel: 'Pressure', graphUnit: 'bar',
    defaults: { doseG: 18, outG: 36, waterTempC: 93 }, blurb: 'Shots, lever and pressure profiling',
  },
  filter: {
    kind: 'filter', label: 'Filter', outLabel: 'Water', firstStage: 'bloom', addable: ['pour', 'drawdown'],
    graph: 'line', graphLabel: 'Water', graphUnit: 'g',
    defaults: { doseG: 15, outG: 250, waterTempC: 94 }, blurb: 'V60, Chemex, Kalita, Vietnamese phin and other drip brewers',
  },
  immersion: {
    kind: 'immersion', label: 'Immersion', outLabel: 'Water', addable: ['steep', 'stir', 'press', 'drawdown'],
    graph: 'segments', defaults: { doseG: 15, outG: 250, waterTempC: 95 }, blurb: 'French press, AeroPress, Clever, Hario Switch',
  },
  coldbrew: {
    kind: 'coldbrew', label: 'Cold brew', outLabel: 'Water', firstStage: 'coldsteep', addable: [],
    graph: 'segments', defaults: { doseG: 100, outG: 1000 }, blurb: 'Long, cold steeps',
  },
  moka: {
    kind: 'moka', label: 'Moka pot', outLabel: 'Water', firstStage: 'heat', addable: ['flow'],
    graph: 'segments', defaults: { doseG: 28, outG: 300, waterTempC: 90 }, blurb: 'Stovetop moka pots',
  },
};

export const METHOD_ORDER: MethodKind[] = ['espresso', 'moka', 'filter', 'immersion', 'coldbrew'];

export const makeStage = (type: StageType, values?: Record<string, number>): Stage => {
  const def = STAGES[type];
  const base: Record<string, number> = {};
  for (const p of def.params) base[p.key] = p.key === 'bar' ? 9 : Math.max(p.min, Math.min(p.max, defaultFor(p)));
  return { id: uid(), type, values: { ...base, ...values } };
};

const defaultFor = (p: ParamDef): number => {
  if (p.key === 'seconds') return p.max >= 600 ? 240 : p.max >= 120 ? 30 : 10;
  if (p.key === 'water') return 100;
  if (p.key === 'hours') return 16;
  return p.min;
};

/** A sensible next stage for "+ Stage", carrying on from what is already there. */
export const nextStage = (method: MethodKind, type: StageType, stages: Stage[]): Stage => {
  const last = stages[stages.length - 1];
  if (type === 'pour') {
    const sofar = waterSoFar(stages);
    return makeStage('pour', { water: Math.min(1200, sofar + 100), seconds: 30 });
  }
  if (type === 'taper') {
    const from = last?.values.bar ?? 9;
    return makeStage('taper', { bar: Math.max(0, from - 3), seconds: 10 });
  }
  if (type === 'hold') return makeStage('hold', { bar: method === 'espresso' && last?.type === 'preinfusion' ? 9 : last?.values.bar ?? 9, seconds: 15 });
  if (type === 'drawdown') return makeStage('drawdown', { seconds: 60 });
  return makeStage(type);
};

/** Duration of one stage in seconds. */
export const stageSeconds = (s: Stage): number =>
  s.type === 'coldsteep' ? (s.values.hours ?? 0) * 3600 : (s.values.seconds ?? 0);

export const totalSeconds = (stages: Stage[]): number => stages.reduce((t, s) => t + stageSeconds(s), 0);

export const waterSoFar = (stages: Stage[]): number =>
  stages.reduce((w, s) => (s.type === 'bloom' || s.type === 'pour' ? Math.max(w, s.values.water ?? 0) : w), 0);

export const formatParam = (p: ParamDef, v: number): string => {
  if (p.display === 'duration') return formatDuration(v);
  if (p.display === 'hours') return `${v}h`;
  return `${Number.isInteger(v) ? v : v.toFixed(1)} ${p.unit}`;
};

/** Short one-line description of a stage, e.g. "Taper → 5.5 bar · 13s". */
export const describeStage = (s: Stage): string => {
  const v = s.values;
  const t = formatDuration(stageSeconds(s));
  switch (s.type) {
    case 'preinfusion': return `Pre-infuse ${fmtBar(v.bar)} · ${t}`;
    case 'hold': return `${fmtBar(v.bar)} · ${t}`;
    case 'taper': return `Taper → ${fmtBar(v.bar)} · ${t}`;
    case 'bloom': return `Bloom ${v.water}g · ${t}`;
    case 'pour': return `Pour to ${v.water}g · ${t}`;
    case 'drawdown': return `Drawdown · ${t}`;
    case 'steep': return `Steep · ${t}`;
    case 'stir': return `Stir · ${t}`;
    case 'press': return `Press · ${t}`;
    case 'coldsteep': return `Steep ${v.hours}h`;
    case 'heat': return `On the heat · ${t}`;
    case 'flow': return `Flowing · ${t}`;
  }
};

const fmtBar = (b = 0) => `${Number.isInteger(b) ? b : b.toFixed(1)} bar`;

/** "3 bar 5s → 8 bar 12s → taper 5.5 bar 13s" style summary. */
export const describeStages = (stages: Stage[]): string => stages.map(describeStage).join(' → ');

/** Problems worth flagging in the builder; never blocks saving. */
export const stageWarnings = (stages: Stage[]): Record<string, string> => {
  const out: Record<string, string> = {};
  let water = 0;
  for (const s of stages) {
    if (s.type === 'bloom' || s.type === 'pour') {
      const w = s.values.water ?? 0;
      if (s.type === 'pour' && w <= water) out[s.id] = `Pour to more than ${water}g — that is already in the brewer`;
      water = Math.max(water, w);
    }
  }
  return out;
};

export interface GraphPoint { t: number; y: number }

/**
 * Points for the profile graph (line methods only).
 *
 * Espresso: pressure in bar. Holds are flat, tapers are straight lines from the
 * previous pressure, and steps between stages are vertical.
 * Filter: cumulative water in grams. Each pour ramps up over its first part
 * (up to 15s), then the line stays flat while it drains.
 */
export const profilePoints = (method: MethodKind, stages: Stage[]): GraphPoint[] => {
  const pts: GraphPoint[] = [{ t: 0, y: 0 }];
  let t = 0;
  if (method === 'espresso') {
    let p = 0;
    for (const s of stages) {
      const d = stageSeconds(s);
      const target = s.values.bar ?? 0;
      if (s.type === 'taper') {
        pts.push({ t: t + d, y: target });
      } else {
        if (target !== p) pts.push({ t, y: target });
        pts.push({ t: t + d, y: target });
      }
      p = target;
      t += d;
    }
    return pts;
  }
  if (method === 'filter') {
    let w = 0;
    for (const s of stages) {
      const d = stageSeconds(s);
      if (s.type === 'bloom' || s.type === 'pour') {
        const target = Math.max(w, s.values.water ?? 0);
        const ramp = Math.min(d, s.type === 'bloom' ? 10 : 15);
        pts.push({ t: t + ramp, y: target });
        w = target;
      }
      pts.push({ t: t + d, y: w });
      t += d;
    }
    return pts;
  }
  return pts;
};

// ---------------------------------------------------------------------------
// Built-in profiles. Fixed ids so re-seeding updates rather than duplicates.

const S = (type: StageType, values: Record<string, number>, id: string): Stage => ({ id, type, values });

type Extra = Pick<Profile, 'fits' | 'recipe'>;
const builtIn = (id: string, name: string, method: MethodKind, stages: Stage[], extra: Extra = {}): Profile => ({
  id, name, method, stages, builtIn: true, ...extra, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
});

const LEVER = ['lever'];

export const BUILT_IN_PROFILES: Profile[] = [
  // ---- Espresso
  builtIn('builtin-espresso-classic', 'Classic 9 bar', 'espresso', [
    S('preinfusion', { bar: 3, seconds: 6 }, 'b-e1-1'),
    S('hold', { bar: 9, seconds: 24 }, 'b-e1-2'),
  ]),
  builtIn('builtin-espresso-lever', 'Ramp & taper (lever style)', 'espresso', [
    S('preinfusion', { bar: 3, seconds: 5 }, 'b-e2-1'),
    S('hold', { bar: 8, seconds: 12 }, 'b-e2-2'),
    S('taper', { bar: 5.5, seconds: 13 }, 'b-e2-3'),
  ], { fits: LEVER }),
  builtIn('builtin-espresso-turbo', 'Turbo 6 bar', 'espresso', [
    S('preinfusion', { bar: 2, seconds: 3 }, 'b-e3-1'),
    S('hold', { bar: 6, seconds: 12 }, 'b-e3-2'),
  ]),
  builtIn('builtin-espresso-bloom', 'Blooming shot', 'espresso', [
    S('preinfusion', { bar: 2.5, seconds: 8 }, 'b-e4-1'),
    S('hold', { bar: 0.5, seconds: 15 }, 'b-e4-2'),
    S('taper', { bar: 9, seconds: 4 }, 'b-e4-3'),
    S('hold', { bar: 9, seconds: 6 }, 'b-e4-4'),
    S('taper', { bar: 6, seconds: 10 }, 'b-e4-5'),
  ], { fits: LEVER }),
  builtIn('builtin-espresso-long-pi', 'Long pre-infusion', 'espresso', [
    S('preinfusion', { bar: 2, seconds: 15 }, 'b-e5-1'),
    S('hold', { bar: 9, seconds: 20 }, 'b-e5-2'),
  ]),
  builtIn('builtin-espresso-light-lever', 'Light roast, low and slow', 'espresso', [
    S('preinfusion', { bar: 2, seconds: 10 }, 'b-e6-1'),
    S('hold', { bar: 6, seconds: 15 }, 'b-e6-2'),
    S('taper', { bar: 4, seconds: 10 }, 'b-e6-3'),
  ], { fits: LEVER }),
  builtIn('builtin-espresso-allonge', 'Allongé (long and light)', 'espresso', [
    S('preinfusion', { bar: 2, seconds: 5 }, 'b-e7-1'),
    S('hold', { bar: 6, seconds: 25 }, 'b-e7-2'),
  ], { recipe: { doseG: 18, outG: 72, waterTempC: 94 } }),
  // ---- Moka pot
  builtIn('builtin-moka-hot', 'Moka, hot start', 'moka', [
    S('heat', { seconds: 90 }, 'b-m1-1'),
    S('flow', { seconds: 60 }, 'b-m1-2'),
  ], { fits: ['moka'] }),
  builtIn('builtin-moka-cold', 'Moka, cold start', 'moka', [
    S('heat', { seconds: 300 }, 'b-m2-1'),
    S('flow', { seconds: 75 }, 'b-m2-2'),
  ], { fits: ['moka'] }),
  // ---- Filter
  builtIn('builtin-filter-v60', 'V60 single cup', 'filter', [
    S('bloom', { water: 50, seconds: 45 }, 'b-f1-1'),
    S('pour', { water: 150, seconds: 30 }, 'b-f1-2'),
    S('pour', { water: 250, seconds: 30 }, 'b-f1-3'),
    S('drawdown', { seconds: 60 }, 'b-f1-4'),
  ], { fits: ['v60'], recipe: { doseG: 15, outG: 250, waterTempC: 94 } }),
  builtIn('builtin-filter-hoffmann-1cup', 'V60 one cup (Hoffmann)', 'filter', [
    S('bloom', { water: 50, seconds: 45 }, 'b-f3-1'),
    S('pour', { water: 100, seconds: 25 }, 'b-f3-2'),
    S('pour', { water: 150, seconds: 10 }, 'b-f3-3'),
    S('pour', { water: 200, seconds: 10 }, 'b-f3-4'),
    S('pour', { water: 250, seconds: 10 }, 'b-f3-5'),
    S('drawdown', { seconds: 80 }, 'b-f3-6'),
  ], { fits: ['v60'], recipe: { doseG: 15, outG: 250, waterTempC: 96 } }),
  builtIn('builtin-filter-hoffmann-ultimate', 'V60 ultimate (Hoffmann)', 'filter', [
    S('bloom', { water: 60, seconds: 45 }, 'b-f4-1'),
    S('pour', { water: 300, seconds: 30 }, 'b-f4-2'),
    S('pour', { water: 500, seconds: 30 }, 'b-f4-3'),
    S('drawdown', { seconds: 105 }, 'b-f4-4'),
  ], { fits: ['v60'], recipe: { doseG: 30, outG: 500, waterTempC: 96 } }),
  builtIn('builtin-filter-kasuya', '4:6 method (Kasuya)', 'filter', [
    S('bloom', { water: 60, seconds: 45 }, 'b-f5-1'),
    S('pour', { water: 120, seconds: 45 }, 'b-f5-2'),
    S('pour', { water: 180, seconds: 45 }, 'b-f5-3'),
    S('pour', { water: 240, seconds: 45 }, 'b-f5-4'),
    S('pour', { water: 300, seconds: 30 }, 'b-f5-5'),
  ], { fits: ['v60'], recipe: { doseG: 20, outG: 300, waterTempC: 92 } }),
  builtIn('builtin-filter-kalita', 'Kalita Wave', 'filter', [
    S('bloom', { water: 40, seconds: 30 }, 'b-f6-1'),
    S('pour', { water: 150, seconds: 30 }, 'b-f6-2'),
    S('pour', { water: 250, seconds: 30 }, 'b-f6-3'),
    S('pour', { water: 340, seconds: 30 }, 'b-f6-4'),
    S('drawdown', { seconds: 70 }, 'b-f6-5'),
  ], { fits: ['kalita'], recipe: { doseG: 20, outG: 340, waterTempC: 94 } }),
  builtIn('builtin-filter-chemex', 'Chemex', 'filter', [
    S('bloom', { water: 60, seconds: 45 }, 'b-f2-1'),
    S('pour', { water: 300, seconds: 45 }, 'b-f2-2'),
    S('pour', { water: 500, seconds: 45 }, 'b-f2-3'),
    S('drawdown', { seconds: 120 }, 'b-f2-4'),
  ], { fits: ['chemex'], recipe: { doseG: 30, outG: 500, waterTempC: 95 } }),
  builtIn('builtin-filter-iced', 'Iced pour-over (flash brew)', 'filter', [
    S('bloom', { water: 40, seconds: 45 }, 'b-f7-1'),
    S('pour', { water: 120, seconds: 30 }, 'b-f7-2'),
    S('pour', { water: 200, seconds: 30 }, 'b-f7-3'),
    S('drawdown', { seconds: 60 }, 'b-f7-4'),
  ], { fits: ['v60', 'kalita', 'chemex'], recipe: { doseG: 20, outG: 200, waterTempC: 96 } }),
  builtIn('builtin-filter-phin', 'Vietnamese phin', 'filter', [
    S('bloom', { water: 20, seconds: 40 }, 'b-f8-1'),
    S('pour', { water: 100, seconds: 10 }, 'b-f8-2'),
    S('drawdown', { seconds: 240 }, 'b-f8-3'),
  ], { fits: ['phin'], recipe: { doseG: 20, outG: 100, waterTempC: 96 } }),
  // ---- Immersion
  builtIn('builtin-immersion-frenchpress', 'French press', 'immersion', [
    S('steep', { seconds: 240 }, 'b-i1-1'),
    S('stir', { seconds: 15 }, 'b-i1-2'),
    S('steep', { seconds: 300 }, 'b-i1-3'),
    S('press', { seconds: 20 }, 'b-i1-4'),
  ], { fits: ['frenchpress'] }),
  builtIn('builtin-immersion-aeropress', 'AeroPress', 'immersion', [
    S('stir', { seconds: 10 }, 'b-i2-1'),
    S('steep', { seconds: 105 }, 'b-i2-2'),
    S('press', { seconds: 30 }, 'b-i2-3'),
  ], { fits: ['aeropress'] }),
  builtIn('builtin-immersion-aeropress-hoffmann', 'AeroPress (Hoffmann)', 'immersion', [
    S('steep', { seconds: 120 }, 'b-i3-1'),
    S('stir', { seconds: 10 }, 'b-i3-2'),
    S('steep', { seconds: 30 }, 'b-i3-3'),
    S('press', { seconds: 30 }, 'b-i3-4'),
  ], { fits: ['aeropress'], recipe: { doseG: 11, outG: 200, waterTempC: 99 } }),
  builtIn('builtin-immersion-aeropress-inverted', 'AeroPress inverted', 'immersion', [
    S('stir', { seconds: 10 }, 'b-i4-1'),
    S('steep', { seconds: 80 }, 'b-i4-2'),
    S('stir', { seconds: 10 }, 'b-i4-3'),
    S('press', { seconds: 30 }, 'b-i4-4'),
  ], { fits: ['aeropress'], recipe: { doseG: 17, outG: 220, waterTempC: 90 } }),
  builtIn('builtin-immersion-clever', 'Clever or Switch', 'immersion', [
    S('steep', { seconds: 120 }, 'b-i5-1'),
    S('stir', { seconds: 10 }, 'b-i5-2'),
    S('drawdown', { seconds: 60 }, 'b-i5-3'),
  ], { fits: ['clever'], recipe: { doseG: 20, outG: 320, waterTempC: 96 } }),
  // ---- Cold brew
  builtIn('builtin-coldbrew-fridge', 'Fridge cold brew', 'coldbrew', [
    S('coldsteep', { hours: 16 }, 'b-c1-1'),
  ]),
  builtIn('builtin-coldbrew-counter', 'Counter-top cold brew', 'coldbrew', [
    S('coldsteep', { hours: 12 }, 'b-c2-1'),
  ]),
];

// ---- Which brewer is it? ------------------------------------------------------

const KINDS: [string, RegExp][] = [
  ['v60', /\bv60\b|hario v|origami|orea|april/i],
  ['chemex', /chemex/i],
  ['kalita', /kalita|\bwave\b/i],
  ['phin', /\bphin\b|\bfin\b|vietnam/i],
  ['aeropress', /aero ?press/i],
  ['frenchpress', /french ?press|cafeti[eè]re|press pot|bodum|espro/i],
  ['clever', /clever|\bswitch\b/i],
  ['moka', /moka|bialetti|stove ?top/i],
  ['lever', /\b(flair|robot|cafelat|lever|rok|picopresso|9barista|pavoni|olympia|ponte vecchio)\b/i],
];

/** What to offer when the name doesn't say what kind of brewer it is. */
export const BREWER_TYPES: { kind: string; label: string; method: MethodKind }[] = [
  { kind: 'v60', label: 'V60', method: 'filter' },
  { kind: 'kalita', label: 'Kalita', method: 'filter' },
  { kind: 'chemex', label: 'Chemex', method: 'filter' },
  { kind: 'phin', label: 'Phin', method: 'filter' },
  { kind: 'frenchpress', label: 'French press', method: 'immersion' },
  { kind: 'aeropress', label: 'AeroPress', method: 'immersion' },
  { kind: 'clever', label: 'Clever', method: 'immersion' },
];

/** Tags for a brewer from its name (and the lever tick), e.g. ["v60"], to match built-in profiles. */
export const brewerKinds = (b?: Pick<Brewer, 'name' | 'manualLever' | 'worksLike'>): string[] => {
  if (!b) return [];
  const out = KINDS.filter(([, re]) => re.test(b.name)).map(([k]) => k);
  if (b.manualLever && !out.includes('lever')) out.push('lever');
  if (b.worksLike && !out.length) out.push(b.worksLike);
  return out;
};

const rank = (p: Profile) => {
  const i = BUILT_IN_PROFILES.findIndex((b) => b.id === p.id);
  return i < 0 ? 999 : i;
};

/** Profiles written for this brewer first, then your own, then the other standard ones. */
export const profilesFor = (profiles: Profile[], brewer?: Pick<Brewer, 'name' | 'manualLever' | 'worksLike'>) => {
  const kinds = brewerKinds(brewer);
  const fits = (p: Profile) => !!p.fits?.some((k) => kinds.includes(k));
  const byName = (a: Profile, b: Profile) => a.name.localeCompare(b.name);
  return {
    // In the bank's order, so each brewer's usual recipe comes first.
    suggested: profiles.filter(fits).sort((a, b) => rank(a) - rank(b) || byName(a, b)),
    rest: profiles.filter((p) => !fits(p)).sort((a, b) => Number(a.builtIn) - Number(b.builtIn) || byName(a, b)),
  };
};

// ---- Machines without full pressure control ---------------------------------

/** Unset means full profiling; a lever always is. */
export const pressureControl = (b?: Pick<Brewer, 'method' | 'pressure' | 'manualLever'>) =>
  !b || b.method !== 'espresso' || b.manualLever ? 'profile' : (b.pressure ?? 'profile');

/** The stages a fixed-pressure machine actually brews: an optional pre-infusion, then its pump pressure. */
export const machineStages = (pumpBar: number, preinfusionS: number, shotS: number): Stage[] => [
  ...(preinfusionS > 0 ? [S('preinfusion', { bar: 2, seconds: preinfusionS }, 'machine-pi')] : []),
  S('hold', { bar: pumpBar, seconds: Math.max(1, shotS - preinfusionS) }, 'machine-hold'),
];

/** Fresh copies of a profile's stages, with new ids, for editing or a brew. */
export const cloneStages = (stages: Stage[]): Stage[] =>
  stages.map((s) => ({ id: uid(), type: s.type, values: { ...s.values } }));

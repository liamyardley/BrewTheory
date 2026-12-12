import { describe, expect, it } from 'vitest';
import type { Bean, Brew, Brewer, Grinder, Profile } from './types';
import { adviceReminder, buildContext, savedRecipeFor, canAdvise, cleanSettings, describePlanned, dialIn, dialInTask, METHOD_GUIDE, PERSONA, profilesToSend, recipeTask, refineRecipe, refineTask, startingRecipe, type AdviceInput } from './advice';
import { BUILT_IN_PROFILES } from './profiles';
import { ageGuide, beanGuide, effectiveAdvice, targetTime, followedAdvice, numbersSay, usualRecipe } from './brewFacts';
import { adviceToApply, brewAgainUrl } from '../components/BrewAdvice';
import { answerAdvice, BrewDB, db, dismissAdvice, dismissBeanRecipe, saveBeanRecipe, saveAdvice, saveBean, saveBrew, useDatabase } from './db';

const NOW = new Date('2026-12-08T08:00:00');
const bean: Bean = {
  id: 'pao', name: 'Pa-O', roaster: "Toby's Estate", originCountry: 'Myanmar', region: 'Shan State', process: 'Natural', roastLevel: 'Light',
  roastDate: '2026-11-24', initialWeightG: 250, remainingWeightG: 150, roasterNotes: ['Plum', 'Cacao'], discoveredNotes: [],
  isActive: true, createdAt: '', updatedAt: '',
};
const flair: Brewer = { id: 'flair', name: 'Flair PRO 2', method: 'espresso', manualLever: true, isActive: true, createdAt: '', updatedAt: '' };
const opus: Grinder = { id: 'opus', name: 'Fellow Opus 2', scale: { min: 0, max: 10, step: 0.1, unit: '' }, isActive: true, createdAt: '', updatedAt: '' };
const lever: Profile = { id: 'p1', name: 'Lever', method: 'espresso', builtIn: false, stages: [], createdAt: '', updatedAt: '' } as Profile;
const brew = (id: string, extra: Partial<Brew> = {}): Brew => ({
  id, method: 'espresso', beanId: 'pao', brewerId: 'flair', grinderId: 'opus', grindSetting: 3.4, doseG: 18, outG: 36, waterTempC: 93,
  totalTimeS: 28, stages: [], brewedAt: '2026-12-07T08:00:00.000Z', createdAt: '', updatedAt: '', ...extra,
} as Brew);
const input = (brews: Brew[]): AdviceInput => ({ method: 'espresso', bean, brewer: flair, grinder: opus, brews, profiles: [lever], now: NOW });

/** A fake OpenRouter that records the request and answers with `content`. */
const fake = (content: object) => {
  const sent: Record<string, unknown>[] = [];
  const f = (async (_: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }], usage: { cost: 0.0012 } }), { status: 200 });
  }) as unknown as typeof fetch;
  return { f, sent };
};

describe('what bArIsta is told', () => {
  it('describes the kit, the grinder’s scale, the bean and its brews', () => {
    const ctx = buildContext(input([brew('a', { tasting: { stars: 2.5, bottleneck: 'too_sour', acidity: 4.5, notes: ['Plum'] } })]));
    expect(ctx).toContain('Flair PRO 2 (manual lever, no boiler: needs preheating)');
    expect(ctx).toContain('GRINDER: Fellow Opus 2, scale 0–10 in steps of 0.1; lower is finer');
    expect(ctx).toContain("BEAN: Toby's Estate Pa-O; Myanmar, Shan State; Natural; light roast; roasted 14 days ago; roaster notes: Plum, Cacao");
    expect(ctx).toContain('18g → 36g (1:2); grind 3.4 on Fellow Opus 2; 93°C; 28s; rated 2.5/5; “Too sour / sharp”; taste (1–5) acidity 4.5; notes Plum');
    expect(ctx).toContain('PROFILES I HAVE (use the exact name): “Lever”');
  });

  it('keeps the persona’s rules: your kit only, your grinder’s numbers', () => {
    expect(PERSONA).toMatch(/Never suggest buying/);
    expect(PERSONA).toMatch(/user's own grinder scale/);
  });
});

describe('starting recipe', () => {
  it('asks with thinking off and strict JSON, and keeps only sensible numbers', async () => {
    const { f, sent } = fake({ doseG: 18, outG: 40, grind: 3.27, tempC: 94, timeS: 30, profile: 'Lever', technique: 'Preheat well.', why: 'Light natural: go longer.' });
    const r = await startingRecipe('sk-or-test', input([]), [opus], f);
    expect(sent[0].reasoning).toEqual({ enabled: false });
    expect((sent[0].response_format as { type: string }).type).toBe('json_schema');
    expect(r).toMatchObject({ doseG: 18, outG: 40, grindSetting: 3.3, waterTempC: 94, timeS: 30, profile: 'Lever', technique: 'Preheat well.', cost: 0.0012 });
  });

  it('asks for and keeps a reason for each setting', async () => {
    const { f, sent } = fake({
      doseG: 18, outG: 40, grind: 3.2, tempC: 93, timeS: 30, profile: 'Lever', technique: 'x', why: 'y',
      reasons: { dose: null, out: 'longer for this light roast', grind: '0.2 finer than last time (3.4): it ran fast at 17 s', temp: 'down to 93 °C: last time tasted bitter', time: null, profile: 'more pressure suits a light roast' },
    });
    const r = await startingRecipe('sk-or-test', input([]), [opus], f);
    const schema = (sent[0].response_format as { json_schema: { schema: { required: string[] } } }).json_schema.schema;
    expect(schema.required).toContain('reasons');
    expect(r.reasons).toEqual({
      out: 'longer for this light roast', grind: '0.2 finer than last time (3.4): it ran fast at 17 s',
      temp: 'down to 93 °C: last time tasted bitter', profile: 'more pressure suits a light roast',
    });
  });

  it('ignores a profile you don’t have and numbers that make no sense', async () => {
    const { f } = fake({ doseG: 180, outG: 40, grind: 42, tempC: 140, timeS: null, profile: 'Slayer 9-bar', technique: 'x', why: 'y' });
    const r = await startingRecipe('sk-or-test', input([]), [opus], f);
    expect(r.doseG).toBeUndefined();
    expect(r.waterTempC).toBeUndefined();
    expect(r.grindSetting).toBe(10); // snapped onto the scale
    expect(r.profile).toBeUndefined();
  });
});

describe('dial-in help', () => {
  it('sends this brew separately from the earlier ones', async () => {
    const earlier = brew('old', { brewedAt: '2026-12-05T08:00:00.000Z', tasting: { stars: 3, notes: [] } });
    const now = brew('now', { tasting: { stars: 2.5, bottleneck: 'too_sour', notes: [] } });
    const { f, sent } = fake({ change: 'Grind finer: 3.2.', why: 'Sour and fast.', expect: 'Sweeter.', question: 'Did you WDT?', ifYes: null, next: { doseG: 18, outG: 36, grind: 3.2, tempC: null } });
    const a = await dialIn('sk-or-test', now, input([earlier, now]), [opus], f);
    const user = (sent[0].messages as { content: string }[])[1].content;
    expect(user).toContain('THIS BREW: 2026-12-07');
    expect(user.split('THIS BREW')[0]).not.toContain('2026-12-07');
    expect(a).toMatchObject({ change: 'Grind finer: 3.2.', alsoCheck: 'Did you WDT?', next: { doseG: 18, outG: 36, grindSetting: 3.2 } });
    expect(a.next.waterTempC).toBeUndefined();
  });

  it('only offers advice once a brew is rated or tagged', () => {
    expect(canAdvise(brew('x'))).toBe(false);
    expect(canAdvise(brew('x', { tasting: { bottleneck: 'too_bitter', notes: [] } }))).toBe(true);
  });

  it('builds "Brew again with this" from the suggested settings', () => {
    expect(brewAgainUrl(brew('x'), { grindSetting: 3.2, waterTempC: 94 })).toBe('/brew/form?from=x&grind=3.2&temp=94');
  });

  it('keeps saved advice when the brew is edited', async () => {
    useDatabase(new BrewDB(`test-${Math.random()}`));
    await db.open();
    const beanId = await saveBean({ name: 'A', roaster: 'R', initialWeightG: 250, roasterNotes: [], discoveredNotes: [], isActive: true });
    const id = await saveBrew({ method: 'espresso', beanId, brewerId: 'b', doseG: 18, outG: 36, stages: [], brewedAt: NOW.toISOString() });
    await saveAdvice(id, { change: 'Finer', why: '', expect: '', next: {}, at: NOW.toISOString() });
    const b = (await db.brews.get(id))!;
    await saveBrew({ ...b, outG: 38 });
    expect((await db.brews.get(id))?.advice?.change).toBe('Finer');
  });
});

describe('refining what you entered', () => {
  it('describes the planned settings in your grinder’s numbers', () => {
    expect(describePlanned({ doseG: 18, outG: 40, grindSetting: 3.4, waterTempC: 93, totalTimeS: 28 }, opus))
      .toBe('18g → 40g (1:2.2); grind 3.4 on Fellow Opus 2; 93°C; target 28s');
    expect(describePlanned({ doseG: 15, outG: 250 })).toBe('15g → 250g (1:16.7); grind not set');
  });

  it('sends the planned settings with the context, as its own job', async () => {
    const { f, sent } = fake({
      doseG: 18, outG: 40, grind: 3.2, tempC: 93, timeS: 30, profile: null, technique: 'WDT well.', why: 'Grind a step finer: last time ran fast.',
      reasons: { dose: 'keep 18 g', out: null, grind: '0.2 finer than planned: last time at 3.4 ran fast and sour', temp: null, time: null, profile: null },
    });
    const r = await refineRecipe('sk-or-test', input([brew('old', { totalTimeS: 17, tasting: { stars: 2.5, bottleneck: 'too_sour', notes: [] } })]),
      { doseG: 18, outG: 40, grindSetting: 3.4, waterTempC: 93 }, [opus], f);
    const user = (sent[0].messages as { content: string }[])[1].content;
    expect(user).toContain('PLANNED: 18g → 40g (1:2.2); grind 3.4 on Fellow Opus 2; 93°C');
    expect(user).toContain('Change at most two things');
    expect(sent[0].reasoning).toEqual({ enabled: false });
    expect(r).toMatchObject({ grindSetting: 3.2, why: 'Grind a step finer: last time ran fast.', reasons: { dose: 'keep 18 g', grind: '0.2 finer than planned: last time at 3.4 ran fast and sour' } });
  });
});

describe('carrying dial-in advice into the next brew', () => {
  it('applies only settings that differ, and grind only on the same grinder', () => {
    const next = { doseG: 18, outG: 40, grindSetting: 3.2, waterTempC: 93 };
    expect(adviceToApply(next, { doseG: 18, outG: 36, grindSetting: 3.4, waterTempC: 93 }, true)).toEqual({ outG: 40, grindSetting: 3.2 });
    expect(adviceToApply(next, { doseG: 18, outG: 36, grindSetting: 3.4, waterTempC: 93 }, false)).toEqual({ outG: 40 });
    expect(adviceToApply(next, next, true)).toEqual({});
  });
});

describe('cleanSettings', () => {
  it('leaves cold brew without a temperature', () => {
    expect(cleanSettings({ doseG: 100, outG: 1000, tempC: 20 }, 'coldbrew')).toEqual({ doseG: 100, outG: 1000 });
  });
});

describe('advice kept as a reminder', () => {
  const advice = { change: 'Grind finer', why: 'Sour', expect: 'Sweeter', next: { grindSetting: 3.2, outG: 40 }, at: '' };
  const advised = brew('a', { brewedAt: '2026-12-05T08:00:00.000Z', advice });

  it('stays after later brews that ignored it, counting them', () => {
    const later = brew('b', { brewedAt: '2026-12-06T08:00:00.000Z' });
    expect(adviceReminder([later, advised])).toEqual({ brew: advised, since: 1 });
  });
  it('goes once a later brew follows it, unless you are repeating the advised brew', () => {
    const followed = brew('b', { brewedAt: '2026-12-06T08:00:00.000Z', grindSetting: 3.2, outG: 40 });
    expect(followedAdvice(advised, followed)).toBe(true);
    expect(adviceReminder([advised, followed])).toBeNull();
    expect(adviceReminder([advised, followed], 'a')?.brew.id).toBe('a');
  });
  it('ignores the grind on another grinder, and needs something to compare', () => {
    const other = brew('b', { grinderId: 'other', grindSetting: 9, outG: 40 });
    expect(followedAdvice(advised, other)).toBe(true);
    const grindOnly = brew('c', { advice: { ...advice, next: { grindSetting: 3.2 } } });
    expect(followedAdvice(grindOnly, brew('d', { grinderId: 'other' }))).toBe(false);
  });
  it('newer advice replaces older, and a dismissed one shows nothing', () => {
    const newer = brew('n', { brewedAt: '2026-12-07T08:00:00.000Z', advice: { ...advice, change: 'Longer' } });
    expect(adviceReminder([advised, newer])?.brew.id).toBe('n');
    expect(adviceReminder([advised, { ...newer, advice: { ...newer.advice!, dismissed: true } }])).toBeNull();
  });
  it('dismissing keeps the advice on the brew', async () => {
    useDatabase(new BrewDB(`test-${Math.random()}`));
    await db.brews.add(advised);
    await dismissAdvice('a');
    const saved = await db.brews.get('a');
    expect(saved?.advice?.change).toBe('Grind finer');
    expect(saved?.advice?.dismissed).toBe(true);
  });
});

describe('starting recipes and refines saved on the bean', () => {
  const saved = { kind: 'start' as const, recipe: { doseG: 18, outG: 40, grindSetting: 3.0 }, grinderId: 'opus', at: '2026-12-05T08:00:00.000Z' };
  const withRecipe = { ...bean, recipes: { espresso: saved } };

  it('shows the saved one for that method only', () => {
    expect(savedRecipeFor(withRecipe, 'espresso', [])).toBe(saved);
    expect(savedRecipeFor(withRecipe, 'filter', [])).toBeNull();
  });
  it('goes once a later brew used it, but not for an earlier or different brew', () => {
    expect(savedRecipeFor(withRecipe, 'espresso', [brew('x', { brewedAt: '2026-12-06T08:00:00.000Z', outG: 40, grindSetting: 3.0 })])).toBeNull();
    expect(savedRecipeFor(withRecipe, 'espresso', [brew('y', { brewedAt: '2026-12-04T08:00:00.000Z', outG: 40, grindSetting: 3.0 })])).toBe(saved);
    expect(savedRecipeFor(withRecipe, 'espresso', [brew('z', { brewedAt: '2026-12-06T08:00:00.000Z' })])).toBe(saved);
  });
  it('is kept on the bean through edits, replaced by a new answer, and dismissable', async () => {
    useDatabase(new BrewDB(`test-${Math.random()}`));
    await db.open();
    const id = await saveBean({ name: 'A', roaster: 'R', initialWeightG: 250, roasterNotes: [], discoveredNotes: [], isActive: true });
    await saveBeanRecipe(id, 'espresso', saved);
    await saveBean({ id, name: 'A renamed', roaster: 'R', initialWeightG: 250, roasterNotes: [], discoveredNotes: [], isActive: true });
    expect((await db.beans.get(id))?.recipes?.espresso?.recipe.outG).toBe(40);
    await saveBeanRecipe(id, 'espresso', { ...saved, kind: 'refine', recipe: { outG: 42 } });
    await dismissBeanRecipe(id, 'espresso');
    const b = await db.beans.get(id);
    expect(b?.recipes?.espresso).toMatchObject({ kind: 'refine', dismissed: true });
    expect(savedRecipeFor(b, 'espresso', [])).toBeNull();
  });
});

describe('filter brews get filter advice', () => {
  const chemex: Brewer = { id: 'chemex', name: 'Chemex 6 cup', method: 'filter', isActive: true, createdAt: '', updatedAt: '' };
  const v60: Brewer = { ...chemex, id: 'v60', name: 'Hario V60 02' };
  const mine: Profile = { ...lever, id: 'own', name: 'My Chemex', method: 'filter' };
  const filter = (brews: Brew[], brewer = chemex): AdviceInput => ({
    method: 'filter', bean, brewer, brewers: [flair, chemex, v60], grinder: opus, brews, profiles: [...BUILT_IN_PROFILES, mine], now: NOW,
  });
  const pour = (id: string, extra: Partial<Brew> = {}) => brew(id, { method: 'filter', brewerId: 'chemex', doseG: 30, outG: 500, grindSetting: 7, totalTimeS: 330, ...extra });

  it('sends only the presets that suit the brewer, plus your own', () => {
    expect(profilesToSend(filter([])).map((p) => p.name)).toEqual(['My Chemex', 'Chemex']);
    const ctx = buildContext(filter([]));
    expect(ctx).toContain('RECOMMENDED RECIPE: “Chemex”, 30g → 500g (1:16.7), 95°C');
    expect(ctx).not.toMatch(/Kasuya|Hoffmann|phin \(|Kalita/);
  });
  it('sends no profiles to a machine that can’t run them, and falls back on the method’s usual recipe', () => {
    const meraki: Brewer = { ...flair, manualLever: false, pressure: 'preinfusion', pumpBar: 9 };
    const c = { ...input([]), brewer: meraki, profiles: BUILT_IN_PROFILES };
    expect(profilesToSend(c)).toEqual([]);
    expect(buildContext(c)).toContain('RECOMMENDED RECIPE: 18g → 36g (1:2), 93°C');
    // A dripper we don't recognise gets the method's numbers, not another brewer's pours.
    expect(buildContext(filter([], { ...chemex, name: 'Melitta cone' }))).toContain('RECOMMENDED RECIPE: 15g → 250g (1:16.7), 94°C');
  });
  it('uses the everyday espresso preset, not the first by name', () => {
    expect(buildContext({ ...input([]), brewer: { ...flair, name: 'Bianca', manualLever: false }, profiles: BUILT_IN_PROFILES })).toContain('RECOMMENDED RECIPE: “Classic 9 bar”');
  });
  it('says which brewer each past brew used, and puts this one first', () => {
    const other = { beanId: 'x', tasting: { stars: 5, notes: [] } };
    const ctx = buildContext(filter([
      pour('a', { tasting: { stars: 3, bottleneck: 'too_bitter', notes: [] } }),
      pour('b', { ...other, brewerId: 'v60' }), pour('c', { ...other, tasting: { stars: 4, notes: [] } }),
      brew('shot', { tasting: { stars: 4, notes: ['Plum'] } }),
    ]));
    expect(ctx).toContain('2026-12-07 on Chemex 6 cup: 30g → 500g');
    const best = ctx.split('ON OTHER BEANS:')[1];
    expect(best.indexOf('on Chemex 6 cup')).toBeLessThan(best.indexOf('on Hario V60 02'));
    expect(ctx).toMatch(/THIS BEAN BREWED OTHER WAYS.*\n {2}Espresso, 2026-12-07 on Flair PRO 2/);
  });
  it('keeps espresso talk out of the filter, immersion, cold brew and moka instructions', () => {
    for (const m of ['filter', 'immersion', 'coldbrew', 'moka'] as const) {
      for (const t of [recipeTask(m), refineTask(m), dialInTask(m)]) expect(t).not.toMatch(/shot|puck|pressure|yield/i);
    }
    expect(METHOD_GUIDE.filter).not.toMatch(/shot|puck|pressure|yield|tamp/i);
  });
  it('asks for the steps first, then the numbers', async () => {
    const { f, sent } = fake({ checks: {}, doseG: 30, outG: 500, grind: 7.2, tempC: 95, timeS: 300, profile: 'Chemex', technique: 'x', why: 'y', reasons: {} });
    const r = await startingRecipe('sk-or-test', filter([]), [opus], f);
    const schema = (sent[0].response_format as { json_schema: { schema: { properties: object } } }).json_schema.schema;
    expect(Object.keys(schema.properties)[0]).toBe('checks');
    expect(r).toMatchObject({ doseG: 30, grindSetting: 7.2, profile: 'Chemex' });
  });
});

describe('the sums, memory and the question', () => {
  const advice = {
    change: 'Grind coarser: 6.8', why: 'It drained slowly.', expect: 'Sweeter.', next: { doseG: 30, outG: 500, grindSetting: 6.8, waterTempC: 95 }, at: '',
    question: 'Did the paper seal the spout?', ifYes: 'Fold the thick side over the spout.',
  };
  const pour = (id: string, on: string, extra: Partial<Brew> = {}) => brew(id, {
    method: 'filter', brewerId: 'chemex', doseG: 30, outG: 500, grindSetting: 6.5, waterTempC: 95, totalTimeS: 330, brewedAt: `${on}T08:00:00.000Z`, ...extra,
  });
  const usual = usualRecipe('filter', BUILT_IN_PROFILES.find((p) => p.name === 'Chemex'));
  const say = (brews: Brew[], current?: Brew) => numbersSay({ method: 'filter', bean, brews, grinders: [opus], usual, current });

  it('compares this brew with the usual recipe and the last one', () => {
    const a = pour('a', '2026-12-05', { tasting: { stars: 3, bottleneck: 'too_bitter', notes: [] } });
    const b = pour('b', '2026-12-06', { grindSetting: 6.8, totalTimeS: 300, waterTempC: 93, tasting: { stars: 3, bottleneck: 'too_bitter', notes: [] } });
    const s = say([a], b);
    expect(s).toContain('THIS BREW against the RECOMMENDED RECIPE: same ratio (1:16.7), 2 °C cooler, 45 s slower.');
    expect(s).toContain('2026-12-05 → 2026-12-06: grind 6.5 → 6.8 (coarser), 95 → 93 °C; 30 s faster; rating 3 → 3 (no change), still “Too bitter / dry”.');
    expect(s).toContain('Evidence: 2 rated brews');
  });
  it('remembers what it advised, whether it was followed and what came of it', () => {
    const a = pour('a', '2026-12-05', { tasting: { stars: 3, notes: [] }, advice });
    const b = pour('b', '2026-12-06', { grindSetting: 6.8, tasting: { stars: 4, notes: [] } });
    expect(say([a], b)).toContain('After 2026-12-05 you advised “Grind coarser: 6.8”. I followed it on 2026-12-06: rating 3 → 4 (better).');
    expect(say([a], { ...b, grindSetting: 6.2 })).toContain('I didn’t follow it on 2026-12-06.');
    expect(say([a])).toContain('I haven’t brewed it since.');
    expect(say([{ ...a, advice: { ...advice, answer: 'yes' } }], { ...b, grindSetting: 6.5 }))
      .toContain('you advised “Fold the thick side over the spout.” (you asked “Did the paper seal the spout?”, I answered yes). I kept the settings as you said');
  });
  it('doesn’t compare grinds across brewers or grinders', () => {
    const a = pour('a', '2026-12-05', { tasting: { stars: 3, notes: [] } });
    expect(say([a], pour('b', '2026-12-06', { brewerId: 'v60' }))).not.toContain('→ 2026-12-06');
  });
  it('a yes swaps the change for the technique fix and keeps every setting', () => {
    const b = pour('b', '2026-12-06', { advice });
    expect(effectiveAdvice(b)).toMatchObject({ change: 'Grind coarser: 6.8', techniqueOnly: false });
    for (const answer of ['no', 'unsure'] as const) expect(effectiveAdvice({ ...b, advice: { ...advice, answer } })!.next.grindSetting).toBe(6.8);
    const yes = { ...b, advice: { ...advice, answer: 'yes' as const } };
    expect(effectiveAdvice(yes)).toMatchObject({ change: 'Fold the thick side over the spout.', techniqueOnly: true, next: { doseG: 30, outG: 500, grindSetting: 6.5, waterTempC: 95 } });
    expect(followedAdvice(yes, pour('c', '2026-12-07'))).toBe(true);
  });
  it('saves the answer with the advice', async () => {
    useDatabase(new BrewDB(`test-${Math.random()}`));
    await db.brews.add(pour('b', '2026-12-06', { advice }));
    await answerAdvice('b', 'no');
    expect((await db.brews.get('b'))?.advice).toMatchObject({ change: 'Grind coarser: 6.8', answer: 'no' });
  });
  it('keeps the question, idea and working, and tells bArIsta what you answered when you ask again', async () => {
    const { f, sent } = fake({
      checks: { recipe: 'Slower than usual.', method: 'None.', bean: 'Bitter twice.', decision: 'Coarser.' }, change: 'Coarser: 7.', why: 'x', expect: 'y',
      question: 'Did it stall?', ifYes: 'Pour more gently.', next: { doseG: 30, outG: 500, grind: 7, tempC: 95 }, reasons: {}, idea: 'Try it as a long espresso.',
    });
    const now = pour('b', '2026-12-06', { advice: { ...advice, answer: 'no' }, tasting: { stars: 3, notes: [] } });
    const a = await dialIn('sk-or-test', now, { ...input([now]), method: 'filter' }, [opus], f);
    expect(a).toMatchObject({ question: 'Did it stall?', ifYes: 'Pour more gently.', idea: 'Try it as a long espresso.', checks: { decision: 'Coarser.' } });
    expect((sent[0].messages as { content: string }[])[1].content).toContain('YOU ALREADY ASKED about THIS BREW: “Did the paper seal the spout?” I answered no.');
  });
  it('knows what a light roast wants, including as espresso', () => {
    expect(beanGuide(bean, 3)).toMatch(/3 days off roast, so very fresh.*superb, fruity espresso.*Naturals are fruity.*the bag promises Plum, Cacao/is);
    expect(beanGuide({ ...bean, roastLevel: undefined, process: undefined, roasterNotes: [] }, null)).toBeNull();
  });
  it('lists your other brewers for ideas, and leaves espresso basics in one place', () => {
    const ctx = buildContext({ ...input([]), brewers: [flair, { ...flair, id: 'v', name: 'Hario V60', method: 'filter' }, { ...flair, id: 'o', name: 'Old one', isActive: false }] });
    expect(ctx).toContain('I CAN ALSO BREW WITH: Hario V60 (filter)');
    expect(ctx).not.toContain('Old one');
    expect(PERSONA).not.toMatch(/Hoffmann/);
  });
  it('measures against the preset you’re using, iced ones included only then', () => {
    const c: AdviceInput = { ...input([]), method: 'filter', brewer: { ...flair, name: 'Chemex', method: 'filter', manualLever: false }, profiles: BUILT_IN_PROFILES };
    expect(profilesToSend(c).map((p) => p.name)).toEqual(['Chemex']);
    expect(buildContext({ ...c, profileName: 'Iced pour-over (flash brew)' })).toContain('RECOMMENDED RECIPE: “Iced pour-over (flash brew)”, 20g → 200g');
    // A dripper the app doesn't know by name, once you've said what it's like.
    const odd: AdviceInput = { ...c, brewer: { ...c.brewer!, name: 'Grandad’s cone', worksLike: 'v60' } };
    expect(buildContext(odd)).toContain('RECOMMENDED RECIPE: “V60 single cup”');
    expect(buildContext(odd)).toContain('Grandad’s cone (most like the V60)');
  });
});

describe('aiming for 5/5, brewer by brewer', () => {
  const chemex: Brewer = { id: 'chemex', name: 'Chemex 6 cup', method: 'filter', isActive: true, createdAt: '', updatedAt: '' };
  const v60: Brewer = { ...chemex, id: 'v60', name: 'Hario V60 02' };
  const usual = usualRecipe('filter', BUILT_IN_PROFILES.find((p) => p.name === 'Chemex'));
  const pour = (id: string, on: string, stars: number, extra: Partial<Brew> = {}) => brew(id, {
    method: 'filter', brewerId: 'chemex', doseG: 30, outG: 500, grindSetting: 7, waterTempC: 95, totalTimeS: 280, brewedAt: `${on}T08:00:00.000Z`, tasting: { stars, notes: [] }, ...extra,
  });
  const say = (brews: Brew[], current?: Brew, brewer = chemex) =>
    numbersSay({ method: 'filter', bean, brews, grinders: [opus], usual, current, brewer, brewers: [chemex, v60] });

  it('gives a Chemex longer than a V60 at every size', () => {
    for (const g of [250, 300, 400, 500]) {
      const [a, b] = [targetTime(chemex, g)!, targetTime(v60, g)!];
      expect(a[0]).toBeGreaterThan(b[0]);
      expect(a[1]).toBeGreaterThan(b[1]);
    }
    expect(targetTime(chemex, 500)).toEqual([240, 300]);
    expect(targetTime({ name: 'Grandad’s cone' }, 500)).toBeUndefined();
  });
  it('keeps each built-in recipe inside its own brewer’s times', () => {
    const iced = /iced/i;
    for (const p of BUILT_IN_PROFILES.filter((x) => x.method === 'filter' && !iced.test(x.name))) {
      const u = usualRecipe('filter', p);
      const [lo, hi] = targetTime({ name: p.fits![0] === 'kalita' ? 'Kalita' : p.fits![0] }, u.outG)!;
      expect(u.timeS, p.name).toBeGreaterThanOrEqual(lo);
      expect(u.timeS, p.name).toBeLessThanOrEqual(hi);
    }
  });
  it('says how a brew ran against its own brewer’s time', () => {
    expect(say([], pour('a', '2026-12-06', 3, { totalTimeS: 330 }))).toContain('Target time for the Chemex 6 cup with 500 g of water: 4:00–5:00 (240–300 s). THIS BREW is 30 s too slow for it.');
    expect(say([], pour('a', '2026-12-06', 3, { totalTimeS: 180 }))).toContain('THIS BREW is 60 s too fast for it.');
  });
  it('treats a 4.5 as a base to build on, with how fresh the bean was', () => {
    const s = say([pour('a', '2026-12-04', 4.5)], pour('b', '2026-12-07', 4, { grindSetting: 7.3 }));
    expect(s).toContain('GOAL: 5/5 with this bean on the Chemex 6 cup. Best so far is 2026-12-04, rated 4.5, 10 days off roast: 30g → 500g, grind 7.0, 95 °C, 280 s. Still 0.5 short.');
    expect(say([pour('a', '2026-12-04', 5)])).toContain('GOAL REACHED on the Chemex 6 cup');
    expect(say([])).toContain('No rated brew of it on the Chemex 6 cup yet.');
  });
  it('compares with the best brew even when it wasn’t the last one', () => {
    const s = say([pour('a', '2026-12-03', 4.5, { grindSetting: 6.8 }), pour('b', '2026-12-04', 3), pour('c', '2026-12-05', 3), pour('d', '2026-12-06', 3)], pour('e', '2026-12-07', 4));
    expect(s).toContain('From that best to THIS BREW: grind 6.8 → 7.0 (coarser)');
  });
  it('learns from a better cup on another brewer without borrowing its numbers', () => {
    const s = say([pour('a', '2026-12-04', 4.5, { brewerId: 'v60' })], pour('b', '2026-12-07', 3));
    expect(s).toContain('Best so far is THIS BREW, rated 3');
    expect(s).toContain('It has done better on another brewer: 4.5 on 2026-12-04 with the Hario V60 02.');
  });
  it('tells bArIsta how this brewer behaves, and your own grind ranges for it', () => {
    const marked: Grinder = { ...opus, guides: [{ id: '1', label: 'V60', method: 'filter', min: 5, max: 6 }, { id: '2', label: 'Chemex', method: 'filter', min: 6.5, max: 7.5 }] };
    const ctx = buildContext({ method: 'filter', bean, brewer: chemex, brewers: [chemex, v60], grinder: marked, brews: [pour('a', '2026-12-04', 4)], profiles: BUILT_IN_PROFILES, now: NOW });
    expect(ctx).toMatch(/THIS BREWER, the Chemex 6 cup: much thicker paper than a V60/);
    expect(ctx).toContain('GRIND RANGES I\'VE MARKED on the Fellow Opus 2: Chemex 6.5–7.5, V60 5.0–6.0');
    expect(ctx).toContain('2026-12-04 on Chemex 6 cup, 10 days off roast: 30g → 500g');
  });
  it('knows a light roast peaks later, and what age does', () => {
    expect(ageGuide(bean, 14, 'filter')).toMatch(/in its prime/);
    expect(ageGuide(bean, 33, 'filter')).toMatch(/in its prime/);
    expect(ageGuide({ ...bean, roastLevel: 'Dark' }, 33, 'filter')).toMatch(/just past its peak/);
    expect(ageGuide(bean, 80, 'filter')).toMatch(/getting old/);
  });
  it('always asks its question, and never calls a brew close enough', () => {
    expect(dialInTask('filter')).toContain('always ask one yes/no question');
    expect(refineTask('filter')).toContain('not a reason to leave it alone');
    expect(PERSONA).toContain('never say a brew is close enough');
  });
});

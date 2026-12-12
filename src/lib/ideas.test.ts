import { describe, expect, it } from 'vitest';
import type { Bean, BeanIdea, Brew, Brewer, Grinder } from './types';
import { BUILT_IN_PROFILES } from './profiles';
import { askIdea, drinkChoices, ideaContext, ideaDrink, ideaProfile, ideaTask, namedBrewers, usualGrinder, type IdeaInput } from './ideas';
import { fitTime } from './advice';
import { BrewDB, db, saveBean, saveBeanIdea, useDatabase } from './db';

const st = { isActive: true, createdAt: '', updatedAt: '' };
const bean: Bean = {
  id: 'b', name: 'Cherry One', roaster: 'Sample', process: 'Natural', roastLevel: 'Light', roastDate: '2026-11-30', initialWeightG: 250, remainingWeightG: 200,
  roasterNotes: ['Cherry'], discoveredNotes: [], ...st,
};
const chemex: Brewer = { id: 'c', name: 'Chemex', method: 'filter', ...st };
const flair: Brewer = { id: 'f', name: 'Flair PRO 2', method: 'espresso', manualLever: true, ...st };
const press: Brewer = { id: 'p', name: 'French press', method: 'immersion', ...st };
const opus: Grinder = { id: 'o', name: 'Opus 2', scale: { min: 0, max: 10, step: 0.1, unit: '' }, ...st };
const input = (extra: Partial<IdeaInput> = {}): IdeaInput => ({
  bean, brewers: [chemex, flair], grinder: opus, grinders: [opus], brews: [], profiles: BUILT_IN_PROFILES, now: new Date('2026-12-12T08:00:00'), ...extra,
});
const fake = (content: object) => {
  const sent: Record<string, unknown>[] = [];
  const f = (async (_: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }], usage: { cost: 0.0005 } }), { status: 200 });
  }) as unknown as typeof fetch;
  return { f, sent };
};
const coffee = { doseG: 30, outG: 500, grind: 7.04, tempC: 96, timeS: 280, profile: 'Chemex', technique: 'Pour gently.', why: 'Cherry and clean.' };

describe('what should I do with this bean?', () => {
  it('tells bArIsta about the bean and each brewer in turn', () => {
    const c = ideaContext(input());
    expect(c).toContain('Chemex (filter): much thicker paper than a V60');
    expect(c).toContain('target time 4:00–5:00 (240–300 s)');
    expect(c).toContain('Flair PRO 2 (espresso): a manual espresso lever');
    expect(c).toContain('12 days off roast, so in its prime');
    expect(c).toContain('the bag promises Cherry'.replace('the', 'The'));
  });

  it('as it comes: picks one of your brewers and fills the settings', async () => {
    const { f, sent } = fake({ plan: 'x', brewer: 'chemex', title: 'Chemex, cherry and clean', ...coffee });
    const i = await askIdea('sk-or-test', 1, input(), [], f);
    expect(i).toMatchObject({ level: 1, brewerId: 'c', method: 'filter', title: 'Chemex, cherry and clean', grinderId: 'o', recipe: { doseG: 30, grindSetting: 7, timeS: 280, profile: 'Chemex' }, seen: ['Chemex, cherry and clean'] });
    const schema = (sent[0].response_format as { json_schema: { schema: { properties: { brewer: { enum: string[] } } } } }).json_schema.schema;
    expect(schema.properties.brewer.enum).toEqual(['Chemex', 'Flair PRO 2']);
    expect(ideaDrink(i)).toBeUndefined();
  });

  it('never gives a Chemex V60 times', async () => {
    const { f } = fake({ plan: 'x', brewer: 'Chemex', title: 'x', ...coffee, timeS: 165 });
    expect((await askIdea('sk-or-test', 1, input(), [], f)).recipe.timeS).toBe(240);
    expect(fitTime({ ...chemex, name: 'V60' }, 250, 170)).toBe(170);
    expect(fitTime(chemex, 200, 165, 'Iced pour-over (flash brew)')).toBe(165);
    expect(fitTime(flair, 36, 28)).toBe(28);
  });

  it('make it a drink: only offers menu drinks your brewers can make, with the menu’s own steps', async () => {
    const keys = drinkChoices([chemex, flair]).map((x) => x.key);
    expect(keys).toContain('Cortado with Flair PRO 2');
    expect(keys).not.toContain('Cortado with Chemex');
    const { f } = fake({ plan: 'x', choice: 'Cortado with Flair PRO 2', ...coffee, doseG: 18, outG: 36, timeS: 30, profile: null, twist: 'A little cocoa on top.' });
    const i = await askIdea('sk-or-test', 2, input(), ['Latte'], f);
    expect(i).toMatchObject({ title: 'Cortado', menuId: 'cortado', brewerId: 'f', seen: ['Latte', 'Cortado'] });
    const d = ideaDrink(i)!;
    expect(d.menuId).toBe('cortado');
    expect(d.notes).toMatch(/^1\. .*bArIsta’s twist: A little cocoa on top\.$/s);
    await expect(askIdea('sk-or-test', 2, input({ brewers: [press] }), [], f)).rejects.toThrow(/Surprise me/);
  });

  it('surprise me: uses the cupboard, avoids old ideas, and keeps the recipe', async () => {
    const { f, sent } = fake({ plan: 'x', name: 'Cherry Fizz', brewer: 'Flair PRO 2', ...coffee, doseG: 18, outG: 40, timeS: 30, profile: null,
      ingredients: [{ item: 'Tonic water', amount: '100 ml' }, { item: 'Orange', amount: null }, { item: '', amount: 'x' }], steps: ['1. Cool the shot.', 'Pour over tonic.'] });
    const i = await askIdea('sk-or-test', 3, input({ cupboard: ['Tonic water', 'Orange'] }), ['Old One'], f);
    const user = (sent[0].messages as { content: string }[])[1].content;
    expect(user).toContain('I HAVE: Tonic water, Orange, plus water, ice and sugar. Use nothing else.');
    expect(user).toContain('“Old One”');
    expect(i.steps).toEqual(['Cool the shot.', 'Pour over tonic.']);
    expect(ideaDrink(i)).toMatchObject({ name: 'Cherry Fizz', notes: '1. Cool the shot.\n2. Pour over tonic.', ingredients: [{ item: 'Tonic water', amount: '100 ml' }, { item: 'Orange' }] });
    expect(ideaTask(3, [], [])).toContain('No alcohol unless');
  });

  it('refuses a brewer you don’t have, and tells two of the same name apart', async () => {
    const { f } = fake({ plan: 'x', brewer: 'Slayer', title: 'x', ...coffee });
    await expect(askIdea('sk-or-test', 1, input(), [], f)).rejects.toThrow(/don’t have/);
    expect(namedBrewers([chemex, { ...chemex, id: 'c2' }]).map((x) => x.name)).toEqual(['Chemex', 'Chemex (2)']);
  });

  it('starts the brew form on the suggested profile, or the brewer’s usual one', () => {
    const idea = { level: 1, title: 'x', method: 'filter', brewerId: 'c', recipe: { profile: 'Iced pour-over (flash brew)' }, at: '' } as BeanIdea;
    expect(ideaProfile(idea, BUILT_IN_PROFILES, chemex)?.name).toBe('Iced pour-over (flash brew)');
    expect(ideaProfile({ ...idea, recipe: {} }, BUILT_IN_PROFILES, chemex)?.name).toBe('Chemex');
  });

  it('uses the grinder you used last', () => {
    const other: Grinder = { ...opus, id: 'x', name: 'Other' };
    expect(usualGrinder([other, opus], [{ grinderId: 'o', brewedAt: '2026-12-01' } as Brew])?.id).toBe('o');
    expect(usualGrinder([other, opus], [])?.id).toBe('x');
  });

  it('keeps one idea per level on the bean, through edits', async () => {
    useDatabase(new BrewDB(`test-${Math.random()}`));
    await db.open();
    const id = await saveBean({ name: 'A', roaster: 'R', initialWeightG: 250, roasterNotes: [], discoveredNotes: [], isActive: true });
    const idea = { level: 1, title: 'One', method: 'filter', brewerId: 'c', recipe: {}, at: '' } as BeanIdea;
    await saveBeanIdea(id, idea);
    await saveBeanIdea(id, { ...idea, level: 3, title: 'Three' });
    await saveBean({ id, name: 'A renamed', roaster: 'R', initialWeightG: 250, roasterNotes: [], discoveredNotes: [], isActive: true });
    const b = await db.beans.get(id);
    expect([b?.name, b?.ideas?.[1]?.title, b?.ideas?.[3]?.title]).toEqual(['A renamed', 'One', 'Three']);
  });
});

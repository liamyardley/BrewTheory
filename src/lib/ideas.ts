// "What should I do with this bean?": one idea at a time, on a creativity scale.
//   1 As it comes    the brewer and settings that suit this bean best
//   2 Make it a drink a drink from the app's own menu, so its recipe is reliable
//   3 Surprise me     something bArIsta makes up, from what's in the cupboard
// The last idea at each level is kept on the bean, so it's never paid for twice.

import type { Bean, BeanIdea, Brew, Brewer, DrinkAssembly, Grinder, IdeaLevel, MethodKind, Profile } from './types';
import { METHODS, METHOD_ORDER, brewerKinds, describeStages, pressureControl, profilesFor } from './profiles';
import { MENU, drinkFromMenu, menuDrink, type MenuDrink } from './drinkMenu';
import { METHOD_GUIDE, PERSONA, beanLine, cleanSettings, describeBrew, describeGuides, fitTime, profilesToSend, text } from './advice';
import { aboutBrewer, beanGuide, describeTarget, targetTime, usualRecipe } from './brewFacts';
import { askAi, parseJson } from './scan';
import { daysOffRoast, uid } from './util';

export const LEVELS: { value: IdeaLevel; label: string; hint: string }[] = [
  { value: 1, label: 'As it comes', hint: 'The best way to brew it, with settings' },
  { value: 2, label: 'Make it a drink', hint: 'A long or milky drink it would suit' },
  { value: 3, label: 'Surprise me', hint: 'Something bArIsta invents' },
];

export const CUPBOARD = ['Milk', 'Oat milk', 'Cream', 'Condensed milk', 'Ice', 'Tonic water', 'Orange', 'Lemon', 'Honey', 'Vanilla', 'Cinnamon', 'Chocolate', 'Coconut', 'Jam'];

export interface IdeaInput {
  bean: Bean;
  /** Brewers in use now. */
  brewers: Brewer[];
  grinder?: Grinder;
  grinders: Grinder[];
  brews: Brew[];
  profiles: Profile[];
  /** Ticked for "Surprise me"; nothing ticked means an ordinary kitchen. */
  cupboard?: string[];
  now?: Date;
}

/** The grinder you used last, if it's still in use, else the first. */
export const usualGrinder = (grinders: Grinder[], brews: Brew[]) => {
  const active = grinders.filter((g) => g.isActive);
  const last = brews.slice().sort((a, b) => b.brewedAt.localeCompare(a.brewedAt)).find((b) => active.some((g) => g.id === b.grinderId));
  return active.find((g) => g.id === last?.grinderId) ?? active[0];
};

/** Names as the AI sees them: a second "V60" becomes "V60 (2)". */
export const namedBrewers = (brewers: Brewer[]) => {
  const seen = new Map<string, number>();
  return brewers.map((brewer) => {
    const n = (seen.get(brewer.name) ?? 0) + 1;
    seen.set(brewer.name, n);
    return { brewer, name: n > 1 ? `${brewer.name} (${n})` : brewer.name };
  });
};

/** Every menu drink that can be made here, with the brewer for its coffee. */
export const drinkChoices = (brewers: Brewer[]): { key: string; drink: MenuDrink; brewer: Brewer }[] =>
  MENU.flatMap((drink) => namedBrewers(brewers)
    .filter(({ brewer }) => drink.methods.includes(brewer.method))
    .map(({ brewer, name }) => ({ key: `${drink.name} with ${name}`, drink, brewer })));

// ---- What it's told ------------------------------------------------------------------

const brewerLine = (name: string, b: Brewer, c: IdeaInput) => {
  const sent = profilesToSend({ method: b.method, brewer: b, profiles: c.profiles });
  const kinds = brewerKinds(b);
  const preset = sent.find((p) => p.builtIn && p.fits?.some((k) => kinds.includes(k))) ?? sent.find((p) => p.builtIn && p.id === `builtin-${b.method}-classic`);
  const u = usualRecipe(b.method, preset);
  const target = targetTime(b, u.outG);
  const about = aboutBrewer(b);
  const guides = c.grinder ? describeGuides(c.grinder, b.method, b) : null;
  const fixed = b.method === 'espresso' && pressureControl(b) !== 'profile' ? `fixed ${b.pumpBar ?? 9} bar pump, no pressure profiles` : null;
  return `  - ${name} (${METHODS[b.method].label.toLowerCase()}): ${[
    about, fixed,
    `usual recipe ${u.doseG}g → ${u.outG}g${u.waterTempC ? `, ${u.waterTempC}°C` : ''}`,
    target ? `target time ${describeTarget(target)}` : null,
    guides,
    sent.length ? `profiles: ${sent.map((p) => `“${p.name}” (${describeStages(p.stages)})`).join('; ')}` : null,
  ].filter(Boolean).join('. ')}`;
};

export const ideaContext = (c: IdeaInput): string => {
  const days = daysOffRoast(c.bean.roastDate, c.now ?? new Date());
  const newest = (a: Brew, b: Brew) => b.brewedAt.localeCompare(a.brewedAt);
  const line = (b: Brew) => `  ${METHODS[b.method].label}, ${describeBrew(b, c.grinders, c.brewers, c.bean)}${b.drink?.name ? `; made into “${b.drink.name}”` : ''}`;
  const mine = c.brews.filter((b) => b.beanId === c.bean.id).sort(newest).slice(0, 6);
  const best = c.brews.filter((b) => b.beanId !== c.bean.id && (b.tasting?.stars ?? 0) >= 4)
    .sort((a, b) => (b.tasting!.stars! - a.tasting!.stars!) || newest(a, b)).slice(0, 4);
  const methods = METHOD_ORDER.filter((m) => c.brewers.some((b) => b.method === m));
  const g = c.grinder;
  return [
    `MY BREWERS (use one of these, by its exact name):\n${namedBrewers(c.brewers).map(({ brewer, name }) => brewerLine(name, brewer, c)).join('\n')}`,
    `HOW EACH METHOD WORKS:\n${methods.map((m) => `  ${METHODS[m].label}: ${METHOD_GUIDE[m]}`).join('\n')}`,
    g ? `GRINDER: ${g.name}, scale ${g.scale.min}–${g.scale.max} in steps of ${g.scale.step}${g.scale.unit ? ` ${g.scale.unit}` : ''}; lower is finer` : 'GRINDER: none',
    beanLine(c.bean, days),
    beanGuide(c.bean, days),
    mine.length ? `MY BREWS OF THIS BEAN (newest first):\n${mine.map(line).join('\n')}` : 'MY BREWS OF THIS BEAN: none yet',
    best.length ? `MY BEST BREWS OF OTHER BEANS (what I enjoy):\n${best.map(line).join('\n')}` : null,
  ].filter(Boolean).join('\n');
};

const RECIPE_LINES = `- doseG, outG (yield in the cup for espresso, total water otherwise), grind (my GRINDER scale, null if none), tempC (null for cold brew),
  timeS (total seconds, inside the brewer's target time if it has one; null for cold brew), profile (the exact name of one of that brewer's profiles, or null)
- technique: one short sentence that matters most for this brew
- why: one or two short sentences on why this suits THIS bean: its notes, roast, process and days off roast`;

const PLAN = '- plan: first, in under 40 words: what this bean has to offer right now (notes, roast, days off roast), and what would show it best';

/** The instructions for one level. `seen` are ideas already had, so "Another idea" is a new one. */
export const ideaTask = (level: IdeaLevel, seen: string[], cupboard: string[] = []) => {
  const again = seen.length ? `\nI've already had these ideas, so suggest something different: ${seen.map((x) => `“${x}”`).join(', ')}.` : '';
  if (level === 1) {
    return `TASK: What's the best way to brew this bean as it comes, with nothing added? Pick the brewer that would show it best and give a recipe aimed at a 5/5.
If my own brews show what works, build on them. If a less usual choice would suit the bean better, say so.${again}
Answer with JSON only:
${PLAN}
- brewer: the exact name of one of MY BREWERS
- title: a short name for the idea, e.g. the brewer and the style of cup (under 8 words)
${RECIPE_LINES}`;
  }
  if (level === 2) {
    return `TASK: Turn this bean into a drink from the DRINKS list. Pick the one whose milk, sweetness or length suits its flavours, not just the most popular one.
Give a recipe for the coffee that goes in it. The app already has the steps for the drink itself.${again}
Answer with JSON only:
${PLAN}
- choice: one entry from DRINKS, copied exactly
${RECIPE_LINES}
- twist: one small optional change to the drink that suits this bean, or null`;
  }
  return `TASK: Invent a coffee drink I can make with this bean. Be bold and playful: surprise me with a pairing that echoes or contrasts its flavours, but it must taste good
and be something I can really make at home in 10 minutes. Not a standard café drink.
I HAVE: ${cupboard.length ? `${cupboard.join(', ')}, plus water, ice and sugar. Use nothing else.` : 'what an ordinary kitchen would have.'}
Only safe, ordinary food and drink. No alcohol unless it's in I HAVE.${again}
Answer with JSON only:
${PLAN}
- name: a fun, short name for the drink
- brewer: the exact name of one of MY BREWERS, for the coffee in it
${RECIPE_LINES}
- ingredients: what goes in besides the coffee, up to 6, each with item and amount (grams or ml)
- steps: up to 6 short steps, in order, starting once the coffee is brewed`;
};

// ---- The answer ------------------------------------------------------------------------

const num = { type: ['number', 'null'] };
const str = { type: 'string' };
const RECIPE_FIELDS = { doseG: { type: 'number' }, outG: { type: 'number' }, grind: num, tempC: num, timeS: num, profile: { type: ['string', 'null'] }, technique: str, why: str };
const schema = (name: string, fields: Record<string, object>) => ({
  name, schema: { type: 'object', additionalProperties: false, properties: fields, required: Object.keys(fields) },
});

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Ask for one idea. Level 2 needs a brewer the menu's drinks can be made with. */
export const askIdea = async (key: string, level: IdeaLevel, c: IdeaInput, seen: string[], fetcher?: typeof fetch): Promise<BeanIdea> => {
  const brewers = namedBrewers(c.brewers);
  if (!brewers.length) throw new Error('Add a brewer first, so bArIsta knows what you can make.');
  const choices = level === 2 ? drinkChoices(c.brewers) : [];
  if (level === 2 && !choices.length) throw new Error('The drinks menu needs an espresso machine, moka pot or filter brewer. Try “Surprise me” instead.');
  const names = { type: 'string', enum: brewers.map((b) => b.name) };
  const shape = level === 1 ? schema('best_brew', { plan: str, brewer: names, title: str, ...RECIPE_FIELDS })
    : level === 2 ? schema('menu_drink', { plan: str, choice: { type: 'string', enum: choices.map((x) => x.key) }, ...RECIPE_FIELDS, twist: { type: ['string', 'null'] } })
      : schema('new_drink', {
        plan: str, name: str, brewer: names, ...RECIPE_FIELDS,
        ingredients: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { item: str, amount: { type: ['string', 'null'] } }, required: ['item', 'amount'] } },
        steps: { type: 'array', items: str },
      });
  const drinks = level === 2 ? `\nDRINKS:\n${choices.map((x) => `  ${x.key}: ${x.drink.blurb}`).join('\n')}` : '';
  const r = await askAi({
    key, system: PERSONA, schema: shape, precise: true, maxTokens: 3000, job: 'idea',
    user: `${ideaContext(c)}${drinks}\n\n${ideaTask(level, seen, c.cupboard)}`,
  }, fetcher);
  const raw = parseJson<Record<string, unknown>>(r.text, r.info);

  const choice = level === 2 ? choices.find((x) => same(x.key, text(raw.choice) ?? '')) : undefined;
  const brewer = choice?.brewer ?? brewers.find((b) => same(b.name, text(raw.brewer) ?? ''))?.brewer;
  if (!brewer) throw new Error(level === 2 ? 'bArIsta picked a drink that isn’t on the menu. Try again.' : 'bArIsta picked a brewer you don’t have. Try again.');
  const profile = text(raw.profile);
  const settings = cleanSettings(raw, brewer.method, c.grinder);
  const ingredients = (Array.isArray(raw.ingredients) ? raw.ingredients : [])
    .map((i: { item?: unknown; amount?: unknown }) => ({ item: text(i?.item) ?? '', amount: text(i?.amount) })).filter((i) => i.item).slice(0, 8);
  const steps = (Array.isArray(raw.steps) ? raw.steps : []).map((x) => text(x)?.replace(/^\d+[.)]\s*/, '')).filter((x): x is string => !!x).slice(0, 8);
  const title = choice?.drink.name ?? text(level === 1 ? raw.title : raw.name) ?? (level === 1 ? brewer.name : 'A new drink');
  if (level === 3 && !steps.length) throw new Error('bArIsta left out how to make it. Try again.');
  return {
    level, title, brewerId: brewer.id, method: brewer.method, grinderId: c.grinder?.id,
    recipe: {
      ...settings,
      timeS: fitTime(brewer, settings.outG, raw.timeS, profile),
      profile: profile && profilesToSend({ method: brewer.method, brewer, profiles: c.profiles }).some((p) => p.name === profile) ? profile : undefined,
      technique: text(raw.technique), why: text(raw.why), cost: r.cost,
    },
    ...(choice ? { menuId: choice.drink.id, twist: text(raw.twist) } : {}),
    ...(level === 3 ? { ingredients, steps } : {}),
    seen: [...seen, title].slice(-6),
    at: new Date().toISOString(),
  };
};

// ---- Using it --------------------------------------------------------------------------

/** The drink layer for a brew, or nothing for an idea that's just the coffee. */
export const ideaDrink = (idea: BeanIdea): DrinkAssembly | undefined => {
  const menu = menuDrink(idea.menuId);
  if (menu) {
    const d = drinkFromMenu(menu);
    return idea.twist ? { ...d, notes: `${d.notes}\nbArIsta’s twist: ${idea.twist}` } : d;
  }
  if (!idea.steps?.length) return undefined;
  return {
    name: idea.title, recipeId: idea.drinkId,
    ingredients: (idea.ingredients ?? []).map((i) => ({ id: uid(), item: i.item, amount: i.amount })),
    notes: idea.steps.map((s, i) => `${i + 1}. ${s}`).join('\n'),
  };
};

/** The profile to start the brew form with: the one suggested, else this brewer's usual. */
export const ideaProfile = (idea: BeanIdea, profiles: Profile[], brewer?: Brewer): Profile | undefined => {
  const list = profiles.filter((p) => p.method === idea.method);
  return list.find((p) => p.name === idea.recipe.profile) ?? profilesFor(list.filter((p) => p.builtIn), brewer).suggested[0];
};

export const methodLabel = (m: MethodKind) => METHODS[m].label;

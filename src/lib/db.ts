// IndexedDB via Dexie. All writes that touch more than one record go through
// the functions here so bean weights stay consistent with the brew log.

import Dexie, { type EntityTable } from 'dexie';
import type { BaristaAdvice, Bean, BeanIdea, Brew, Brewer, CafeTasting, DrinkRecipe, Grinder, MethodKind, Profile, SavedRecipe, Tasting } from './types';
import { mergeNotes, normaliseDrink, normaliseTasting } from './tasting';
import { BUILT_IN_PROFILES } from './profiles';
import { normaliseCountry } from './origins';
import { nowIso, uid } from './util';

export class BrewDB extends Dexie {
  beans!: EntityTable<Bean, 'id'>;
  brewers!: EntityTable<Brewer, 'id'>;
  grinders!: EntityTable<Grinder, 'id'>;
  profiles!: EntityTable<Profile, 'id'>;
  brews!: EntityTable<Brew, 'id'>;
  drinks!: EntityTable<DrinkRecipe, 'id'>;
  cafeTastings!: EntityTable<CafeTasting, 'id'>;

  constructor(name = 'brewlab') {
    super(name);
    this.version(1).stores({
      beans: 'id, name, roaster, createdAt',
      brewers: 'id, method',
      grinders: 'id',
      profiles: 'id, method',
      brews: 'id, brewedAt, beanId, method, brewerId',
    });
    // v2: saved drink recipes (tasting and drink layers live on the brew itself).
    this.version(2).stores({ drinks: 'id, name' });
    // v3: coffees tasted while out.
    this.version(3).stores({ cafeTastings: 'id, tastedAt, cafe, beanId' });
    // v4: no new tables; tidy typed origin countries to the bean map's spelling.
    this.version(4).stores({}).upgrade(async (tx) => {
      await tx.table('beans').toCollection().modify((b: Bean) => {
        if (b.originCountry) b.originCountry = normaliseCountry(b.originCountry);
      });
      await tx.table('cafeTastings').toCollection().modify((t: CafeTasting) => {
        if (t.bean?.originCountry) t.bean.originCountry = normaliseCountry(t.bean.originCountry);
      });
    });
    // Keep built-in profiles current on every open; user profiles are untouched.
    this.on('ready', async () => {
      await this.profiles.bulkPut(BUILT_IN_PROFILES);
    });
  }
}

export let db = new BrewDB();

/** Tests only: point the module at a fresh database. */
export const useDatabase = (next: BrewDB) => {
  db = next;
};

// --- Beans ------------------------------------------------------------------

export type BeanInput = Omit<Bean, 'id' | 'createdAt' | 'updatedAt' | 'remainingWeightG'> & {
  id?: string;
  remainingWeightG?: number;
};

export const saveBean = async (raw: BeanInput): Promise<string> => {
  const now = nowIso();
  const input: BeanInput = 'originCountry' in raw ? { ...raw, originCountry: normaliseCountry(raw.originCountry) } : raw;
  if (input.id) {
    const existing = await db.beans.get(input.id);
    if (existing) {
      await db.beans.put({
        ...existing,
        ...input,
        id: existing.id,
        remainingWeightG: input.remainingWeightG ?? existing.remainingWeightG,
        updatedAt: now,
      });
      return existing.id;
    }
  }
  const id = input.id ?? uid();
  await db.beans.add({
    ...input,
    id,
    remainingWeightG: input.remainingWeightG ?? input.initialWeightG,
    createdAt: now,
    updatedAt: now,
  });
  return id;
};

export const setBeanActive = (id: string, isActive: boolean) =>
  db.beans.update(id, { isActive, updatedAt: nowIso() });

/** Deletes a bean only if no brews use it; returns false otherwise. */
export const deleteBean = async (id: string): Promise<boolean> => {
  const used = await db.brews.where('beanId').equals(id).count();
  if (used > 0) return false;
  await db.transaction('rw', db.beans, db.cafeTastings, async () => {
    // Café tastings keep their own copy of the bean details; just unlink them.
    await db.cafeTastings.where('beanId').equals(id).modify((c) => { delete c.beanId; });
    await db.beans.delete(id);
  });
  return true;
};

// --- Equipment --------------------------------------------------------------

export const saveBrewer = async (input: Omit<Brewer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
  const now = nowIso();
  const existing = input.id ? await db.brewers.get(input.id) : undefined;
  const id = existing?.id ?? input.id ?? uid();
  await db.brewers.put({ ...existing, ...input, id, createdAt: existing?.createdAt ?? now, updatedAt: now });
  return id;
};

export const saveGrinder = async (input: Omit<Grinder, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
  const now = nowIso();
  const existing = input.id ? await db.grinders.get(input.id) : undefined;
  const id = existing?.id ?? input.id ?? uid();
  await db.grinders.put({ ...existing, ...input, id, createdAt: existing?.createdAt ?? now, updatedAt: now });
  return id;
};

/** Equipment used by a brew is retired (hidden) rather than deleted. */
export const deleteBrewer = async (id: string) => {
  const used = await db.brews.where('brewerId').equals(id).count();
  if (used > 0) await db.brewers.update(id, { isActive: false, updatedAt: nowIso() });
  else await db.brewers.delete(id);
  return used === 0;
};

export const deleteGrinder = async (id: string) => {
  const used = await db.brews.filter((b) => b.grinderId === id).count();
  if (used > 0) await db.grinders.update(id, { isActive: false, updatedAt: nowIso() });
  else await db.grinders.delete(id);
  return used === 0;
};

// --- Profiles ---------------------------------------------------------------

export const saveProfile = async (input: Omit<Profile, 'id' | 'createdAt' | 'updatedAt' | 'builtIn'> & { id?: string }) => {
  const now = nowIso();
  const existing = input.id ? await db.profiles.get(input.id) : undefined;
  if (existing?.builtIn) throw new Error('Built-in profiles cannot be changed. Save a copy instead.');
  const id = existing?.id ?? uid();
  await db.profiles.put({ ...input, id, builtIn: false, createdAt: existing?.createdAt ?? now, updatedAt: now });
  return id;
};

export const deleteProfile = async (id: string) => {
  const p = await db.profiles.get(id);
  if (!p || p.builtIn) return;
  await db.profiles.delete(id);
};

// --- Brews ------------------------------------------------------------------

export type BrewInput = Omit<Brew, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

const adjustBean = async (beanId: string, deltaG: number) => {
  if (!deltaG) return;
  const bean = await db.beans.get(beanId);
  if (!bean) return;
  await db.beans.update(beanId, {
    remainingWeightG: Math.round((bean.remainingWeightG + deltaG) * 10) / 10,
    updatedAt: nowIso(),
  });
};

/**
 * Create or update a brew, keeping bean stock in step: a new brew takes its
 * dose off the bag; an edit puts the old dose back on the old bag and takes
 * the new dose off the (possibly different) new bag.
 */
export const saveBrew = async (input: BrewInput): Promise<string> =>
  db.transaction('rw', db.brews, db.beans, async () => {
    const now = nowIso();
    const existing = input.id ? await db.brews.get(input.id) : undefined;
    if (existing) {
      await adjustBean(existing.beanId, existing.doseG);
    }
    await adjustBean(input.beanId, -input.doseG);
    const id = existing?.id ?? input.id ?? uid();
    const tasting = normaliseTasting(input.tasting);
    await db.brews.put({
      ...input,
      tasting,
      drink: normaliseDrink(input.drink),
      // Editing a brew keeps bArIsta's advice for it.
      advice: input.advice ?? existing?.advice,
      id,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    await discoverNotes(input.beanId, tasting?.notes ?? []);
    return id;
  });

/**
 * Notes tasted in a cup that the roaster did not list are remembered on the
 * bean, so they show up as one-tap chips next time.
 */
const discoverNotes = async (beanId: string, notes: string[]) => {
  if (!notes.length) return;
  const bean = await db.beans.get(beanId);
  if (!bean) return;
  const roaster = new Set(bean.roasterNotes.map((n) => n.toLowerCase()));
  const fresh = notes.filter((n) => !roaster.has(n.toLowerCase()));
  const merged = mergeNotes(bean.discoveredNotes, fresh);
  if (merged.length !== bean.discoveredNotes.length) {
    await db.beans.update(beanId, { discoveredNotes: merged, updatedAt: nowIso() });
  }
};

/** Keep bArIsta's dial-in advice with the brew it was about. */
export const saveAdvice = (brewId: string, advice: BaristaAdvice) => db.brews.update(brewId, { advice, updatedAt: nowIso() });

/** Answer bArIsta's question about a brew. It decides which change the advice comes to. */
export const answerAdvice = async (brewId: string, answer: NonNullable<BaristaAdvice['answer']>) => {
  const brew = await db.brews.get(brewId);
  if (!brew?.advice) return;
  await db.brews.update(brewId, { advice: { ...brew.advice, answer }, updatedAt: nowIso() });
};

/** Keep bArIsta's latest starting recipe or refine on the bean, replacing the last one for this method. */
export const saveBeanRecipe = async (beanId: string, method: MethodKind, saved: SavedRecipe) => {
  const bean = await db.beans.get(beanId);
  if (!bean) return;
  await db.beans.update(beanId, { recipes: { ...bean.recipes, [method]: saved }, updatedAt: nowIso() });
};

/** Keep bArIsta's latest idea for the bean, replacing the last one at that level. */
export const saveBeanIdea = async (beanId: string, idea: BeanIdea) => {
  const bean = await db.beans.get(beanId);
  if (!bean) return;
  await db.beans.update(beanId, { ideas: { ...bean.ideas, [idea.level]: idea }, updatedAt: nowIso() });
};

/** Hide the saved recipe on the new brew form. */
export const dismissBeanRecipe = async (beanId: string, method: MethodKind) => {
  const bean = await db.beans.get(beanId);
  const saved = bean?.recipes?.[method];
  if (!bean || !saved) return;
  await db.beans.update(beanId, { recipes: { ...bean.recipes, [method]: { ...saved, dismissed: true } }, updatedAt: nowIso() });
};

/** Stop reminding about a brew's advice on the new brew form. The advice itself is kept. */
export const dismissAdvice = async (brewId: string) => {
  const brew = await db.brews.get(brewId);
  if (!brew?.advice) return;
  await db.brews.update(brewId, { advice: { ...brew.advice, dismissed: true }, updatedAt: nowIso() });
};

/** Update only the tasting of a brew (used by the quick rating on the brew page). */
export const saveTasting = async (brewId: string, tasting: Tasting) =>
  db.transaction('rw', db.brews, db.beans, async () => {
    const brew = await db.brews.get(brewId);
    if (!brew) return;
    const t = normaliseTasting(tasting);
    await db.brews.update(brewId, { tasting: t, updatedAt: nowIso() });
    await discoverNotes(brew.beanId, t?.notes ?? []);
  });

/** Delete a brew and put its dose back on the bag. */
export const deleteBrew = async (id: string) =>
  db.transaction('rw', db.brews, db.beans, async () => {
    const brew = await db.brews.get(id);
    if (!brew) return;
    await adjustBean(brew.beanId, brew.doseG);
    await db.brews.delete(id);
  });

export const recentBrews = (limit = 10, method?: MethodKind) => {
  const all = db.brews.orderBy('brewedAt').reverse();
  return (method ? all.filter((b) => b.method === method) : all).limit(limit).toArray();
};

/** Most recent brew of this bean with this method, for "use last settings". */
export const lastBrewFor = async (beanId: string, method: MethodKind): Promise<Brew | undefined> => {
  const list = await db.brews.where('beanId').equals(beanId).filter((b) => b.method === method).toArray();
  return list.sort((a, b) => b.brewedAt.localeCompare(a.brewedAt))[0];
};

// --- Drink recipes ----------------------------------------------------------

export const saveDrinkRecipe = async (input: Omit<DrinkRecipe, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
  const now = nowIso();
  const existing = input.id ? await db.drinks.get(input.id) : undefined;
  const id = existing?.id ?? input.id ?? uid();
  await db.drinks.put({
    ...input,
    ingredients: input.ingredients.filter((i) => i.item.trim()),
    id,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });
  return id;
};

export const deleteDrinkRecipe = (id: string) => db.drinks.delete(id);

// --- Café tastings ----------------------------------------------------------

export type CafeTastingInput = Omit<CafeTasting, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

const tidyBean = (b?: CafeTasting['bean']): CafeTasting['bean'] => {
  if (!b) return undefined;
  const out = {
    roaster: b.roaster?.trim() || undefined,
    name: b.name?.trim() || undefined,
    originCountry: normaliseCountry(b.originCountry),
    process: b.process?.trim() || undefined,
    roasterNotes: b.roasterNotes?.length ? b.roasterNotes : undefined,
  };
  return Object.values(out).some((v) => v !== undefined) ? out : undefined;
};

/** Save a coffee tasted out. Never touches bean stock. */
export const saveCafeTasting = async (input: CafeTastingInput): Promise<string> =>
  db.transaction('rw', db.cafeTastings, db.beans, async () => {
    const now = nowIso();
    const existing = input.id ? await db.cafeTastings.get(input.id) : undefined;
    const id = existing?.id ?? input.id ?? uid();
    const tasting = normaliseTasting(input.tasting);
    await db.cafeTastings.put({
      ...input,
      cafe: input.cafe.trim(),
      drink: input.drink?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      bean: tidyBean(input.bean),
      tasting,
      id,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    if (input.beanId) await discoverNotes(input.beanId, tasting?.notes ?? []);
    return id;
  });

export const deleteCafeTasting = (id: string) => db.cafeTastings.delete(id);

/** Update only the tasting (the quick rating on the café tasting page). */
export const saveCafeTaste = async (id: string, tasting: Tasting) =>
  db.transaction('rw', db.cafeTastings, db.beans, async () => {
    const t = normaliseTasting(tasting);
    await db.cafeTastings.update(id, { tasting: t, updatedAt: nowIso() });
    const row = await db.cafeTastings.get(id);
    if (row?.beanId) await discoverNotes(row.beanId, t?.notes ?? []);
  });

/**
 * Keep a bean you liked while out: it goes on a "to buy" list (not the shelf,
 * and with no stock) and the tasting is linked to it.
 */
export const saveCafeBeanToWishlist = async (tastingId: string): Promise<string | undefined> =>
  db.transaction('rw', db.cafeTastings, db.beans, async () => {
    const t = await db.cafeTastings.get(tastingId);
    if (!t?.bean || t.beanId) return t?.beanId;
    const now = nowIso();
    const id = uid();
    const b = t.bean;
    await db.beans.add({
      id,
      name: b.name || [b.originCountry, b.process].filter(Boolean).join(' ') || `From ${t.cafe}`,
      roaster: b.roaster || t.cafe,
      originCountry: b.originCountry,
      process: b.process,
      initialWeightG: 0,
      remainingWeightG: 0,
      roasterNotes: b.roasterNotes ?? [],
      discoveredNotes: [],
      notes: `Tasted at ${t.cafe}.`,
      isActive: false,
      wishlist: true,
      createdAt: now,
      updatedAt: now,
    });
    await db.cafeTastings.update(tastingId, { beanId: id, updatedAt: now });
    await discoverNotes(id, t.tasting?.notes ?? []);
    return id;
  });

/** A to-buy bean you have now bought: on the shelf with a full bag. */
export const shelveWishlistBean = (id: string, bagG: number) =>
  db.beans.update(id, { wishlist: false, isActive: true, initialWeightG: bagG, remainingWeightG: bagG, updatedAt: nowIso() });

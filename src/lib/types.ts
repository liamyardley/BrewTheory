// Core data shapes. Everything is stored in IndexedDB (see db.ts) and
// exported/imported as one JSON document (see backup.ts), so keep these
// plain and serialisable.

export type MethodKind = 'espresso' | 'filter' | 'immersion' | 'coldbrew' | 'moka';

export interface Bean {
  id: string;
  name: string;
  roaster: string;
  originCountry?: string;
  region?: string;
  altitudeMasl?: number;
  process?: string;
  varietal?: string;
  roastLevel?: string;
  /** YYYY-MM-DD */
  roastDate?: string;
  initialWeightG: number;
  remainingWeightG: number;
  roasterNotes: string[];
  discoveredNotes: string[];
  productUrl?: string;
  notes?: string;
  isActive: boolean;
  /** Tried somewhere else (e.g. at a café) and saved to buy later; not on the shelf yet. */
  wishlist?: boolean;
  /** bArIsta's latest starting recipe or refine for this bean, one per method, kept so it isn't paid for twice. */
  recipes?: Partial<Record<MethodKind, SavedRecipe>>;
  /** bArIsta's latest idea for this bean at each step of the creativity slider. */
  ideas?: Partial<Record<IdeaLevel, BeanIdea>>;
  createdAt: string;
  updatedAt: string;
}

export type PressureControl = 'profile' | 'preinfusion' | 'fixed';

export interface Brewer {
  id: string;
  name: string;
  method: MethodKind;
  /** A lever or other machine with no boiler, which needs preheating (Flair, Robot…). */
  manualLever?: boolean;
  /** For a brewer the app doesn't know by name: the one it's most like (a BREWER_TYPES kind). */
  worksLike?: string;
  /**
   * Espresso only: how much control the machine gives over pressure. Unset means
   * full profiling (levers, paddles). Many machines only allow a pre-infusion
   * before a fixed pump pressure, or nothing at all.
   */
  pressure?: PressureControl;
  /** The fixed pump pressure, for machines without full profiling. */
  pumpBar?: number;
  productUrl?: string;
  notes?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GrindScale {
  min: number;
  max: number;
  step: number;
  /** Display word, e.g. "clicks", "dial", "µm". */
  unit: string;
}

/** A suggested setting range on one grinder, e.g. "V60: 27–32 clicks". */
export interface GrindGuide {
  id: string;
  label: string;
  method: MethodKind;
  min: number;
  max: number;
}

export interface Grinder {
  id: string;
  name: string;
  scale: GrindScale;
  /** Optional starting ranges per brew method (from the maker, reviews or your own notes). */
  guides?: GrindGuide[];
  productUrl?: string;
  notes?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * One step of a brew profile. Which `values` keys exist depends on `type`;
 * the stage registry in profiles.ts is the source of truth for that.
 */
export interface Stage {
  id: string;
  type: StageType;
  values: Record<string, number>;
}

export type StageType =
  | 'preinfusion'
  | 'hold'
  | 'taper'
  | 'bloom'
  | 'pour'
  | 'drawdown'
  | 'steep'
  | 'stir'
  | 'press'
  | 'coldsteep'
  | 'heat'
  | 'flow';

export interface Profile {
  id: string;
  name: string;
  method: MethodKind;
  stages: Stage[];
  /** Shipped with the app. Can be copied but not edited or deleted. */
  builtIn: boolean;
  /** Built-ins: the brewers it was written for (see brewerKinds), shown first for them. */
  fits?: string[];
  /** Built-ins: the recipe it goes with, filled in when you pick it. */
  recipe?: { doseG: number; outG: number; waterTempC?: number };
  createdAt: string;
  updatedAt: string;
}

export interface Brew {
  id: string;
  method: MethodKind;
  beanId: string;
  brewerId: string;
  grinderId?: string;
  grindSetting?: number;
  doseG: number;
  /** Espresso: yield in the cup. Everything else: water poured. */
  outG: number;
  waterTempC?: number;
  /** Measured total time, as opposed to the planned profile. */
  totalTimeS?: number;
  /** Snapshot of the stages used — kept even if the profile changes later. */
  stages: Stage[];
  profileId?: string;
  profileName?: string;
  notes?: string;
  /** Optional three-tier tasting. Every field inside is optional too. */
  tasting?: Tasting;
  /** Optional second layer: what was added to the coffee to make a drink. */
  drink?: DrinkAssembly;
  /** bArIsta's dial-in advice for next time, kept so it isn't asked (and paid for) twice. */
  advice?: BaristaAdvice;
  brewedAt: string;
  createdAt: string;
  updatedAt: string;
}

export type Bottleneck = 'spot_on' | 'too_sour' | 'too_bitter' | 'too_weak' | 'too_heavy';

/** Settings bArIsta suggests for the next brew; anything left out stays the same. */
export interface NextSettings {
  doseG?: number;
  outG?: number;
  grindSetting?: number;
  waterTempC?: number;
}

/** The settings bArIsta can explain, one short reason each. */
export type ReasonKey = 'dose' | 'out' | 'grind' | 'temp' | 'time' | 'profile';
export type Reasons = Partial<Record<ReasonKey, string>>;

/** A recipe bArIsta suggested before brewing; anything left out stays as it is. */
export interface BaristaRecipe extends NextSettings {
  timeS?: number;
  /** One short reason per setting, tied to your brews or the bean. */
  reasons?: Reasons;
  /** A profile you already have, by name. */
  profile?: string;
  technique?: string;
  why?: string;
  /** Something else this coffee could do, beyond the recipe. */
  idea?: string;
  checks?: BaristaChecks;
  cost?: number;
}

/** 1 as it comes, 2 a drink from the menu, 3 something invented. */
export type IdeaLevel = 1 | 2 | 3;

/** "What should I do with this bean?": one answer. */
export interface BeanIdea {
  level: IdeaLevel;
  title: string;
  method: MethodKind;
  brewerId: string;
  /** The grind only applies on this grinder. */
  grinderId?: string;
  /** How to make the coffee. */
  recipe: BaristaRecipe;
  /** Level 2: the drinks menu entry, which has the steps. */
  menuId?: string;
  twist?: string;
  /** Level 3: the invented drink. */
  ingredients?: { item: string; amount?: string }[];
  steps?: string[];
  /** Once saved to your drinks. */
  drinkId?: string;
  /** Ideas already had at this level, so the next one is new. */
  seen?: string[];
  at: string;
}

/** How bArIsta got to its answer, one short line per step, shown folded. */
export interface BaristaChecks { bean?: string; recipe?: string; method?: string; history?: string; gap?: string; decision?: string }

/** A starting recipe or refine, saved on the bean. */
export interface SavedRecipe {
  kind: 'start' | 'refine';
  recipe: BaristaRecipe;
  brewerId?: string;
  /** The grind only applies on this grinder. */
  grinderId?: string;
  at: string;
  dismissed?: boolean;
}

export interface BaristaAdvice {
  /** The one change to make (two at most). */
  change: string;
  why: string;
  /** What should taste different. */
  expect: string;
  /** A technique question, e.g. about puck prep (older advice, or one with no fix to offer). */
  alsoCheck?: string;
  /** A yes/no question whose "yes" means technique was the cause… */
  question?: string;
  /** …and the fix to make then, instead of `change`. */
  ifYes?: string;
  answer?: 'yes' | 'no' | 'unsure';
  /** Something else this coffee could do. */
  idea?: string;
  checks?: BaristaChecks;
  next: NextSettings;
  /** Why each next setting, e.g. grind: "a step finer: it ran fast at 17 s". */
  reasons?: Reasons;
  at: string;
  cost?: number;
  /** Hidden from the new brew form's reminder (still shown on the brew's own page). */
  dismissed?: boolean;
}

export interface Tasting {
  /** Tier 1: 0.5–5 in half steps. */
  stars?: number;
  /** Tier 1: why it missed five stars (or that the brew itself was spot on). */
  bottleneck?: Bottleneck;
  /** Tier 2: food-anchored taste profile, 1–5, drawn as a radar. */
  aroma?: number;
  acidity?: number;
  sweetness?: number;
  body?: number;
  bitterness?: number;
  /** Tier 3: flavours confirmed in this cup. */
  notes: string[];
}

export interface DrinkIngredient {
  id: string;
  item: string;
  /** Free text so "120 ml", "15 g" and "2 cubes" all work. */
  amount?: string;
}

export interface DrinkAssembly {
  name?: string;
  ingredients: DrinkIngredient[];
  notes?: string;
  /** The saved recipe this came from, if any. */
  recipeId?: string;
  /** The drinks menu entry this came from, if any. */
  menuId?: string;
  /** Which milk, e.g. "Oat". */
  milk?: string;
  /** How the steamed milk came out. */
  milkTexture?: 'thin' | 'silky' | 'foamy' | 'bubbly';
}

export interface DrinkRecipe {
  id: string;
  name: string;
  ingredients: DrinkIngredient[];
  notes?: string;
  favourite: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The bean as a café describes it. Every field is optional. */
export interface CafeBean {
  roaster?: string;
  name?: string;
  originCountry?: string;
  process?: string;
  roasterNotes?: string[];
}

/** A coffee tasted while out: no recipe, no stock, just where, what and how it tasted. */
export interface CafeTasting {
  id: string;
  cafe: string;
  /** Captured with "use my location", for a map link. */
  place?: { lat: number; lng: number };
  method: MethodKind;
  /** "Flat white", "Batch brew"… */
  drink?: string;
  bean?: CafeBean;
  /** Set when the bean was picked from, or saved to, your beans. */
  beanId?: string;
  price?: number;
  tasting?: Tasting;
  notes?: string;
  tastedAt: string;
  createdAt: string;
  updatedAt: string;
}

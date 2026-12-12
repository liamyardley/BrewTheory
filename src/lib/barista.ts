// bArIsta's connection to OpenRouter (docs/BARISTA_PLAN.md section 2).
//
// The key is pasted into Settings on each device and kept in this browser's
// storage only. It is never in the code, the repo, the export file or the
// Drive backup (those only contain the database tables), and it is only ever
// sent to OpenRouter.

const KEY = 'brewlab:openrouter-key';
export const OPENROUTER = 'https://openrouter.ai/api/v1';
export const MODEL = 'google/gemma-4-26b-a4b-it';

export const getKey = (): string | null => {
  try { return localStorage.getItem(KEY); } catch { return null; }
};

export const setKey = (key: string) => {
  try { localStorage.setItem(KEY, key.trim()); } catch { /* private mode */ }
};

export const clearKey = () => {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
};

/** "sk-or-…a1b2": enough to recognise a key without showing it. */
export const maskKey = (key: string) => (key.length > 10 ? `${key.slice(0, 6)}…${key.slice(-4)}` : '••••');

/** A quick sanity check before saving, so a half-pasted key is caught early. */
export const looksLikeKey = (key: string) => /^sk-or-[A-Za-z0-9_-]{20,}$/.test(key.trim());

// ---- What bArIsta has cost, by month (on this device) ----------------------------

export type AiJob = 'scan' | 'lookup' | 'recipe' | 'refine' | 'dialin' | 'idea' | 'other';
export const JOB_LABELS: Record<AiJob, string> = {
  scan: 'bag scans', lookup: 'website look-ups', recipe: 'starting recipes', refine: 'refined settings', dialin: 'dial-in help', idea: 'bean ideas', other: 'other',
};

export interface Tally { cost: number; count: number }
export interface MonthSpend extends Tally { jobs: Partial<Record<AiJob, Tally>> }
type SpendLog = Record<string, MonthSpend>;

const SPEND = 'brewlab:ai-spend';
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const empty = (): MonthSpend => ({ cost: 0, count: 0, jobs: {} });

export const loadSpend = (): SpendLog => {
  try { return JSON.parse(localStorage.getItem(SPEND) ?? '{}') as SpendLog; } catch { return {}; }
};

/** Add one answer's cost (OpenRouter reports it in dollars; missing counts as 0). */
export const recordSpend = (job: AiJob, cost: number | undefined, now = new Date()) => {
  const log = loadSpend();
  const k = monthKey(now);
  const m = log[k] ?? empty();
  const c = typeof cost === 'number' && Number.isFinite(cost) ? cost : 0;
  const j = m.jobs[job] ?? { cost: 0, count: 0 };
  log[k] = { cost: m.cost + c, count: m.count + 1, jobs: { ...m.jobs, [job]: { cost: j.cost + c, count: j.count + 1 } } };
  try { localStorage.setItem(SPEND, JSON.stringify(log)); } catch { /* private mode */ }
};

export const spendFor = (month: string): MonthSpend => loadSpend()[month] ?? empty();

/** The month before, as a key ("2026-11" for "2026-12"). */
export const previousMonth = (now = new Date()) => monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));

export interface KeyInfo {
  label?: string;
  /** Dollars spent with this key. */
  usage?: number;
  /** The key's credit limit in dollars, if one is set. */
  limit?: number | null;
  remaining?: number | null;
}

/** Ask OpenRouter about the key: does it work, and how much of its limit is left. */
export const checkKey = async (key: string, fetcher: typeof fetch = fetch): Promise<KeyInfo> => {
  let res: Response;
  try {
    res = await fetcher(`${OPENROUTER}/key`, { headers: { Authorization: `Bearer ${key.trim()}` } });
  } catch {
    throw new Error('Could not reach OpenRouter. Check your connection.');
  }
  if (res.status === 401 || res.status === 403) throw new Error('OpenRouter did not accept that key. Check it was copied in full.');
  if (!res.ok) throw new Error(`OpenRouter replied with an error (${res.status}). Try again in a minute.`);
  const body = (await res.json().catch(() => ({}))) as { data?: { label?: string; usage?: number; limit?: number | null; limit_remaining?: number | null } };
  const d = body.data ?? {};
  return {
    label: d.label,
    usage: d.usage,
    limit: d.limit,
    remaining: d.limit_remaining ?? (typeof d.limit === 'number' && typeof d.usage === 'number' ? d.limit - d.usage : null),
  };
};

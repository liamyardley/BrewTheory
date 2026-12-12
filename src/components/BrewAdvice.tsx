import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { answerAdvice, db, dismissAdvice, dismissBeanRecipe, saveAdvice, saveBeanRecipe } from '../lib/db';
import { getKey } from '../lib/barista';
import { adviceReminder, canAdvise, savedRecipeFor, dialIn, refineRecipe, startingRecipe, type AdviceInput, type Planned, type StartingRecipe } from '../lib/advice';
import { effectiveAdvice } from '../lib/brewFacts';
import { formatGrind } from '../lib/grind';
import { formatDuration, relativeDay } from '../lib/util';
import { Icon } from './Icon';
import { AiError } from '../lib/scan';
import { supportMail } from '../config';
import type { BaristaAdvice, BaristaChecks, Brew, Grinder, MethodKind, NextSettings, ReasonKey, Reasons } from '../lib/types';
import { METHODS } from '../lib/profiles';

/** Everything bArIsta needs to know, loaded once. */
const useAdviceData = () =>
  useLiveQuery(async () => {
    const [beans, brews, brewers, grinders, profiles] = await Promise.all([
      db.beans.toArray(), db.brews.toArray(), db.brewers.toArray(), db.grinders.toArray(), db.profiles.toArray(),
    ]);
    return { beans, brews, brewers, grinders, profiles };
  }, []);

export const message = (e: unknown) => (e instanceof AiError || e instanceof Error ? e.message : 'Something went wrong. Try again.');
export const cost = (c?: number) => (c ? <span className="muted num"> · cost {c < 0.001 ? 'under $0.001' : `$${c.toFixed(3)}`}</span> : null);

/** "18g → 40g (1:2.2) · grind 3.2 · 94°C" for whatever is set. */
export const describeSettings = (s: NextSettings & { timeS?: number }, grinder?: Grinder) =>
  [
    s.doseG !== undefined && s.outG !== undefined ? `${s.doseG}g → ${s.outG}g (1:${(s.outG / s.doseG).toFixed(1)})` : s.doseG !== undefined ? `${s.doseG}g` : null,
    s.grindSetting !== undefined ? `grind ${formatGrind(grinder?.scale, s.grindSetting)}` : null,
    s.waterTempC !== undefined ? `${s.waterTempC}°C` : null,
    s.timeS ? `about ${formatDuration(s.timeS)}` : null,
  ].filter(Boolean).join(' · ');

/** One line per setting bArIsta explained: "Grind 3.2 · 0.2 finer than last time: it ran fast at 17 s". */
const ReasonList = ({ s, reasons, grinder, profile, method }: {
  s: NextSettings & { timeS?: number }; reasons?: Reasons; grinder?: Grinder; profile?: string; method: MethodKind;
}) => {
  if (!reasons) return null;
  const outLabel = METHODS[method].outLabel;
  const rows: [ReasonKey, string | null][] = [
    ['dose', s.doseG !== undefined ? `Dose ${s.doseG} g` : 'Dose'],
    ['out', s.outG !== undefined ? `${outLabel} ${s.outG} g` : outLabel],
    ['grind', s.grindSetting !== undefined ? `Grind ${formatGrind(grinder?.scale, s.grindSetting)}` : 'Grind'],
    ['temp', s.waterTempC !== undefined ? `${s.waterTempC} °C` : 'Temperature'],
    ['time', s.timeS ? `About ${formatDuration(s.timeS)}` : 'Time'],
    ['profile', profile ? `Profile “${profile}”` : 'Profile'],
  ];
  const shown = rows.filter(([k]) => reasons[k]);
  if (!shown.length) return null;
  return (
    <ul className="reason-list">
      {shown.map(([k, label]) => (
        <li key={k} className="small"><span className="strong">{label}</span> · {reasons[k]}</li>
      ))}
    </ul>
  );
};

/** Lets someone flag a bad or inappropriate AI answer by email (Google Play's AI content policy). */
export const ReportAnswer = ({ what, text }: { what: string; text: string }) => {
  const href = supportMail(`BrewTheory: report a bArIsta answer (${what})`, `What was wrong with it?\n\n\n— The answer —\n${text}\n\n— BrewTheory ${__APP_VERSION__}`);
  return href ? <a href={href} className="tiny muted">Report this answer</a> : null;
};

const Thinking = () => <div className="small muted" role="status">bArIsta is looking at your brews…</div>;

// ---- Parts every answer shares ---------------------------------------------------

/** Something else this coffee could do, set apart from the settings. */
const Idea = ({ text }: { text?: string }) =>
  text ? <div className="small barista-idea"><span className="pastel" aria-hidden="true">✨</span> <span className="strong">Worth a try:</span> {text}</div> : null;

const CHECK_LABELS: [keyof BaristaChecks, string][] = [
  ['bean', 'This bean'], ['recipe', 'The usual recipe'], ['method', 'Your other brews'], ['history', 'What you’ve tried'],
  ['gap', 'What’s missing for 5/5'], ['decision', 'So'],
];
/** bArIsta's working, folded away: shows whether a bad answer came from the data or the reasoning. */
const HowIGotHere = ({ checks }: { checks?: BaristaChecks }) => {
  const shown = CHECK_LABELS.filter(([k]) => checks?.[k]);
  if (!shown.length) return null;
  return (
    <details className="small how-got-here">
      <summary className="muted">How I got here</summary>
      <ul className="reason-list">
        {shown.map(([k, label]) => <li key={k}><span className="strong">{label}:</span> {checks![k]}</li>)}
      </ul>
    </details>
  );
};

const checksText = (c?: BaristaChecks) => CHECK_LABELS.filter(([k]) => c?.[k]).map(([k, label]) => `${label}: ${c![k]}`);

const ANSWERS: { value: NonNullable<BaristaAdvice['answer']>; label: string }[] = [
  { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'unsure', label: 'Not sure' },
];

/** Dial-in advice as it stands: the change (which a "yes" replaces), why, and the question itself. */
const AdviceText = ({ brew, grinder }: { brew: Brew; grinder?: Grinder }) => {
  const a = brew.advice!;
  const now = effectiveAdvice(brew)!;
  return (
    <>
      <div className="stack" style={{ gap: 6 }} aria-live="polite">
        <div className="small"><span className="tip-who">bArIsta</span> <span className="strong">{now.change}</span></div>
        {now.why && <div className="small">{now.why}</div>}
        {!now.techniqueOnly && a.expect && <div className="small"><span className="muted">Expect:</span> {a.expect}</div>}
        {!now.techniqueOnly && <ReasonList s={a.next} reasons={a.reasons} grinder={grinder} method={brew.method} />}
      </div>
      {a.alsoCheck && <div className="small"><span className="muted">Also check:</span> {a.alsoCheck}</div>}
      {a.question && (
        <div className="barista-question">
          <div className="small" id={`ask-${brew.id}`}><span className="muted">One question:</span> {a.question}</div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }} role="group" aria-labelledby={`ask-${brew.id}`}>
            {ANSWERS.map((x) => (
              <button key={x.value} type="button" className={`chip${a.answer === x.value ? ' on' : ''}`} aria-pressed={a.answer === x.value}
                onClick={() => void answerAdvice(brew.id, x.value)}>{x.label}</button>
            ))}
          </div>
          {a.answer === 'no' && <div className="tiny muted">Then it’s likely the settings, so go with the change above.</div>}
          {a.answer === 'unsure' && <div className="tiny muted">Go with the change above, and look out for this next time.</div>}
        </div>
      )}
      <Idea text={a.idea} />
      <HowIGotHere checks={a.checks} />
    </>
  );
};

// ---- Before brewing ------------------------------------------------------------

/**
 * bArIsta on the new brew form: a starting recipe from scratch, or a refine of
 * what's already entered. "Use this" fills the form.
 */
export const StartingRecipeCard = ({ method, beanId, brewerId, grinderId, planned, onUse }: {
  method: MethodKind; beanId?: string; brewerId?: string; grinderId?: string;
  /** What's on the form now, for "Refine my settings". */
  planned: Planned;
  onUse: (r: StartingRecipe) => void;
}) => {
  const data = useAdviceData();
  const [busy, setBusy] = useState<'start' | 'refine' | null>(null);
  const [error, setError] = useState('');
  const key = getKey();
  if (!data || !beanId) return null;
  const bean = data.beans.find((b) => b.id === beanId);
  if (!bean) return null;
  // The answer lives on the bean, so it's there next time too and never paid for twice.
  const saved = savedRecipeFor(bean, method, data.brews);
  if (!key && !saved) return null;
  const grinder = data.grinders.find((g) => g.id === grinderId);
  const input: AdviceInput = { method, bean, brewer: data.brewers.find((b) => b.id === brewerId), grinder, brews: data.brews, brewers: data.brewers, profiles: data.profiles, profileName: planned.profileName };
  const canRefine = !!planned.doseG && !!planned.outG;

  const ask = async (kind: 'start' | 'refine') => {
    if (!key) return;
    setError('');
    setBusy(kind);
    try {
      const recipe = kind === 'start' ? await startingRecipe(key, input, data.grinders) : await refineRecipe(key, input, planned, data.grinders);
      await saveBeanRecipe(beanId, method, { kind, recipe, brewerId, grinderId, at: new Date().toISOString() });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const r = saved?.recipe;
  const savedGrinder = data.grinders.find((g) => g.id === saved?.grinderId);
  const grindHere = !saved?.grinderId || saved.grinderId === grinderId;
  const savedBrewer = saved?.brewerId && saved.brewerId !== brewerId ? data.brewers.find((b) => b.id === saved.brewerId) : undefined;
  const label = saved?.kind === 'refine' ? 'Refined settings' : 'Starting recipe';
  return (
    <div className="scan-card">
      {!r && !busy && key && brewerId && (
        <div className="barista-buttons">
          <button type="button" className="btn barista-btn" onClick={() => ask('start')} aria-label="Ask bArIsta for a starting recipe"><span className="pastel" aria-hidden="true">✨</span> Starting recipe</button>
          <button type="button" className="btn barista-btn" onClick={() => ask('refine')} disabled={!canRefine}
            aria-label={canRefine ? 'Ask bArIsta to refine the settings you’ve entered' : 'Refine settings: add a dose and yield first'}><span className="pastel" aria-hidden="true">🔧</span> Refine settings</button>
        </div>
      )}
      {busy && <Thinking />}
      {error && <div className="error-text small" style={{ marginTop: 6 }}>{error}</div>}
      {r && saved && !busy && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="tiny muted">
            <span className="tip-mark themed" aria-hidden="true">{saved.kind === 'refine' ? '🔧' : '✨'}</span> {label} · saved {relativeDay(saved.at)}
            {savedBrewer && <> · for the {savedBrewer.name}</>}
          </div>
          <div className="small"><span className="tip-who">bArIsta</span> <span className="strong">{describeSettings(r, savedGrinder ?? grinder)}</span>{r.profile && <> · profile “{r.profile}”</>}</div>
          {r.why && <div className="small">{r.why}</div>}
          <ReasonList s={r} reasons={r.reasons} grinder={savedGrinder ?? grinder} profile={r.profile} method={method} />
          {r.technique && <div className="small"><span className="muted">Technique:</span> {r.technique}</div>}
          <Idea text={r.idea} />
          <HowIGotHere checks={r.checks} />
          {!grindHere && r.grindSetting !== undefined && (
            <div className="tiny muted">The grind was for the {savedGrinder?.name ?? 'grinder chosen then'}, so it isn’t applied here.</div>
          )}
          <div className="row tiny" style={{ gap: 10 }}>
            {r.cost ? <span>{cost(r.cost)}</span> : null}
            <ReportAnswer what={saved.kind === 'refine' ? 'refined settings' : 'starting recipe'} text={[describeSettings(r, savedGrinder ?? grinder), r.why, ...Object.entries(r.reasons ?? {}).map(([k, v]) => `${k}: ${v}`), r.technique, r.idea, ...checksText(r.checks)].filter(Boolean).join('\n')} />
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn primary sm" onClick={() => onUse(grindHere ? r : { ...r, grindSetting: undefined })}>Use this</button>
            <button type="button" className="btn ghost sm" onClick={() => void dismissBeanRecipe(beanId, method)}
              title="Hide it and ask again if you like (it stays saved on the bean)">Dismiss</button>
          </div>
        </div>
      )}
    </div>
  );
};

/** Which suggested settings would change the form (grind only on the same grinder). */
export const adviceToApply = (next: NextSettings, current: NextSettings, sameGrinder: boolean): NextSettings => {
  const out: NextSettings = {};
  for (const k of ['doseG', 'outG', 'grindSetting', 'waterTempC'] as const) {
    if (next[k] === undefined || next[k] === current[k]) continue;
    if (k === 'grindSetting' && !sameGrinder) continue;
    out[k] = next[k];
  }
  return out;
};

/** "Yield 40 g · grind 3.2": each setting that would change, named. */
export const changeList = (n: NextSettings, method: MethodKind, grinder?: Grinder) =>
  [
    n.doseG !== undefined ? `dose ${n.doseG} g` : null,
    n.outG !== undefined ? `${METHODS[method].outLabel.toLowerCase()} ${n.outG} g` : null,
    n.grindSetting !== undefined ? `grind ${formatGrind(grinder?.scale, n.grindSetting)}` : null,
    n.waterTempC !== undefined ? `${n.waterTempC} °C` : null,
  ].filter(Boolean).join(' · ');

/**
 * bArIsta's saved dial-in advice, shown on the new brew form while you set
 * up: from the brew you're repeating, or your last brew of this bean.
 */
export const AdviceOnForm = ({ beanId, method, sourceId, current, grinderId, onApply }: {
  beanId?: string; method: MethodKind; sourceId?: string; current: NextSettings; grinderId?: string; onApply: (n: NextSettings) => void;
}) => {
  const found = useLiveQuery(async () => {
    if (!beanId) return null;
    const brews = await db.brews.where('beanId').equals(beanId).filter((b) => b.method === method).toArray();
    return adviceReminder(brews, sourceId);
  }, [beanId, method, sourceId]);
  const grinders = useLiveQuery(() => db.grinders.toArray(), []);
  if (!found) return null;
  const { brew, since } = found;
  const a = effectiveAdvice(brew)!;
  const grinder = grinders?.find((g) => g.id === brew.grinderId);
  const sameGrinder = !!grinderId && grinderId === brew.grinderId;
  const todo = adviceToApply(a.next, current, sameGrinder);
  const pending = Object.keys(todo).length > 0;
  const when = `from your brew ${relativeDay(brew.brewedAt)}${since ? ` · ${since} brew${since === 1 ? '' : 's'} since` : ''}`;

  return (
    <div className="scan-card">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="tiny muted" style={{ flex: 1 }}><span className="tip-mark themed" aria-hidden="true">📌</span> Reminder {when}</div>
        <button type="button" className="icon-btn sm" aria-label="Dismiss this reminder" title="Dismiss (the advice stays on that brew)"
          onClick={() => void dismissAdvice(brew.id)} style={{ marginTop: -6 }}><Icon name="x" size={16} /></button>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <AdviceText brew={brew} grinder={grinder} />
        {pending ? (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn primary sm" onClick={() => onApply(todo)}>Use these settings</button>
            <span className="tiny muted">{changeList(todo, brew.method, grinder)}</span>
          </div>
        ) : (
          <div className="tiny muted">✓ The settings below follow this advice. Adjust them as you like.</div>
        )}
        {!sameGrinder && a.next.grindSetting !== undefined && (
          <div className="tiny muted">The suggested grind was for the {grinder?.name ?? 'grinder used then'}, so it isn’t applied here.</div>
        )}
      </div>
    </div>
  );
};

// ---- After tasting --------------------------------------------------------------

/** The settings to carry into "Brew again with this". */
export const brewAgainUrl = (brew: Brew, next: NextSettings) => {
  const q = new URLSearchParams({ from: brew.id });
  if (next.doseG !== undefined) q.set('dose', String(next.doseG));
  if (next.outG !== undefined) q.set('out', String(next.outG));
  if (next.grindSetting !== undefined) q.set('grind', String(next.grindSetting));
  if (next.waterTempC !== undefined) q.set('temp', String(next.waterTempC));
  return `/brew/form?${q.toString()}`;
};

/** "What should I change?" on a brew's page; the answer is kept with the brew. */
export const DialInCard = ({ brew }: { brew: Brew }) => {
  const data = useAdviceData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = getKey();
  const a = brew.advice;
  const now = effectiveAdvice(brew);
  if (!data) return null;
  const grinder = data.grinders.find((g) => g.id === brew.grinderId);

  if (!a && !canAdvise(brew)) {
    return key ? <div className="small muted">Rate it above and bArIsta can suggest what to change next time.</div> : null;
  }
  if (!a && !key) {
    return <div className="small muted">bArIsta can suggest what to change next time. <Link to="/help/ai">Set up bArIsta’s AI</Link>.</div>;
  }

  const ask = async () => {
    const bean = data.beans.find((b) => b.id === brew.beanId);
    if (!bean || !key) return;
    setError('');
    setBusy(true);
    try {
      const advice = await dialIn(key, brew, {
        method: brew.method, bean, brewer: data.brewers.find((b) => b.id === brew.brewerId), grinder,
        brews: data.brews, brewers: data.brewers, profiles: data.profiles, now: new Date(brew.brewedAt),
      }, data.grinders);
      await saveAdvice(brew.id, advice);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scan-card">
      {busy ? <Thinking /> : a && now ? (
        <div className="stack" style={{ gap: 6 }}>
          <AdviceText brew={brew} grinder={grinder} />
          {Object.keys(now.next).length > 0 && <div className="small num muted">Next: {describeSettings(now.next, grinder)}{cost(a.cost)}</div>}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Link to={brewAgainUrl(brew, now.next)} className="btn primary sm">Brew again with this</Link>
            {key && <button type="button" className="btn ghost sm" onClick={ask}>Ask again</button>}
          </div>
          <ReportAnswer what="dial-in help" text={[a.change, a.why, a.expect, a.alsoCheck, a.question, a.ifYes, a.idea, ...checksText(a.checks), ...Object.entries(a.reasons ?? {}).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join('\n')} />
        </div>
      ) : (
        <button type="button" className="btn soft sm" onClick={ask}>✨ What should I change next time?</button>
      )}
      {error && <div className="error-text small" style={{ marginTop: 6 }}>{error}</div>}
    </div>
  );
};

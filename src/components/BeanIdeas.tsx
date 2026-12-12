import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, saveBeanIdea, saveDrinkRecipe } from '../lib/db';
import { getKey } from '../lib/barista';
import { CUPBOARD, LEVELS, askIdea, ideaDrink, usualGrinder } from '../lib/ideas';
import { cautionFor, menuDrink } from '../lib/drinkMenu';
import { canAdvise } from '../lib/advice';
import { relativeDay } from '../lib/util';
import { ReportAnswer, cost, describeSettings, message } from './BrewAdvice';
import { Icon } from './Icon';
import { useToast } from './ui';
import type { Bean, BeanIdea, Brew, IdeaLevel } from '../lib/types';

const CUPBOARD_KEY = 'brewlab:cupboard';
const loadCupboard = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(CUPBOARD_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
};

/** Where bArIsta's dial-in help and its question live, as nobody finds them otherwise. */
const LastBrewLink = ({ brew }: { brew: Brew }) => {
  const a = brew.advice;
  const label = a?.question && !a.answer ? 'bArIsta has a question about your last brew'
    : a ? 'See bArIsta’s advice on your last brew'
      : canAdvise(brew) ? 'Dial in your last brew' : 'Rate your last brew to dial it in';
  return (
    <Link to={`/brews/${brew.id}`} className="barista-link small">
      <span className="pastel" aria-hidden="true">🎯</span>
      <span style={{ flex: 1 }}>{label} <span className="muted">· {relativeDay(brew.brewedAt)}</span></span>
      <Icon name="chev" size={16} />
    </Link>
  );
};

/** One idea: what to make, the coffee's settings, and how to build the drink. */
const IdeaCard = ({ bean, idea, onAgain, busy }: { bean: Bean; idea: BeanIdea; onAgain: () => void; busy: boolean }) => {
  const toast = useToast();
  const brewer = useLiveQuery(() => db.brewers.get(idea.brewerId), [idea.brewerId]);
  const grinder = useLiveQuery(async () => (idea.grinderId ? await db.grinders.get(idea.grinderId) : undefined), [idea.grinderId]);
  const savedDrink = useLiveQuery(async () => (idea.drinkId ? !!(await db.drinks.get(idea.drinkId)) : false), [idea.drinkId]);
  const menu = menuDrink(idea.menuId);
  const drink = ideaDrink(idea);
  const steps = menu?.steps ?? idea.steps ?? [];
  const caution = menu && cautionFor(menu, brewer);
  const r = idea.recipe;

  const keep = async () => {
    if (!drink) return;
    const id = await saveDrinkRecipe({ name: idea.title, ingredients: drink.ingredients, notes: drink.notes, favourite: false });
    await saveBeanIdea(bean.id, { ...idea, drinkId: id });
    toast('Saved to your drinks');
  };

  return (
    <div className="idea-card" aria-live="polite">
      <div className="strong">{idea.title}</div>
      <div className="small num muted">{[brewer?.name, describeSettings(r, grinder)].filter(Boolean).join(' · ')}{r.profile && <> · “{r.profile}”</>}</div>
      {r.why && <div className="small">{r.why}</div>}
      {drink && drink.ingredients.length > 0 && (
        <div className="small"><span className="muted">You’ll need:</span> {drink.ingredients.map((i) => (i.amount ? `${i.item} (${i.amount})` : i.item)).join(', ')}</div>
      )}
      {r.technique && <div className="small"><span className="muted">Technique:</span> {r.technique}</div>}
      {steps.length > 0 && <ol className="small idea-steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
      {idea.twist && <div className="small"><span className="strong">Twist:</span> {idea.twist}</div>}
      {caution && <div className="tiny muted">⚠️ {caution}</div>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Link to={`/brew/form?method=${idea.method}&bean=${bean.id}&idea=${idea.level}`} className="btn primary sm">Brew this</Link>
        {idea.level === 3 && (savedDrink ? <span className="tiny muted">✓ In your drinks</span> : <button type="button" className="btn sm" onClick={() => void keep()}>Save to my drinks</button>)}
        <button type="button" className="btn ghost sm" onClick={onAgain} disabled={busy || !getKey()}>Another idea</button>
      </div>
      <div className="row tiny" style={{ gap: 10 }}>
        <span className="muted">{relativeDay(idea.at)}{cost(r.cost)}</span>
        <ReportAnswer what="bean idea" text={[idea.title, describeSettings(r, grinder), r.why, r.technique, idea.twist, ...(drink?.ingredients ?? []).map((i) => `${i.amount ?? ''} ${i.item}`), ...steps].filter(Boolean).join('\n')} />
      </div>
    </div>
  );
};

/** "What should I do with this bean?" on the bean's page, with the creativity slider. */
export const BeanIdeas = ({ bean, lastBrew }: { bean: Bean; lastBrew?: Brew }) => {
  const [level, setLevel] = useState<IdeaLevel>(1);
  const [cupboard, setCupboard] = useState(loadCupboard);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = getKey();
  const idea = bean.ideas?.[level];
  const now = LEVELS.find((l) => l.value === level)!;

  const pick = (v: number) => { setLevel(v as IdeaLevel); setError(''); };
  const tick = (item: string) => {
    const next = cupboard.includes(item) ? cupboard.filter((x) => x !== item) : [...cupboard, item];
    setCupboard(next);
    try { localStorage.setItem(CUPBOARD_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };

  const ask = async () => {
    if (!key) return;
    setError('');
    setBusy(true);
    try {
      const [brewers, grinders, brews, profiles] = await Promise.all([db.brewers.toArray(), db.grinders.toArray(), db.brews.toArray(), db.profiles.toArray()]);
      const answer = await askIdea(key, level, {
        bean, brewers: brewers.filter((b) => b.isActive), grinder: usualGrinder(grinders, brews), grinders, brews, profiles, cupboard,
      }, idea?.seen ?? []);
      await saveBeanIdea(bean.id, answer);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="barista-panel bean-ideas" aria-label="bArIsta’s ideas for this bean" style={{ marginTop: 14 }}>
      <div className="barista-head"><span className="pastel" aria-hidden="true">✨</span> What should I do with this bean?</div>
      {!key && !bean.ideas ? (
        <div className="small">bArIsta can suggest the best way to brew it, a drink to make, or something completely new. <Link to="/help/ai">Set up bArIsta’s AI</Link>.</div>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          <div className="creativity">
            <input type="range" min={1} max={3} step={1} value={level} onChange={(e) => pick(Number(e.target.value))} disabled={busy}
              aria-label="How creative" aria-valuetext={`${now.label}: ${now.hint}`} />
            <div className="creativity-labels">
              {LEVELS.map((l) => (
                <button key={l.value} type="button" className={l.value === level ? 'on' : ''} onClick={() => pick(l.value)} disabled={busy} tabIndex={-1}>{l.label}</button>
              ))}
            </div>
          </div>
          {level === 3 && (
            <details className="small cupboard">
              <summary>What’s in the cupboard? <span className="muted">{cupboard.length ? `${cupboard.length} ticked` : 'optional'}</span></summary>
              <div className="tags" style={{ marginTop: 8 }}>
                {CUPBOARD.map((x) => (
                  <button key={x} type="button" className={`chip note${cupboard.includes(x) ? ' on' : ''}`} aria-pressed={cupboard.includes(x)} onClick={() => tick(x)}>{x}</button>
                ))}
              </div>
            </details>
          )}
          {busy && <div className="small muted" role="status">bArIsta is thinking about this bean…</div>}
          {!busy && idea && <IdeaCard bean={bean} idea={idea} onAgain={() => void ask()} busy={busy} />}
          {!busy && !idea && key && (
            <>
              <div className="small muted">{now.hint}.</div>
              <button type="button" className="btn primary" onClick={() => void ask()}>Get an idea</button>
            </>
          )}
          {error && <div className="error-text small">{error}</div>}
        </div>
      )}
      {lastBrew && key && <LastBrewLink brew={lastBrew} />}
    </section>
  );
};

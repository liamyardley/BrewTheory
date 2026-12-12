import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, deleteBrewer, deleteDrinkRecipe, deleteGrinder, saveBrewer, saveDrinkRecipe, saveGrinder } from '../lib/db';
import type { Brewer, PressureControl, DrinkIngredient, DrinkRecipe, Grinder, GrindGuide, GrindScale, MethodKind } from '../lib/types';
import { describeIngredients } from '../lib/tasting';
import { uid } from '../lib/util';
import { IngredientRows, sortRecipes } from '../components/Drink';
import { BREWER_TYPES, METHODS, METHOD_ORDER, brewerKinds, describeStages } from '../lib/profiles';
import { grindOptionsCount, isValidScale } from '../lib/grind';
import { Empty, Field, More, NumberInput, Page, Section, Segmented, TextInput, useToast } from '../components/ui';
import { GrindControl } from '../components/GrindControl';
import { Icon, MethodIcon } from '../components/Icon';
import { looksLikeLever } from '../lib/tips';

export const Kit = () => {
  const brewers = useLiveQuery(() => db.brewers.toArray(), []);
  const grinders = useLiveQuery(() => db.grinders.toArray(), []);
  const profiles = useLiveQuery(() => db.profiles.toArray(), []);
  const drinks = useLiveQuery(() => db.drinks.toArray(), []);
  if (!brewers || !grinders || !profiles || !drinks) return <Page title="Kit">{null}</Page>;
  const activeBrewers = brewers.filter((b) => b.isActive).sort((a, b) => METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method) || a.name.localeCompare(b.name));
  const activeGrinders = grinders.filter((g) => g.isActive).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Page title="Kit" actions={<Link to="/settings" className="icon-btn" aria-label="Settings"><Icon name="settings" /></Link>}>
      <Section title="Brewers" action={<Link to="/kit/brewer/new" className="btn soft sm"><Icon name="plus" size={16} /> Add</Link>}>
        {activeBrewers.length ? (
          <div className="list">
            {activeBrewers.map((b) => (
              <Link key={b.id} to={`/kit/brewer/${b.id}`} className="list-item">
                <span className="method-icon" style={{ width: 36, height: 36 }}><MethodIcon method={b.method} size={18} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="ellipsis">{b.name}</div>
                  <div className="small muted">{METHODS[b.method].label}</div>
                </div>
                <span className="chev"><Icon name="chev" size={18} /></span>
              </Link>
            ))}
          </div>
        ) : (
          <Empty title="No brewers yet"><p className="small">Your espresso machine, V60, Chemex, French press…</p></Empty>
        )}
      </Section>

      <Section title="Grinders" action={<Link to="/kit/grinder/new" className="btn soft sm"><Icon name="plus" size={16} /> Add</Link>}>
        {activeGrinders.length ? (
          <div className="list">
            {activeGrinders.map((g) => (
              <Link key={g.id} to={`/kit/grinder/${g.id}`} className="list-item">
                <span className="method-icon" style={{ width: 36, height: 36 }}><Icon name="grinder" size={18} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="ellipsis">{g.name}</div>
                  <div className="small muted num">{g.scale.min}–{g.scale.max} {g.scale.unit}, steps of {g.scale.step}</div>
                </div>
                <span className="chev"><Icon name="chev" size={18} /></span>
              </Link>
            ))}
          </div>
        ) : (
          <Empty title="No grinders yet"><p className="small">Each grinder keeps its own scale, so settings always make sense.</p></Empty>
        )}
      </Section>

      <Section title="Brew profiles" action={<Link to="/kit/profile/new" className="btn soft sm"><Icon name="plus" size={16} /> New</Link>}>
        <div className="stack">
          {METHOD_ORDER.map((m) => {
            const list = profiles.filter((p) => p.method === m).sort((a, b) => Number(a.builtIn) - Number(b.builtIn) || a.name.localeCompare(b.name));
            if (!list.length) return null;
            return (
              <div key={m}>
                <div className="small strong muted" style={{ margin: '6px 2px' }}>{METHODS[m].label}</div>
                <div className="list">
                  {list.map((p) => (
                    <Link key={p.id} to={`/kit/profile/${p.id}`} className="list-item">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <span className="ellipsis">{p.name}</span>
                          {p.builtIn && <span className="badge">Standard</span>}
                        </div>
                        <div className="tiny muted ellipsis">{describeStages(p.stages)}</div>
                      </div>
                      <span className="chev"><Icon name="chev" size={18} /></span>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Drink recipes" action={<div className="row" style={{ gap: 6 }}><Link to="/drinks" className="btn ghost sm">Drinks menu</Link><Link to="/kit/drink/new" className="btn soft sm"><Icon name="plus" size={16} /> New</Link></div>}>
        {drinks.length ? (
          <div className="list">
            {sortRecipes(drinks).map((d) => (
              <Link key={d.id} to={`/kit/drink/${d.id}`} className="list-item">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="ellipsis">{d.favourite && <span style={{ color: 'var(--star)' }}>★ </span>}{d.name}</div>
                  <div className="tiny muted ellipsis">{describeIngredients(d)}</div>
                </div>
                <span className="chev"><Icon name="chev" size={18} /></span>
              </Link>
            ))}
          </div>
        ) : (
          <Empty title="No drink recipes yet"><p className="small">Espresso tonic, cortado, a Cubano… Save one from any brew, or add it here.</p></Empty>
        )}
      </Section>

      {(brewers.some((b) => !b.isActive) || grinders.some((g) => !g.isActive)) && (
        <Section title="Retired">
          <div className="list">
            {brewers.filter((b) => !b.isActive).map((b) => (
              <Link key={b.id} to={`/kit/brewer/${b.id}`} className="list-item"><span className="muted">{b.name}</span></Link>
            ))}
            {grinders.filter((g) => !g.isActive).map((g) => (
              <Link key={g.id} to={`/kit/grinder/${g.id}`} className="list-item"><span className="muted">{g.name}</span></Link>
            ))}
          </div>
        </Section>
      )}
    </Page>
  );
};

/** After a quick add from the brew form, go back there with the new id. */
const returnTo = (ret: string | null, key: string, id: string) =>
  ret ? `${ret}${ret.includes('?') ? '&' : '?'}${key}=${id}` : null;

export const BrewerForm = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [existing, setExisting] = useState<Brewer | undefined>();
  const [name, setName] = useState('');
  const [method, setMethod] = useState<MethodKind | undefined>((params.get('method') as MethodKind) || undefined);
  const [productUrl, setProductUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [lever, setLever] = useState<boolean | undefined>();
  const [pressure, setPressure] = useState<PressureControl>('profile');
  const [pumpBar, setPumpBar] = useState<number | undefined>(9);
  const [worksLike, setWorksLike] = useState<string | undefined>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    db.brewers.get(id).then((b) => {
      if (!b) return navigate('/kit', { replace: true });
      setExisting(b); setName(b.name); setMethod(b.method); setProductUrl(b.productUrl ?? ''); setNotes(b.notes ?? ''); setLever(b.manualLever);
      setPressure(b.pressure ?? 'profile'); setPumpBar(b.pumpBar ?? 9); setWorksLike(b.worksLike);
    });
  }, [id, navigate]);

  // Until you tick or untick it, guess from the name.
  const leverShown = lever ?? looksLikeLever(name);

  // Only ask when the name doesn't say what it is.
  const types = name.trim() && !brewerKinds({ name }).length ? BREWER_TYPES.filter((t) => t.method === method) : [];

  const save = async () => {
    if (!name.trim()) return setError('Give it a name.');
    if (!method) return setError('Pick how it brews.');
    const newId = await saveBrewer({
      id, name: name.trim(), method, productUrl: productUrl.trim() || undefined, notes: notes.trim() || undefined, isActive: existing?.isActive ?? true,
      manualLever: method === 'espresso' ? leverShown : undefined,
      worksLike: types.some((t) => t.kind === worksLike) ? worksLike : undefined,
      pressure: method === 'espresso' && !leverShown && pressure !== 'profile' ? pressure : undefined,
      pumpBar: method === 'espresso' && !leverShown && pressure !== 'profile' ? pumpBar ?? 9 : undefined,
    });
    toast(existing ? 'Brewer updated' : 'Brewer added');
    navigate(returnTo(params.get('return'), 'brewer', newId) ?? '/kit', { replace: true });
  };

  const remove = async () => {
    if (!existing || !confirm(`Remove ${existing.name}?`)) return;
    const deleted = await deleteBrewer(existing.id);
    toast(deleted ? 'Brewer deleted' : 'Brewer retired — kept for past brews');
    navigate('/kit', { replace: true });
  };

  return (
    <Page title={existing ? 'Edit brewer' : 'New brewer'} back>
      <div className="stack" style={{ marginTop: 8, gap: 14 }}>
        <Field label="Name"><TextInput value={name} onChange={setName} placeholder="e.g. Chemex 6-cup, Flair 58" autoFocus={!existing} /></Field>
        <Field label="Brew method" hint={method ? METHODS[method].blurb : 'Decides which settings and profile stages you see.'}>
          <Segmented options={METHOD_ORDER.map((m) => ({ value: m, label: METHODS[m].label }))} value={method} onChange={(v) => v && setMethod(v)} />
        </Field>
        {types.length > 0 && (
          <Field label="Works most like" hint="Optional. Picks the preset recipes to suggest, and helps bArIsta advise on it.">
            <Segmented options={types.map((t) => ({ value: t.kind, label: t.label }))} value={worksLike} onChange={setWorksLike} allowNone />
          </Field>
        )}
        {method === 'espresso' && (
          <label className="row" style={{ cursor: 'pointer', alignItems: 'flex-start' }}>
            <input type="checkbox" checked={leverShown} onChange={(e) => setLever(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2 }} />
            <span className="small">Manual lever, no boiler <span className="muted">(Flair, Robot and similar: needs preheating, and bArIsta will remind you)</span></span>
          </label>
        )}
        {method === 'espresso' && !leverShown && (
          <div className="card stack">
            <Field label="Pressure control" hint={PRESSURE_HINTS[pressure]}>
              <Segmented options={[
                { value: 'profile', label: 'Full profile' },
                { value: 'preinfusion', label: 'Pre-infusion' },
                { value: 'fixed', label: 'Fixed' },
              ]} value={pressure} onChange={(v) => v && setPressure(v as PressureControl)} />
            </Field>
            {pressure !== 'profile' && (
              <Field label="Pump pressure" hint="What the machine brews at, often 9 bar. Some run lower, like 6 bar.">
                <NumberInput value={pumpBar} onChange={setPumpBar} suffix="bar" ariaLabel="Pump pressure in bar" />
              </Field>
            )}
          </div>
        )}
        <More title="Link & notes" open={!!(existing?.productUrl || existing?.notes)}>
          <Field label="Product page" hint="Saved now; later the app can read specs from it."><TextInput value={productUrl} onChange={setProductUrl} type="url" inputMode="url" placeholder="https://" /></Field>
          <Field label="Notes"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </More>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary big block" onClick={save}>{existing ? 'Save changes' : 'Add brewer'}</button>
        {existing && (
          <div className="row">
            {!existing.isActive && <button className="btn" onClick={() => saveBrewer({ ...existing, isActive: true }).then(() => navigate('/kit'))}>Bring back</button>}
            {existing.isActive && <button className="btn danger" onClick={remove}><Icon name="trash" size={18} /> Remove</button>}
          </div>
        )}
      </div>
    </Page>
  );
};

const PRESSURE_HINTS: Record<PressureControl, string> = {
  profile: 'You can shape the pressure through the shot (paddle or flow control, Decent and similar).',
  preinfusion: 'You can set a pre-infusion, then it brews at one fixed pressure. Brews track the pre-infusion time instead of a profile.',
  fixed: 'It brews at one fixed pressure. Brews skip the pressure profile.',
};

const UNITS = ['clicks', 'dial', 'number', 'µm', 'turns'];

export const GrinderForm = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [existing, setExisting] = useState<Grinder | undefined>();
  const [name, setName] = useState('');
  const [scale, setScale] = useState<Partial<GrindScale>>({ min: 0, max: 30, step: 1, unit: 'clicks' });
  const [preview, setPreview] = useState<number | undefined>();
  const [guides, setGuides] = useState<GrindGuide[]>([]);
  const [productUrl, setProductUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    db.grinders.get(id).then((g) => {
      if (!g) return navigate('/kit', { replace: true });
      setExisting(g); setName(g.name); setScale(g.scale); setGuides(g.guides ?? []); setProductUrl(g.productUrl ?? ''); setNotes(g.notes ?? '');
    });
  }, [id, navigate]);

  const valid = isValidScale(scale);
  const save = async () => {
    if (!name.trim()) return setError('Give it a name.');
    if (!valid) return setError('Check the scale: max above min, a step above zero, and no more than 2000 positions.');
    const newId = await saveGrinder({
      id, name: name.trim(), scale: { ...scale, unit: (scale.unit ?? '').trim() } as GrindScale,
      guides: guides.filter((g) => g.label.trim() && g.max >= g.min).map((g) => ({ ...g, label: g.label.trim() })),
      productUrl: productUrl.trim() || undefined, notes: notes.trim() || undefined, isActive: existing?.isActive ?? true,
    });
    toast(existing ? 'Grinder updated' : 'Grinder added');
    navigate(returnTo(params.get('return'), 'grinder', newId) ?? '/kit', { replace: true });
  };

  const remove = async () => {
    if (!existing || !confirm(`Remove ${existing.name}?`)) return;
    const deleted = await deleteGrinder(existing.id);
    toast(deleted ? 'Grinder deleted' : 'Grinder retired — kept for past brews');
    navigate('/kit', { replace: true });
  };

  return (
    <Page title={existing ? 'Edit grinder' : 'New grinder'} back>
      <div className="stack" style={{ marginTop: 8, gap: 14 }}>
        <Field label="Name"><TextInput value={name} onChange={setName} placeholder="e.g. Opus 2, Normcore hand grinder" autoFocus={!existing} /></Field>

        <div className="card stack">
          <div className="strong">Grind scale</div>
          <div className="hint" style={{ marginTop: -6 }}>
            Set it to match the grinder's dial. Every brew with this grinder snaps to this scale.
          </div>
          <div className="grid-3">
            <Field label="From"><NumberInput value={scale.min} onChange={(v) => setScale({ ...scale, min: v })} /></Field>
            <Field label="To"><NumberInput value={scale.max} onChange={(v) => setScale({ ...scale, max: v })} /></Field>
            <Field label="Step"><NumberInput value={scale.step} onChange={(v) => setScale({ ...scale, step: v })} /></Field>
          </div>
          <Field label="Unit">
            <Segmented options={UNITS.map((u) => ({ value: u, label: u }))} value={UNITS.includes(scale.unit ?? '') ? scale.unit : undefined} onChange={(u) => u && setScale({ ...scale, unit: u })} />
            <TextInput value={scale.unit ?? ''} onChange={(u) => setScale({ ...scale, unit: u })} placeholder="or type your own" />
          </Field>
          {valid ? (
            <>
              <div className="divider" />
              <div className="label">Preview · {grindOptionsCount(scale)} positions</div>
              <GrindControl scale={scale} value={preview} onChange={setPreview} guides={guides.filter((g) => g.label.trim())} />
            </>
          ) : (
            <div className="warn-text">Max must be above min and the step above zero.</div>
          )}
        </div>

        <More title="Grind guides" open={guides.length > 0} badge={<span className="small muted" style={{ fontWeight: 400 }}>{guides.length ? `${guides.length}` : 'optional'}</span>}>
          <div className="hint">Starting ranges per brew method. They show as a green band on the grind control.</div>
          {guides.map((g) => {
            const up = (patch: Partial<GrindGuide>) => setGuides(guides.map((x) => (x.id === g.id ? { ...x, ...patch } : x)));
            return (
              <div key={g.id} className="stack" style={{ gap: 6, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
                <div className="row" style={{ gap: 6 }}>
                  <input className="input" style={{ flex: 1 }} value={g.label} placeholder="e.g. V60" aria-label="Guide name" onChange={(e) => up({ label: e.target.value })} />
                  <select className="input" style={{ width: 'auto' }} value={g.method} aria-label="Method" onChange={(e) => up({ method: e.target.value as MethodKind })}>
                    {METHOD_ORDER.map((m) => <option key={m} value={m}>{METHODS[m].label}</option>)}
                  </select>
                  <button type="button" className="icon-btn sm" aria-label="Remove guide" onClick={() => setGuides(guides.filter((x) => x.id !== g.id))}><Icon name="x" size={18} /></button>
                </div>
                <div className="grid-2">
                  <NumberInput value={g.min} onChange={(v) => up({ min: v ?? 0 })} ariaLabel="From" placeholder="From" />
                  <NumberInput value={g.max} onChange={(v) => up({ max: v ?? 0 })} ariaLabel="To" placeholder="To" />
                </div>
              </div>
            );
          })}
          <button type="button" className="btn soft sm" style={{ alignSelf: 'flex-start' }} onClick={() => setGuides([...guides, { id: uid(), label: '', method: 'filter', min: scale.min ?? 0, max: scale.min ?? 0 }])}>
            <Icon name="plus" size={16} /> Guide
          </button>
        </More>

        <More title="Link & notes" open={!!(existing?.productUrl || existing?.notes)}>
          <Field label="Product page" hint="Saved now; later the app can read specs from it."><TextInput value={productUrl} onChange={setProductUrl} type="url" inputMode="url" placeholder="https://" /></Field>
          <Field label="Notes"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. zero point, burr swap date" /></Field>
        </More>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary big block" onClick={save}>{existing ? 'Save changes' : 'Add grinder'}</button>
        {existing && (
          <div className="row">
            {!existing.isActive && <button className="btn" onClick={() => saveGrinder({ ...existing, isActive: true }).then(() => navigate('/kit'))}>Bring back</button>}
            {existing.isActive && <button className="btn danger" onClick={remove}><Icon name="trash" size={18} /> Remove</button>}
          </div>
        )}
      </div>
    </Page>
  );
};

export const DrinkRecipeForm = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [existing, setExisting] = useState<DrinkRecipe | undefined>();
  const [name, setName] = useState('');
  const [ingredients, setIngredients] = useState<DrinkIngredient[]>([{ id: uid(), item: '' }]);
  const [notes, setNotes] = useState('');
  const [favourite, setFavourite] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    db.drinks.get(id).then((d) => {
      if (!d) return navigate('/kit', { replace: true });
      setExisting(d); setName(d.name); setIngredients(d.ingredients.length ? d.ingredients : [{ id: uid(), item: '' }]);
      setNotes(d.notes ?? ''); setFavourite(d.favourite);
    });
  }, [id, navigate]);

  const save = async () => {
    if (!name.trim()) return setError('Give the drink a name.');
    if (!ingredients.some((i) => i.item.trim())) return setError('Add at least one ingredient.');
    await saveDrinkRecipe({
      id, name: name.trim(), favourite, notes: notes.trim() || undefined,
      ingredients: ingredients.map((i) => ({ ...i, item: i.item.trim(), amount: i.amount?.trim() || undefined })),
    });
    toast(existing ? 'Drink updated' : 'Drink saved');
    navigate('/kit', { replace: true });
  };

  const remove = async () => {
    if (!existing || !confirm(`Delete the drink "${existing.name}"? Past brews keep their own copy.`)) return;
    await deleteDrinkRecipe(existing.id);
    toast('Drink deleted');
    navigate('/kit', { replace: true });
  };

  return (
    <Page title={existing ? 'Edit drink' : 'New drink'} back>
      <div className="stack" style={{ marginTop: 8, gap: 14 }}>
        <Field label="Name"><TextInput value={name} onChange={setName} placeholder="e.g. Cherry espresso tonic" autoFocus={!existing} /></Field>
        <div className="field">
          <label>Added to the coffee</label>
          <IngredientRows ingredients={ingredients} onChange={setIngredients} />
        </div>
        <Field label="How to put it together"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <label className="row" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={favourite} onChange={(e) => setFavourite(e.target.checked)} style={{ width: 20, height: 20 }} />
          <span>Favourite — show it first</span>
        </label>
        <div className="hint">The coffee itself (dose, grind, profile) lives on each brew. Use Brew again on a brew with this drink to repeat the whole thing.</div>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary big block" onClick={save}>{existing ? 'Save changes' : 'Save drink'}</button>
        {existing && <div className="row"><button className="btn danger" onClick={remove}><Icon name="trash" size={18} /> Delete</button></div>}
      </div>
    </Page>
  );
};

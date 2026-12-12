import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, lastBrewFor, recentBrews, saveBrew, saveProfile } from '../lib/db';
import type { Brew, DrinkAssembly, MethodKind, Stage, Tasting, IdeaLevel } from '../lib/types';
import { emptyTasting, hasTasting } from '../lib/tasting';
import { BUILT_IN_PROFILES, METHODS, cloneStages, describeStages, machineStages, pressureControl, profilesFor, waterSoFar } from '../lib/profiles';
import { guidesFor, snapGrind } from '../lib/grind';
import { daysOffRoast, formatRatio, nowIso, relativeDay, toLocalInput } from '../lib/util';
import { DurationInput, Field, More, NumberInput, Page, Section, useToast } from '../components/ui';
import { GrindControl } from '../components/GrindControl';
import { ProfileGraph } from '../components/ProfileGraph';
import { StageEditor } from '../components/StageEditor';
import { brewNumbers } from '../components/shared';
import { Icon } from '../components/Icon';
import { TastingEditor } from '../components/Tasting';
import { DrinkEditor, emptyDrink } from '../components/Drink';
import { drinkFromMenu, menuDrink } from '../lib/drinkMenu';
import { TipLine } from '../components/TipLine';
import { AdviceOnForm, StartingRecipeCard } from '../components/BrewAdvice';
import { ideaDrink, ideaProfile } from '../lib/ideas';

interface Draft {
  method: MethodKind;
  beanId?: string;
  brewerId?: string;
  grinderId?: string;
  grindSetting?: number;
  doseG?: number;
  outG?: number;
  waterTempC?: number;
  totalTimeS?: number;
  stages: Stage[];
  profileId?: string;
  profileName?: string;
  notes: string;
  tasting: Tasting;
  drink?: DrinkAssembly;
  brewedAt: string;
}

const DRAFT_KEY = 'brewlab:brew-draft';

const fromBrew = (b: Brew): Draft => ({
  method: b.method, beanId: b.beanId, brewerId: b.brewerId, grinderId: b.grinderId, grindSetting: b.grindSetting,
  doseG: b.doseG, outG: b.outG, waterTempC: b.waterTempC, totalTimeS: b.totalTimeS, stages: cloneStages(b.stages),
  profileId: b.profileId, profileName: b.profileName, notes: b.notes ?? '', brewedAt: b.brewedAt,
  tasting: b.tasting ? { ...b.tasting, notes: [...b.tasting.notes] } : emptyTasting(),
  drink: b.drink ? { ...b.drink, ingredients: b.drink.ingredients.map((i) => ({ ...i })) } : undefined,
});

/** Settings carried over by "use last settings" / brew again (not bean, notes, tasting or date). */
const settingsFrom = (b: Brew): Partial<Draft> => ({
  brewerId: b.brewerId, grinderId: b.grinderId, grindSetting: b.grindSetting, doseG: b.doseG, outG: b.outG,
  waterTempC: b.waterTempC, totalTimeS: b.totalTimeS, stages: cloneStages(b.stages), profileId: b.profileId, profileName: b.profileName,
  drink: b.drink ? { ...b.drink, ingredients: b.drink.ingredients.map((i) => ({ ...i })) } : undefined,
});

const freshDraft = async (method: MethodKind): Promise<Draft> => {
  const [last] = await recentBrews(1, method);
  const [anyLast] = await recentBrews(1);
  const beans = (await db.beans.toArray()).filter((b) => b.isActive).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const brewers = (await db.brewers.where('method').equals(method).toArray()).filter((b) => b.isActive);
  const grinders = (await db.grinders.toArray()).filter((g) => g.isActive);
  const d = METHODS[method].defaults;
  const pick = <T extends { id: string }>(list: T[], id?: string) => (id && list.some((x) => x.id === id) ? id : list[0]?.id);
  const brewerId = pick(brewers, last?.brewerId);
  // Start from the profile named like the brewer ("Chemex" for a Chemex), else the method's standard one.
  const words = (brewers.find((b) => b.id === brewerId)?.name ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const own = (await db.profiles.where('method').equals(method).toArray()).sort((a, b) => Number(a.builtIn) - Number(b.builtIn));
  // Your own profiles named like the brewer, then the standard one written for it.
  const brewer = brewers.find((b) => b.id === brewerId);
  const profile =
    own.find((p) => !p.builtIn && words.some((w) => p.name.toLowerCase().includes(w))) ??
    profilesFor(own.filter((p) => p.builtIn), brewer).suggested[0] ??
    own.find((p) => words.some((w) => p.name.toLowerCase().includes(w))) ??
    BUILT_IN_PROFILES.find((p) => p.method === method)!;
  const r = profile.recipe;
  return {
    method,
    beanId: pick(beans, anyLast?.beanId),
    brewerId,
    grinderId: pick(grinders, last?.grinderId ?? anyLast?.grinderId),
    doseG: r?.doseG ?? d.doseG,
    outG: r?.outG ?? d.outG,
    waterTempC: d.waterTempC !== undefined ? r?.waterTempC ?? d.waterTempC : undefined,
    stages: cloneStages(profile.stages),
    profileId: profile.id,
    profileName: profile.name,
    notes: '',
    tasting: emptyTasting(),
    brewedAt: nowIso(),
  };
};

const sameStages = (a: Stage[], b: Stage[]) =>
  a.length === b.length && a.every((s, i) => s.type === b[i].type && JSON.stringify(s.values) === JSON.stringify(b[i].values));

const ADJUSTED = ' · adjusted';

/** Name stored on the brew: the profile's name, marked if the stages were changed. */
const profileLabel = (name: string | undefined, modified: boolean) => {
  if (!name) return undefined;
  const base = name.endsWith(ADJUSTED) ? name.slice(0, -ADJUSTED.length) : name;
  return modified ? `${base}${ADJUSTED}` : base;
};

export const BrewForm = () => {
  const { id: editId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sourceId, setSourceId] = useState<string | undefined>();
  const [hiddenSuggestion, setHiddenSuggestion] = useState<string | undefined>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // ---- Load the starting point once -------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let d: Draft | undefined;
      let src: string | undefined;
      if (editId) {
        const b = await db.brews.get(editId);
        if (!b) return navigate('/brews', { replace: true });
        d = fromBrew(b);
        src = b.id;
      } else if (params.get('resume')) {
        try {
          const raw = sessionStorage.getItem(DRAFT_KEY);
          if (raw) d = JSON.parse(raw) as Draft;
        } catch { /* fall through to a fresh draft */ }
      }
      if (!d && params.get('from')) {
        const b = await db.brews.get(params.get('from')!);
        if (b) {
          d = { ...fromBrew(b), notes: '', tasting: emptyTasting(), brewedAt: nowIso() };
          src = b.id;
        }
      }
      if (!d) d = await freshDraft((params.get('method') as MethodKind) || 'espresso');
      if (!d.tasting) d = { ...d, tasting: emptyTasting() };
      for (const key of ['bean', 'brewer', 'grinder'] as const) {
        const v = params.get(key);
        if (v) d = { ...d, [`${key}Id`]: v };
      }
      // bArIsta's "Brew again with this": suggested numbers on top of the old brew.
      const n = (k: string) => { const v = Number(params.get(k)); return params.get(k) !== null && Number.isFinite(v) && v > 0 ? v : undefined; };
      const nudge = { doseG: n('dose'), outG: n('out'), grindSetting: n('grind'), waterTempC: n('temp') };
      for (const [k, v] of Object.entries(nudge)) if (v !== undefined) d = { ...d, [k]: v };
      // "Make one" from the drinks menu.
      const fromMenu = menuDrink(params.get('drink') ?? undefined);
      if (fromMenu) d = { ...d, drink: { ...drinkFromMenu(fromMenu), milk: d.drink?.milk } };
      // "Brew this" from bArIsta's ideas on the bean page.
      const idea = params.get('bean') ? (await db.beans.get(params.get('bean')!))?.ideas?.[Number(params.get('idea')) as IdeaLevel] : undefined;
      if (idea && idea.method === d.method) {
        const brewer = await db.brewers.get(idea.brewerId);
        const p = ideaProfile(idea, await db.profiles.toArray(), brewer);
        const r = idea.recipe;
        d = {
          ...d,
          ...(brewer ? { brewerId: brewer.id } : {}),
          ...(idea.grinderId ? { grinderId: idea.grinderId, grindSetting: r.grindSetting } : {}),
          doseG: r.doseG ?? d.doseG, outG: r.outG ?? d.outG, waterTempC: r.waterTempC ?? d.waterTempC,
          ...(p ? { profileId: p.id, profileName: p.name, stages: cloneStages(p.stages) } : {}),
          drink: ideaDrink(idea),
        };
      }
      if (!cancelled) {
        setDraft(d);
        setSourceId(src);
      }
    })();
    return () => { cancelled = true; };
    // Only on first mount: later URL changes are our own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep a copy so a quick "add bean/brewer/grinder" detour can come back to it.
  useEffect(() => {
    if (draft && !editId) {
      try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* private mode */ }
    }
  }, [draft, editId]);

  const method = draft?.method ?? 'espresso';
  const meta = METHODS[method];
  const beans = useLiveQuery(() => db.beans.toArray(), []);
  const brewers = useLiveQuery(() => db.brewers.where('method').equals(method).toArray(), [method]);
  const grinders = useLiveQuery(() => db.grinders.toArray(), []);
  const profiles = useLiveQuery(() => db.profiles.where('method').equals(method).toArray(), [method]);
  const lastForBean = useLiveQuery(
    async () => (draft?.beanId ? (await lastBrewFor(draft.beanId, method)) ?? null : null),
    [draft?.beanId, method],
  );

  const bean = beans?.find((b) => b.id === draft?.beanId);
  const grinder = grinders?.find((g) => g.id === draft?.grinderId);
  const baseProfile = profiles?.find((p) => p.id === draft?.profileId);
  const modified = !!baseProfile && !!draft && !sameStages(baseProfile.stages, draft.stages);
  const brewerNow = brewers?.find((b) => b.id === draft?.brewerId);
  const control = pressureControl(brewerNow);
  const pumpBar = brewerNow?.pumpBar ?? 9;
  const listed = useMemo(() => profilesFor(profiles ?? [], brewerNow), [profiles, brewerNow]);
  // Machines without full pressure control: the stages are what the machine does.
  const machinePi = draft?.stages.some((s) => s.id === 'machine-hold')
    ? draft.stages.find((s) => s.id === 'machine-pi')?.values.seconds ?? 0
    : 5;
  useEffect(() => {
    if (!draft || control === 'profile') return;
    const pi = control === 'preinfusion' ? machinePi : 0;
    const stages = machineStages(pumpBar, pi, draft.totalTimeS ?? 28);
    const name = pi ? `Pre-infuse ${pi}s → ${pumpBar} bar` : `Fixed ${pumpBar} bar`;
    const same = JSON.stringify(stages.map((s) => [s.id, s.values])) === JSON.stringify(draft.stages.map((s) => [s.id, s.values]));
    if (!same || draft.profileName !== name) setDraft({ ...draft, stages, profileId: undefined, profileName: name });
  }, [draft, control, pumpBar, machinePi]);

  if (!draft || !beans || !brewers || !grinders || !profiles) return <Page title="Brew" back>{null}</Page>;

  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const activeBeans = beans.filter((b) => b.isActive || b.id === draft.beanId);
  const activeBrewers = brewers.filter((b) => b.isActive || b.id === draft.brewerId);
  const activeGrinders = grinders.filter((g) => g.isActive || g.id === draft.grinderId);
  const resumeUrl = encodeURIComponent('/brew/form?resume=1');

  const suggestion =
    !editId && lastForBean && lastForBean.id !== sourceId && lastForBean.id !== hiddenSuggestion ? lastForBean : undefined;

  const applyLast = (b: Brew) => {
    const s = settingsFrom(b);
    if (s.brewerId && !activeBrewers.some((x) => x.id === s.brewerId)) delete s.brewerId;
    set(s);
    setSourceId(b.id);
  };

  const ratio = formatRatio(draft.doseG, draft.outG);
  const profileWater = method === 'filter' ? waterSoFar(draft.stages) : 0;

  const saveAsProfile = async () => {
    const name = prompt('Name this profile', baseProfile && !baseProfile.builtIn ? baseProfile.name : `My ${meta.label.toLowerCase()}`);
    if (!name?.trim()) return;
    const id = await saveProfile({ name: name.trim(), method, stages: cloneStages(draft.stages) });
    set({ profileId: id, profileName: name.trim() });
    toast('Profile saved');
  };

  const save = async () => {
    setError('');
    if (!draft.beanId) return setError('Pick a bean.');
    if (!draft.brewerId) return setError('Pick a brewer.');
    if (!draft.doseG || draft.doseG <= 0) return setError('Add the dose.');
    if (!draft.outG || draft.outG <= 0) return setError(`Add the ${meta.outLabel.toLowerCase()}.`);
    setSaving(true);
    try {
      const id = await saveBrew({
        id: editId,
        method,
        beanId: draft.beanId,
        brewerId: draft.brewerId,
        grinderId: draft.grinderId,
        grindSetting: draft.grinderId ? draft.grindSetting : undefined,
        doseG: draft.doseG,
        outG: draft.outG,
        waterTempC: meta.defaults.waterTempC === undefined ? undefined : draft.waterTempC,
        totalTimeS: draft.totalTimeS,
        stages: draft.stages,
        profileId: draft.profileId,
        profileName: profileLabel(draft.profileName, modified),
        notes: draft.notes.trim() || undefined,
        tasting: draft.tasting,
        drink: draft.drink,
        brewedAt: draft.brewedAt,
      });
      try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      toast(editId ? 'Brew updated' : 'Brew logged');
      navigate(`/brews/${id}`, { replace: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page title={editId ? 'Edit brew' : meta.label} back>
      {suggestion && (
        <div className="banner" style={{ marginTop: 6, alignItems: 'flex-start' }}>
          <Icon name="repeat" size={20} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="small strong">Last time with this bean · {relativeDay(suggestion.brewedAt)}</div>
            <div className="small num ellipsis">{brewNumbers(suggestion, grinders.find((g) => g.id === suggestion.grinderId))}</div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn primary sm" onClick={() => applyLast(suggestion)}>Use these settings</button>
              <button className="btn ghost sm" onClick={() => setHiddenSuggestion(suggestion.id)}>Dismiss</button>
            </div>
          </div>
        </div>
      )}

      {/* ---- What --------------------------------------------------------- */}
      <div className="stack" style={{ marginTop: 12, gap: 14 }}>
        <Field
          label="Bean"
          hint={bean ? [
            `${Math.max(0, Math.round(bean.remainingWeightG))}g left`,
            daysOffRoast(bean.roastDate) !== null ? `${daysOffRoast(bean.roastDate, draft.brewedAt)} days off roast` : null,
          ].filter(Boolean).join(' · ') : undefined}
        >
          {activeBeans.length ? (
            <select className="input" value={draft.beanId ?? ''} onChange={(e) => { set({ beanId: e.target.value || undefined }); setHiddenSuggestion(undefined); }}>
              <option value="">Choose a bean…</option>
              {activeBeans.map((b) => <option key={b.id} value={b.id}>{b.name} — {b.roaster}</option>)}
            </select>
          ) : (
            <Link className="btn soft block" to={`/beans/new?return=${resumeUrl}`}><Icon name="plus" size={18} /> Add a bean</Link>
          )}
        </Field>

        <Field label="Brewer">
          {activeBrewers.length ? (
            <select className="input" value={draft.brewerId ?? ''} onChange={(e) => set({ brewerId: e.target.value || undefined })}>
              <option value="">Choose…</option>
              {activeBrewers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          ) : (
            <Link className="btn soft block" to={`/kit/brewer/new?method=${method}&return=${resumeUrl}`}>
              <Icon name="plus" size={18} /> Add your {meta.label.toLowerCase()} brewer
            </Link>
          )}
        </Field>
        {!editId && (
        <section className="barista-panel" aria-label="bArIsta Tips">
          <div className="barista-head"><span className="pastel" aria-hidden="true">💡</span> bArIsta Tips</div>
          <TipLine beanId={draft.beanId} method={method} brewerId={draft.brewerId} grinderId={draft.grinderId} />
          <AdviceOnForm
            beanId={draft.beanId} method={method} sourceId={sourceId}
            current={{ doseG: draft.doseG, outG: draft.outG, grindSetting: draft.grindSetting, waterTempC: draft.waterTempC }}
            grinderId={draft.grinderId}
            onApply={(n) => { set(n); toast('bArIsta’s suggested settings applied'); }}
          />
          <StartingRecipeCard
            method={method} beanId={draft.beanId} brewerId={draft.brewerId} grinderId={draft.grinderId}
            planned={{
              doseG: draft.doseG, outG: draft.outG, grindSetting: draft.grinderId ? draft.grindSetting : undefined,
              waterTempC: draft.waterTempC, totalTimeS: draft.totalTimeS, profileName: draft.profileName, stages: draft.stages,
            }}
            onUse={(r) => {
              const p = r.profile ? profiles.find((x) => x.name === r.profile) : undefined;
              set({
                ...(r.doseG !== undefined ? { doseG: r.doseG } : {}),
                ...(r.outG !== undefined ? { outG: r.outG } : {}),
                ...(r.grindSetting !== undefined && draft.grinderId ? { grindSetting: r.grindSetting } : {}),
                ...(r.waterTempC !== undefined && meta.defaults.waterTempC !== undefined ? { waterTempC: r.waterTempC } : {}),
                ...(p ? { profileId: p.id, profileName: p.name, stages: cloneStages(p.stages) } : {}),
              });
              toast('bArIsta’s recipe filled in');
            }}
          />
        </section>
        )}
      </div>

      {/* ---- Grind -------------------------------------------------------- */}
      <Section title="Grind">
        <div className="card stack">
          {activeGrinders.length ? (
            <select className="input" value={draft.grinderId ?? ''} aria-label="Grinder" onChange={(e) => {
              const g = grinders.find((x) => x.id === e.target.value);
              set({ grinderId: g?.id, grindSetting: g && draft.grindSetting !== undefined ? snapGrind(g.scale, draft.grindSetting) : undefined });
            }}>
              <option value="">No grinder / pre-ground</option>
              {activeGrinders.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          ) : (
            <Link className="btn soft block" to={`/kit/grinder/new?return=${resumeUrl}`}><Icon name="plus" size={18} /> Add a grinder</Link>
          )}
          {grinder && <GrindControl scale={grinder.scale} value={draft.grindSetting} onChange={(v) => set({ grindSetting: v })} guides={guidesFor(grinder, method, brewers.find((b) => b.id === draft.brewerId)?.name)} />}
        </div>
      </Section>

      {/* ---- Numbers ------------------------------------------------------ */}
      <Section title="Recipe" action={ratio ? <span className="ratio-pill">{ratio}</span> : undefined}>
        <div className="grid-2">
          <Field label="Dose" hint={bean && draft.doseG && draft.doseG > bean.remainingWeightG ? <span className="warn-text">Only {Math.max(0, Math.round(bean.remainingWeightG))}g left</span> : undefined}>
            <NumberInput value={draft.doseG} onChange={(v) => set({ doseG: v })} suffix="g" big ariaLabel="Dose in grams" />
          </Field>
          <Field label={meta.outLabel}>
            <NumberInput value={draft.outG} onChange={(v) => set({ outG: v })} suffix="g" big ariaLabel={`${meta.outLabel} in grams`} />
          </Field>
        </div>
        <div className="grid-2" style={{ marginTop: 10 }}>
          {meta.defaults.waterTempC !== undefined && (
            <Field label="Water temp"><NumberInput value={draft.waterTempC} onChange={(v) => set({ waterTempC: v })} suffix="°C" /></Field>
          )}
          {method !== 'coldbrew' && (
            <Field label={method === 'espresso' ? 'Shot time' : 'Total time'}>
              <DurationInput value={draft.totalTimeS} onChange={(v) => set({ totalTimeS: v })} placeholder={method === 'espresso' ? 'e.g. 28' : 'e.g. 3:00'} />
            </Field>
          )}
        </div>
        {method === 'filter' && draft.outG && profileWater > 0 && Math.abs(profileWater - draft.outG) >= 5 && (
          <div className="hint" style={{ marginTop: 8 }}>The profile pours to {profileWater}g but the water says {draft.outG}g.</div>
        )}
      </Section>

      {/* ---- Profile ------------------------------------------------------ */}
      {control !== 'profile' ? (
        <Section title="Pressure">
          <div className="card stack">
            <div className="small">
              Your {brewerNow?.name} brews at a fixed {pumpBar} bar{control === 'preinfusion' ? ' after its pre-infusion' : ''}, so there’s no profile to shape.{' '}
              <Link to={`/kit/brewer/${brewerNow?.id}`}>Change</Link>
            </div>
            {control === 'preinfusion' && (
              <Field label="Pre-infusion" hint="Set it to 0 if you skipped it.">
                <NumberInput value={machinePi} onChange={(v) => set({ stages: machineStages(pumpBar, Math.max(0, Math.round(v ?? 0)), draft.totalTimeS ?? 28) })} suffix="s" ariaLabel="Pre-infusion in seconds" />
              </Field>
            )}
            <ProfileGraph method={method} stages={draft.stages} />
            <div className="small">{describeStages(draft.stages)}</div>
          </div>
        </Section>
      ) : (
      <Section title={meta.graph === 'line' ? `${meta.graphLabel} profile` : 'Steps'}>
        <div className="card stack">
          <select
            className="input"
            aria-label="Profile"
            value={draft.profileId && profiles.some((p) => p.id === draft.profileId) ? draft.profileId : ''}
            onChange={(e) => {
              const p = profiles.find((x) => x.id === e.target.value);
              if (!p) return;
              // Standard recipes come with their numbers (e.g. the phin's 20 g to 100 g).
              const r = p.recipe;
              set({
                profileId: p.id, profileName: p.name, stages: cloneStages(p.stages),
                ...(r ? { doseG: r.doseG, outG: r.outG } : {}),
                ...(r?.waterTempC && meta.defaults.waterTempC !== undefined ? { waterTempC: r.waterTempC } : {}),
              });
              if (r && (r.doseG !== draft.doseG || r.outG !== draft.outG)) toast(`${p.name}: ${r.doseG} g to ${r.outG} g`);
            }}
          >
            {!profiles.some((p) => p.id === draft.profileId) && <option value="">{draft.profileName ?? 'Custom'}</option>}
            {listed.suggested.length > 0 && (
              <optgroup label={`For your ${brewerNow?.name ?? 'brewer'}`}>
                {listed.suggested.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </optgroup>
            )}
            <optgroup label={listed.suggested.length ? 'Others' : 'Profiles'}>
              {listed.rest.map((p) => <option key={p.id} value={p.id}>{p.name}{p.builtIn ? ' (standard)' : ''}</option>)}
            </optgroup>
          </select>
          <ProfileGraph method={method} stages={draft.stages} />
          <div className="small">{describeStages(draft.stages) || <span className="muted">No stages</span>}</div>
          {modified && (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <span className="badge accent">Adjusted</span>
              <span className="spacer" />
              <button className="btn ghost sm" onClick={() => baseProfile && set({ stages: cloneStages(baseProfile.stages) })}>Reset</button>
              <button className="btn soft sm" onClick={saveAsProfile}>Save as profile</button>
            </div>
          )}
        </div>
        <div style={{ marginTop: 10 }}>
          <More title="Adjust stages">
            <StageEditor method={method} stages={draft.stages} onChange={(stages) => set({ stages })} />
          </More>
        </div>
      </Section>
      )}

      {/* ---- Drink (layer 2) ---------------------------------------------- */}
      <Section title="Drink">
        {draft.drink ? (
          <div className="card"><DrinkEditor drink={draft.drink} onChange={(drink) => set({ drink })} method={method} brewer={brewerNow} /></div>
        ) : (
          <button type="button" className="btn soft block" onClick={() => set({ drink: emptyDrink() })}>
            <Icon name="plus" size={18} /> Make it a drink (tonic, milk, syrup…)
          </button>
        )}
        {!draft.drink && (
          <div className="small" style={{ textAlign: 'center', marginTop: 8 }}><Link to="/drinks">Browse the drinks menu</Link></div>
        )}
      </Section>

      {/* ---- Taste -------------------------------------------------------- */}
      <Section title="Taste" action={<span className="small muted">{hasTasting(draft.tasting) ? '' : 'optional — or rate it after'}</span>}>
        <div className="card">
          <TastingEditor tasting={draft.tasting} onChange={(tasting) => set({ tasting })} bean={bean} openDetail={!!editId} />
        </div>
      </Section>

      {/* ---- Notes -------------------------------------------------------- */}
      <Section title="Notes">
        <div className="stack">
          <textarea className="input" placeholder="Anything worth remembering" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
          <More title="Date & time" badge={<span className="small muted" style={{ fontWeight: 400 }}>{relativeDay(draft.brewedAt)}</span>}>
            <input
              className="input"
              type="datetime-local"
              value={toLocalInput(draft.brewedAt)}
              onChange={(e) => e.target.value && set({ brewedAt: new Date(e.target.value).toISOString() })}
            />
          </More>
        </div>
      </Section>

      {grinder && draft.grindSetting === undefined && (
        <div className="hint" style={{ marginTop: 12 }}>No grind setting yet — tap − or + above{guidesFor(grinder, method).length ? ', or a guide range,' : ''} to set one.</div>
      )}
      {error && <div className="error-text" style={{ marginTop: 12 }}>{error}</div>}
      <div className="sticky-save">
        <button className="btn primary big block" onClick={save} disabled={saving}>
          <Icon name="check" /> {editId ? 'Save changes' : 'Log brew'}
        </button>
      </div>
    </Page>
  );
};

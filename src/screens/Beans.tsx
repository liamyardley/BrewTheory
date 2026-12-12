import { BeanIdeas } from '../components/BeanIdeas';
import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, deleteBean, saveBean, setBeanActive, shelveWishlistBean } from '../lib/db';
import type { Bean, Brew } from '../lib/types';
import { averageBalance } from '../lib/tasting';
import { Radar } from '../components/Radar';
import { BeansInline } from '../components/Tasting';
import { daysOffRoast, parseTags, todayLocal } from '../lib/util';
import { Empty, Field, More, NumberInput, Page, Section, Segmented, TextInput, useToast } from '../components/ui';
import { BeanCard, BrewRow, CafeRow, useLookups } from '../components/shared';
import { Icon } from '../components/Icon';
import { COFFEE_COUNTRIES, findCountry } from '../lib/origins';
import { BeanScan } from '../components/BeanScan';
import { DailyFor } from '../components/DailyTip';
import { beansLines } from '../lib/daily';

/** Suggestions for an origin input with list="coffee-countries". Typing anything else still works. */
export const CountryOptions = () => (
  <datalist id="coffee-countries">{[...COFFEE_COUNTRIES].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.iso} value={c.name} />)}</datalist>
);

export const PROCESSES =['Washed', 'Natural', 'Honey', 'Anaerobic', 'Thermal shock', 'Carbonic maceration', 'Wet-hulled', 'Decaf'];
export const ROAST_LEVELS = ['Light', 'Medium-light', 'Medium', 'Medium-dark', 'Dark'];

export const Beans = () => {
  const beans = useLiveQuery(() => db.beans.orderBy('createdAt').reverse().toArray(), []);
  if (!beans) return <Page title="Beans">{null}</Page>;
  const active = beans.filter((b) => b.isActive);
  const toBuy = beans.filter((b) => !b.isActive && b.wishlist);
  const finished = beans.filter((b) => !b.isActive && !b.wishlist);
  return (
    <Page title="Beans" actions={<>
      <Link to="/map" className="icon-btn" aria-label="Bean map"><Icon name="globe" /></Link>
      <Link to="/beans/new" className="icon-btn" aria-label="Add bean"><Icon name="plus" /></Link>
    </>}>
      <Section title="On the shelf">
        {active.length ? (
          <div className="stack">{active.map((b) => <BeanCard key={b.id} bean={b} to={`/beans/${b.id}`} />)}</div>
        ) : (
          <Empty title="No beans yet">
            <p>Add the bag you are brewing with. Only the roaster and name are needed.</p>
            <Link to="/beans/new" className="btn primary">Add a bean</Link>
          </Empty>
        )}
      </Section>
      {toBuy.length > 0 && (
        <Section title="To buy">
          <div className="list">
            {toBuy.map((b) => (
              <Link key={b.id} to={`/beans/${b.id}`} className="list-item">
                <span className="method-icon cafe" style={{ width: 34, height: 34 }}><Icon name="cafe" size={18} /></span>
                <div className="grow" style={{ flex: 1, minWidth: 0 }}>
                  <div className="ellipsis">{b.name}</div>
                  <div className="small muted ellipsis">{[b.roaster, b.originCountry, b.process].filter(Boolean).join(' · ')}</div>
                </div>
                <span className="chev"><Icon name="chev" size={18} /></span>
              </Link>
            ))}
          </div>
        </Section>
      )}
      {finished.length > 0 && (
        <Section title="Finished">
          <div className="list">
            {finished.map((b) => (
              <Link key={b.id} to={`/beans/${b.id}`} className="list-item">
                <div className="grow" style={{ flex: 1, minWidth: 0 }}>
                  <div className="ellipsis">{b.name}</div>
                  <div className="small muted ellipsis">{b.roaster}</div>
                </div>
                <span className="chev"><Icon name="chev" size={18} /></span>
              </Link>
            ))}
          </div>
        </Section>
      )}
      <DailyFor spot="beans" make={beansLines} sticky />
    </Page>
  );
};

type Draft = {
  name: string; roaster: string; roastDate: string; initialWeightG?: number; remainingWeightG?: number;
  originCountry: string; region: string; altitudeMasl?: number; process: string; varietal: string; roastLevel?: string;
  roasterNotes: string; productUrl: string; notes: string;
};

const emptyDraft = (): Draft => ({
  name: '', roaster: '', roastDate: '', initialWeightG: 250, originCountry: '', region: '', process: '', varietal: '',
  roasterNotes: '', productUrl: '', notes: '',
});

const fromBean = (b: Bean): Draft => ({
  name: b.name, roaster: b.roaster, roastDate: b.roastDate ?? '', initialWeightG: b.initialWeightG, remainingWeightG: b.remainingWeightG,
  originCountry: b.originCountry ?? '', region: b.region ?? '', altitudeMasl: b.altitudeMasl, process: b.process ?? '',
  varietal: b.varietal ?? '', roastLevel: b.roastLevel, roasterNotes: b.roasterNotes.join(', '), productUrl: b.productUrl ?? '', notes: b.notes ?? '',
});

const opt = (s: string) => (s.trim() ? s.trim() : undefined);

export const BeanForm = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(id ? null : emptyDraft());
  const [existing, setExisting] = useState<Bean | undefined>();
  const [error, setError] = useState('');
  // Bumped when bArIsta fills fields, to open "Origin details" so they're seen.
  const [openOrigin, setOpenOrigin] = useState(0);

  useEffect(() => {
    if (!id) return;
    db.beans.get(id).then((b) => {
      if (b) {
        setExisting(b);
        setDraft(fromBean(b));
      } else navigate('/beans', { replace: true });
    });
  }, [id, navigate]);

  if (!draft) return <Page title="Bean" back>{null}</Page>;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v });

  const save = async () => {
    if (!draft.name.trim() || !draft.roaster.trim()) return setError('Add a roaster and a name.');
    const toBuy = !!existing?.wishlist;
    if (!toBuy && (!draft.initialWeightG || draft.initialWeightG <= 0)) return setError('Add the bag weight.');
    const newId = await saveBean({
      id,
      name: draft.name.trim(),
      roaster: draft.roaster.trim(),
      roastDate: opt(draft.roastDate),
      initialWeightG: toBuy ? draft.initialWeightG ?? 0 : draft.initialWeightG!,
      remainingWeightG: existing ? draft.remainingWeightG ?? existing.remainingWeightG : undefined,
      originCountry: opt(draft.originCountry),
      region: opt(draft.region),
      altitudeMasl: draft.altitudeMasl,
      process: opt(draft.process),
      varietal: opt(draft.varietal),
      roastLevel: draft.roastLevel,
      roasterNotes: parseTags(draft.roasterNotes),
      discoveredNotes: existing?.discoveredNotes ?? [],
      productUrl: opt(draft.productUrl),
      notes: opt(draft.notes),
      isActive: existing?.isActive ?? true,
    });
    toast(existing ? 'Bean updated' : 'Bean added');
    const ret = params.get('return');
    if (ret) navigate(`${ret}${ret.includes('?') ? '&' : '?'}bean=${newId}`, { replace: true });
    else navigate(existing ? `/beans/${newId}` : '/beans', { replace: true });
  };

  return (
    <Page title={existing ? 'Edit bean' : 'New bean'} back>
      <div className="stack" style={{ marginTop: 8, gap: 14 }}>
        <BeanScan draft={draft} setDraft={setDraft} isNew={!existing} onFilled={() => setOpenOrigin((n) => n + 1)} />
        <Field label="Roaster"><TextInput value={draft.roaster} onChange={(v) => set('roaster', v)} placeholder="e.g. Square Mile" autoFocus={!existing} /></Field>
        <Field label="Coffee name"><TextInput value={draft.name} onChange={(v) => set('name', v)} placeholder="e.g. Kochere, Ethiopia" /></Field>
        <div className="grid-2">
          <Field label="Roast date"><input className="input" type="date" value={draft.roastDate} max={todayLocal()} onChange={(e) => set('roastDate', e.target.value)} /></Field>
          {!existing?.wishlist && <Field label="Bag weight"><NumberInput value={draft.initialWeightG} onChange={(v) => set('initialWeightG', v)} suffix="g" /></Field>}
        </div>
        {existing && !existing.wishlist && (
          <Field label="Left in the bag" hint="Brews take their dose off automatically. Correct it here if it drifts.">
            <NumberInput value={draft.remainingWeightG} onChange={(v) => set('remainingWeightG', v)} suffix="g" />
          </Field>
        )}
        <Field label="Roaster's tasting notes" hint="Separate with commas — these become tap-to-confirm chips later.">
          <TextInput value={draft.roasterNotes} onChange={(v) => set('roasterNotes', v)} placeholder="Blueberry, milk chocolate, jasmine" />
        </Field>

        <More key={`origin-${openOrigin}`} title="Origin details" open={openOrigin > 0 || (!!existing && !!(existing.originCountry || existing.process))}>
          <div className="grid-2">
            <Field label="Country">
              <TextInput value={draft.originCountry} onChange={(v) => set('originCountry', v)} placeholder="Ethiopia" list="coffee-countries" />
              <CountryOptions />
            </Field>
            <Field label="Region">
              <TextInput value={draft.region} onChange={(v) => set('region', v)} placeholder={findCountry(draft.originCountry)?.regions[0]?.name ?? 'Yirgacheffe'} list="coffee-regions" />
              <datalist id="coffee-regions">{findCountry(draft.originCountry)?.regions.map((r) => <option key={r.name} value={r.name} />)}</datalist>
            </Field>
          </div>
          <div className="grid-2">
            <Field label="Altitude"><NumberInput value={draft.altitudeMasl} onChange={(v) => set('altitudeMasl', v)} suffix="masl" decimal={false} /></Field>
            <Field label="Varietal"><TextInput value={draft.varietal} onChange={(v) => set('varietal', v)} placeholder="Heirloom" /></Field>
          </div>
          <Field label="Process">
            <TextInput value={draft.process} onChange={(v) => set('process', v)} list="processes" placeholder="Washed" />
            <datalist id="processes">{PROCESSES.map((p) => <option key={p} value={p} />)}</datalist>
          </Field>
          <Field label="Roast level">
            <Segmented options={ROAST_LEVELS.map((r) => ({ value: r, label: r }))} value={draft.roastLevel} onChange={(v) => set('roastLevel', v)} allowNone />
          </Field>
        </More>

        <More title="Link & notes" open={!!existing && !!(existing.productUrl || existing.notes)}>
          <Field label="Product page"><TextInput value={draft.productUrl} onChange={(v) => set('productUrl', v)} type="url" inputMode="url" placeholder="https://" /></Field>
          <Field label="Notes"><textarea className="input" value={draft.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        </More>

        {error && <div className="error-text">{error}</div>}
        <button className="btn primary big block" onClick={save}>{existing ? 'Save changes' : 'Add bean'}</button>
      </div>
    </Page>
  );
};

const avgRating = (brews?: Brew[]): number | null => {
  const rated = (brews ?? []).map((b) => b.tasting?.stars).filter((s): s is number => s !== undefined);
  if (!rated.length) return null;
  return Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10;
};

export const BeanDetail = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const bean = useLiveQuery(() => db.beans.get(id), [id]);
  const brews = useLiveQuery(() => db.brews.where('beanId').equals(id).reverse().sortBy('brewedAt'), [id]);
  const outings = useLiveQuery(() => db.cafeTastings.where('beanId').equals(id).reverse().sortBy('tastedAt'), [id]);
  const lookups = useLookups();
  if (bean === undefined || !lookups) return <Page title="Bean" back="/beans">{null}</Page>;
  if (!bean) return <Page title="Bean" back="/beans"><Empty title="Bean not found" /></Page>;

  const days = daysOffRoast(bean.roastDate);
  const details: [string, string | number | undefined][] = [
    ['Country', bean.originCountry], ['Region', bean.region], ['Altitude', bean.altitudeMasl ? `${bean.altitudeMasl} masl` : undefined],
    ['Process', bean.process], ['Varietal', bean.varietal], ['Roast', bean.roastLevel], ['Roasted', bean.roastDate],
  ];

  const bought = async () => {
    const text = prompt('Bag weight in grams?', '250');
    if (text === null) return;
    const g = Number(text.replace(',', '.'));
    if (!Number.isFinite(g) || g <= 0) return toast('Enter the bag weight in grams');
    await shelveWishlistBean(bean.id, g);
    toast('On the shelf — add the roast date when you can');
    navigate(`/beans/${bean.id}/edit`);
  };

  const remove = async () => {
    if (!confirm(`Delete ${bean.name}? This cannot be undone.`)) return;
    if (await deleteBean(bean.id)) {
      toast('Bean deleted');
      navigate('/beans', { replace: true });
    } else toast('This bean has brews logged — mark it finished instead.');
  };

  return (
    <Page
      title={bean.name}
      back="/beans"
      actions={<Link to={`/beans/${bean.id}/edit`} className="icon-btn" aria-label="Edit bean"><Icon name="edit" /></Link>}
    >
      <div className="muted" style={{ marginTop: -4 }}>{bean.roaster}</div>
      {bean.wishlist ? (
        <div className="banner small" style={{ marginTop: 14 }}>
          <Icon name="cafe" size={18} />
          <span style={{ flex: 1 }}>On your to-buy list, from a café tasting.</span>
          <button className="btn primary sm" onClick={bought}>Bought a bag</button>
        </div>
      ) : (
      <div className="card stat-grid" style={{ marginTop: 14 }}>
        <div className="stat"><span className="v">{Math.max(0, Math.round(bean.remainingWeightG))}g</span><span className="k">Left</span></div>
        <div className="stat"><span className="v">{days ?? '—'}</span><span className="k">Days off roast</span></div>
        <div className="stat"><span className="v">{brews?.length ?? 0}</span><span className="k">Brews</span></div>
        <div className="stat"><span className="v">{avgRating(brews)?.toFixed(1) ?? '—'}</span><span className="k">Avg rating</span></div>
      </div>
      )}

      {bean.isActive && (
        <Link to={`/brew/new?bean=${bean.id}`} className="btn primary big block" style={{ marginTop: 14 }}>
          <Icon name="plus" /> Brew with this
        </Link>
      )}

      {bean.isActive && !bean.wishlist && <BeanIdeas bean={bean} lastBrew={brews?.[0]} />}

      {brews && Object.keys(averageBalance(brews.map((b) => b.tasting))).length > 0 && (
        <Section title="Average taste profile">
          <div className="card stack" style={{ gap: 6 }}>
            {avgRating(brews) !== null && <div style={{ textAlign: 'center' }}><BeansInline value={Math.round(avgRating(brews)! * 2) / 2} size={26} /></div>}
            <Radar values={averageBalance(brews.map((b) => b.tasting))} />
            <div className="tiny muted" style={{ textAlign: 'center' }}>Across {brews.filter((b) => b.tasting).length} rated brew{brews.filter((b) => b.tasting).length === 1 ? '' : 's'}</div>
          </div>
        </Section>
      )}

      {(bean.roasterNotes.length > 0 || bean.discoveredNotes.length > 0) && (
        <Section title="Tasting notes" action={bean.discoveredNotes.length ? <span className="tag tiny" style={{ background: 'var(--accent-soft)' }}>found by you</span> : undefined}>
          <div className="tags">
            {bean.roasterNotes.map((n) => <span key={n} className="tag">{n}</span>)}
            {bean.discoveredNotes.filter((n) => !bean.roasterNotes.includes(n)).map((n) => <span key={n} className="tag" style={{ background: 'var(--accent-soft)' }}>{n}</span>)}
          </div>
        </Section>
      )}

      {details.some(([, v]) => v) && (
        <Section title="Details">
          <dl className="card kv">
            {details.filter(([, v]) => v).map(([k, v]) => (<Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>))}
          </dl>
        </Section>
      )}

      {(bean.productUrl || bean.notes) && (
        <Section title="Notes">
          <div className="card stack">
            {bean.notes && <div style={{ whiteSpace: 'pre-wrap' }}>{bean.notes}</div>}
            {bean.productUrl && <a href={bean.productUrl} target="_blank" rel="noreferrer" className="row small"><Icon name="link" size={16} /> Product page</a>}
          </div>
        </Section>
      )}

      {outings && outings.length > 0 && (
        <Section title="Tasted out">
          <div className="list">{outings.map((t) => <CafeRow key={t.id} item={t} lookups={lookups} />)}</div>
        </Section>
      )}

      {!bean.wishlist && (
      <Section title="Brews">
        {brews && brews.length ? (
          <div className="list">{brews.map((b) => <BrewRow key={b.id} brew={b} lookups={lookups} />)}</div>
        ) : (
          <div className="muted small">No brews with this bean yet.</div>
        )}
      </Section>
      )}

      <Section>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {!bean.wishlist && (
            <button className="btn" onClick={() => setBeanActive(bean.id, !bean.isActive).then(() => toast(bean.isActive ? 'Marked finished' : 'Back on the shelf'))}>
              {bean.isActive ? 'Mark finished' : 'Put back on the shelf'}
            </button>
          )}
          {(brews?.length ?? 0) === 0 && <button className="btn danger" onClick={remove}><Icon name="trash" size={18} /> Delete</button>}
        </div>
      </Section>
    </Page>
  );
};

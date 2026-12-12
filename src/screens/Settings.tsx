import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { BackupError, backupFileName, exportAll, importAll, importKit, isKitDoc, wipeAll } from '../lib/backup';
import { Page, Section, useToast } from '../components/ui';
import { Icon } from '../components/Icon';
import { DriveBackupCard } from '../components/DriveBackup';
import { loadHistory, saveHistory } from '../lib/tips';
import { BaristaKeyCard } from '../components/BaristaKey';
import { Link } from 'react-router-dom';
import { supportMail } from '../config';

/** When this build was made, in your own time zone: "12 Dec 2026, 13:05". */
const UPDATED = new Date(__BUILT_AT__).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const Settings = () => {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const kitRef = useRef<HTMLInputElement>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [tipsOn, setTipsOn] = useState(() => loadHistory().enabled);
  const feedback = supportMail('BrewTheory feedback', `\n\n—\nBrewTheory ${__APP_VERSION__}`);
  const toggleTips = (on: boolean) => {
    saveHistory({ ...loadHistory(), enabled: on });
    setTipsOn(on);
  };
  const counts = useLiveQuery(async () => ({
    brews: await db.brews.count(),
    beans: await db.beans.count(),
  }), []);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const doExport = async () => {
    const doc = await exportAll();
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = backupFileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Backup downloaded');
  };

  const doImport = async (file: File) => {
    setBusy(true);
    try {
      const raw = JSON.parse(await file.text());
      if (!confirm('Replace everything on this device with this backup? Anything not in the backup will be lost.')) return;
      const s = await importAll(raw);
      toast(`Restored ${s.brews} brews, ${s.beans} beans`);
    } catch (e) {
      toast(e instanceof BackupError ? e.message : 'Could not read that file.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const doKit = async (file: File) => {
    try {
      const raw = JSON.parse(await file.text());
      if (!isKitDoc(raw)) {
        toast('That file is not a kit. Full backups go through Import backup.');
        return;
      }
      const s = await importKit(raw);
      toast(`Added ${s.grinders} grinders, ${s.brewers} brewers, ${s.profiles} profiles`);
    } catch (e) {
      toast(e instanceof BackupError ? e.message : 'Could not read that file.');
    } finally {
      if (kitRef.current) kitRef.current.value = '';
    }
  };

  const requestPersist = async () => {
    const ok = await navigator.storage?.persist?.();
    setPersisted(!!ok);
    toast(ok ? 'Storage is now protected' : 'The browser said no — installing the app usually helps');
  };

  const doWipe = async () => {
    if (!confirm('Delete every brew, bean, piece of kit and profile on this device? This cannot be undone.')) return;
    if (!confirm('Really delete everything? Export a backup first if you might want it.')) return;
    await wipeAll();
    toast('Everything deleted');
  };

  return (
    <Page title="Settings" back>
      <Section title="Google Drive">
        <DriveBackupCard />
      </Section>

      <Section title="bArIsta">
        <div className="card stack">
          <label className="row" style={{ cursor: 'pointer', alignItems: 'flex-start' }}>
            <input type="checkbox" checked={tipsOn} onChange={(e) => toggleTips(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2 }} />
            <span className="small">
              <span className="strong">Brew tips</span>
              <span className="muted"> · one short line on the new brew screen now and then: freshness, last time’s result, technique and coffee facts. Works offline.</span>
            </span>
          </label>
          <div className="divider" />
          <BaristaKeyCard />
        </div>
      </Section>

      <Section title="Backup file">
        <div className="card stack">
          <div className="small muted">
            Everything on this device{counts ? ` — ${counts.brews} brews and ${counts.beans} beans` : ''} as one file you can keep anywhere.
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn" onClick={doExport}><Icon name="download" size={18} /> Export backup</button>
            <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}><Icon name="upload" size={18} /> Import backup</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
          </div>
        </div>
      </Section>

      <Section title="Kit">
        <div className="card stack">
          <div className="small muted">Add grinders, brewers and profiles from a kit file. Nothing already here is removed.</div>
          <div className="row">
            <button className="btn" onClick={() => kitRef.current?.click()}><Icon name="upload" size={18} /> Add kit from a file</button>
            <input ref={kitRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && doKit(e.target.files[0])} />
          </div>
        </div>
      </Section>

      <Section title="Storage">
        <div className="card stack">
          <div className="row">
            <div className="grow small">
              {persisted === true && 'Protected — the browser will not clear this data to free up space.'}
              {persisted === false && 'Not protected yet. The browser may clear data if the device runs low on space.'}
              {persisted === null && 'This browser does not report storage protection.'}
            </div>
            {persisted === false && <button className="btn sm" onClick={requestPersist}>Protect</button>}
          </div>
          <div className="hint">Installing to your home screen (Chrome menu → Add to home screen) makes protection much more likely.</div>
        </div>
      </Section>

      <Section title="About">
        <div className="list">
          <Link to="/about" className="list-item"><span style={{ flex: 1 }}>About BrewTheory</span><Icon name="chev" size={16} /></Link>
          <Link to="/privacy" className="list-item"><span style={{ flex: 1 }}>Privacy policy</span><Icon name="chev" size={16} /></Link>
          <Link to="/help/ai" className="list-item"><span style={{ flex: 1 }}>Setting up bArIsta’s AI</span><Icon name="chev" size={16} /></Link>
          {feedback && <a href={feedback} className="list-item"><span style={{ flex: 1 }}>Send feedback</span><Icon name="chev" size={16} /></a>}
        </div>
      </Section>

      <Section title="Danger zone">
        <button className="btn danger" onClick={doWipe}><Icon name="trash" size={18} /> Delete everything</button>
      </Section>

      <p className="tiny muted" style={{ marginTop: 28, textAlign: 'center' }}>BrewTheory v{__APP_VERSION__} · updated: {UPDATED}</p>
    </Page>
  );
};

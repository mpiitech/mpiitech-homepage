'use client';
import { useState } from 'react';
import type { FileProgress, ImportPreview } from '@/lib/formidable-import';
import { STATUS_LABELS } from '../../../format';
import { checkOldSite, fetchCareersFiles, importCareersEntries, previewCareersImport } from '../../../import-actions';

export default function ImportTool() {
  const [csv, setCsv] = useState(''); const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; remaining: number; failed: FileProgress['failed'] } | null>(null);
  const [open, setOpen] = useState<boolean | null | undefined>(undefined);

  async function choose(file: File | undefined) {
    setPreview(null); setMessage(null); setProgress(null);
    if (!file) return;
    setFileName(file.name); const text = await file.text(); setCsv(text); setBusy(true);
    const result = await previewCareersImport(text); setBusy(false);
    if (!result.ok) return setMessage({ ok: false, text: result.error });
    setPreview(result.data);
  }
  async function add() {
    setBusy(true); setMessage(null);
    const result = await importCareersEntries(csv); setBusy(false);
    if (!result.ok) return setMessage({ ok: false, text: result.error });
    setMessage({ ok: true, text: `Added ${result.data.added} application${result.data.added === 1 ? '' : 's'}${result.data.skipped ? `; ${result.data.skipped} were already imported` : ''}. Next, bring over their photos and résumés below.` });
    const again = await previewCareersImport(csv); if (again.ok) setPreview(again.data);
  }
  async function bringFiles(retry: boolean) {
    setBusy(true); setMessage(null); const failed: FileProgress['failed'] = []; let done = 0; let remaining = 1; let stuck = 0;
    while (remaining > 0 && stuck < 3) {
      const step = await fetchCareersFiles(retry && done === 0);
      if (!step.ok) { setMessage({ ok: false, text: step.error }); break; }
      done += step.data.done; failed.push(...step.data.failed); remaining = step.data.remaining; stuck = step.data.done === 0 ? stuck + 1 : 0;
      setProgress({ done, remaining, failed: [...failed] });
    }
    const state = await checkOldSite(); setOpen(state.ok ? state.data : undefined); setBusy(false);
    if (remaining === 0) setMessage({ ok: true, text: `Finished. ${done} applicant${done === 1 ? '' : 's'} processed${failed.length ? `, ${failed.length} file${failed.length === 1 ? '' : 's'} could not be brought over (listed below)` : ', every file came across'}.` });
  }

  return <>
    <div className="card">
      <h2>1. Choose the export</h2>
      <p>In WordPress on modakeke.org: <b>Formidable → Entries</b>, choose the career form, then <b>Export</b> as CSV (all entries). Choose that file here. Nothing is saved yet.</p>
      <input className="input" type="file" accept=".csv,text/csv" onChange={e => { void choose(e.target.files?.[0]); }} aria-label="Formidable CSV export"/>
      {fileName && !preview && busy && <p className="small muted">Reading {fileName}…</p>}
    </div>
    {preview && <div className="card">
      <h2>2. Check, then add</h2>
      {preview.problems.map(p => <div key={p} className="notice error">{p}</div>)}
      <p><b>{preview.total}</b> entries in the file: <b>{preview.fresh}</b> new{preview.existing > 0 && <>, <b>{preview.existing}</b> already imported</>}.</p>
      {preview.fresh > 0 && <>
        <p className="small">{Object.entries(preview.byStatus).map(([k, n]) => `${n} ${STATUS_LABELS[k] ?? k}`).join(' · ')}</p>
        <p className="small">{Object.entries(preview.byRole).map(([k, n]) => `${n} ${k}`).join(' · ')}</p>
      </>}
      {preview.warnings.length > 0 && <details className="small"><summary>{preview.warnings.length} thing{preview.warnings.length === 1 ? '' : 's'} to be aware of</summary><ul>{preview.warnings.map(w => <li key={w}>{w}</li>)}</ul></details>}
      <p className="small muted">Each application keeps its original date and status. Phone numbers get +234 where they look Nigerian. The old photo and résumé links are saved on each application.</p>
      <button className="btn accent" disabled={busy || preview.fresh === 0} onClick={add}>{busy ? 'Working…' : preview.fresh ? `Add ${preview.fresh} application${preview.fresh === 1 ? '' : 's'}` : 'Everything is already imported'}</button>
    </div>}
    {preview && preview.existing > 0 && <div className="card">
      <h2>3. Bring over photos and résumés</h2>
      <div className="notice warn"><b>Do this only while file protection on modakeke.org is turned off.</b>While it is off, anyone can open those files, so keep it off only for the few minutes this takes, then turn it back on. This page checks and tells you when it’s done.</div>
      <p>This copies each applicant’s photo and résumé into private storage here. It takes a few seconds per applicant, so keep this page open.</p>
      <div className="row"><button className="btn accent" disabled={busy} onClick={() => bringFiles(false)}>{busy ? 'Bringing files over…' : 'Bring over the files'}</button>
        <button className="btn ghost" disabled={busy} onClick={() => bringFiles(true)}>Retry the ones that failed</button></div>
      {progress && <p className="small">{progress.done} applicant{progress.done === 1 ? '' : 's'} done{progress.remaining > 0 ? `, ${progress.remaining} to go…` : ''}</p>}
      {progress && progress.failed.length > 0 && <details className="small" open><summary>{progress.failed.length} file{progress.failed.length === 1 ? '' : 's'} not brought over</summary><ul>{progress.failed.map((f, i) => <li key={i}><b>{f.name}</b>: {f.problem}</li>)}</ul><p className="muted">These applicants are still imported; their old links are saved on the application.</p></details>}
      {open === true && <div className="notice warn" role="status"><b>File protection on the old site is still off.</b>Turn it back on now, in the same place you turned it off.</div>}
      {open === false && <div className="notice success" role="status"><b>The old site’s files are locked again.</b>You’re all set.</div>}
    </div>}
    {message && <div className={`notice ${message.ok ? 'success' : 'error'}`} role="status">{message.text}</div>}
  </>;
}

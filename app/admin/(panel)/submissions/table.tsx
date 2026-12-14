'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { Submission, SubmissionStatus } from '@/lib/store';
import { deleteSubmissions, updateSubmission } from '../../actions';
import { applicantFileUrl, formatDate, isApplication, statusLabel, statusesFor } from '../../format';
import { Status, useAction } from '../../ui';

const statusClass: Record<string, string> = { new: 'orange', in_progress: 'blue', notified: 'green', closed: 'green', spam: 'red', under_review: 'blue', interviewed: 'amber', on_hold: '', hired: 'green', rejected: 'red' };
const emailBadge = (s: string) => s === 'sent' ? <span className="badge green">Emailed</span> : s === 'pending' ? <span className="badge">Sending</span> : s ? <span className="badge red" title="See Email & delivery log">Email {s === 'not_configured' ? 'not configured' : 'failed'}</span> : null;

export default function SubmissionsTable({ items, openId, simple, form }: { items: Submission[]; openId?: string; simple: boolean; form: string }) {
  const [open, setOpen] = useState<string | null>(openId ?? null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const action = useAction();
  const toggle = (id: string) => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const removeSelected = async () => {
    if (!confirm(`Permanently delete ${selected.size} submission${selected.size === 1 ? '' : 's'}?`)) return;
    if (await action.run(() => deleteSubmissions([...selected]))) setSelected(new Set());
  };
  const markSelected = (status: SubmissionStatus) => action.run(async () => {
    for (const id of selected) { const result = await updateSubmission(id, { status }); if (!result.ok) return result; }
    setSelected(new Set());
    return { ok: true, message: `Marked ${selected.size} as ${statusLabel(form, status).toLowerCase()}.` };
  });
  // Previous / Next while reviewing: open the neighbouring applicant and bring it into view.
  const go = (by: number) => {
    const at = items.findIndex(i => i.id === open); const next = items[at + by]; if (!next) return;
    setOpen(next.id); requestAnimationFrame(() => document.getElementById(`sub-${next.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  if (!items.length) return <div className="table-wrap"><div className="empty">No submissions match.</div></div>;
  return <>
    <Status status={action.status}/>
    {selected.size > 0 && <div className="row" style={{ marginBottom: 10 }}>
      <b>{selected.size} selected</b>
      {isApplication(form)
        ? <>
          <button className="btn ghost sm" disabled={action.busy} onClick={() => markSelected('under_review')}>Under review</button>
          <button className="btn ghost sm" disabled={action.busy} onClick={() => markSelected('rejected')}>Rejected</button>
        </>
        : <button className="btn ghost sm" disabled={action.busy} onClick={() => markSelected('closed')}>Mark closed</button>}
      <button className="btn ghost sm" disabled={action.busy} onClick={() => markSelected('spam')}>Mark spam</button>
      <button className="btn danger sm" disabled={action.busy} onClick={removeSelected}>Delete</button>
    </div>}
    <div className="table-wrap"><table>
      <thead><tr>
        <th style={{ width: 30 }}><input type="checkbox" aria-label="Select all" checked={selected.size === items.length} onChange={e => setSelected(e.target.checked ? new Set(items.map(i => i.id)) : new Set())}/></th>
        <th>Received</th><th>{simple ? 'Email' : 'From'}</th><th>{simple ? 'Programme' : 'About'}</th><th>Status</th>
      </tr></thead>
      <tbody>{items.map(s => <Fragment key={s.id}>
        <tr id={`sub-${s.id}`} className={`clickable ${open === s.id ? 'open' : ''}`} onClick={e => { if (!(e.target as HTMLElement).closest('input,button,select,a')) setOpen(open === s.id ? null : s.id); }}>
          <td><input type="checkbox" aria-label="Select" checked={selected.has(s.id)} onChange={() => toggle(s.id)}/></td>
          <td style={{ whiteSpace: 'nowrap' }}>{formatDate(s.createdAt)}</td>
          <td>{simple ? s.email : <><b>{s.name || '—'}</b><div className="small muted">{s.email}</div></>}</td>
          <td>{s.summary || '—'}</td>
          <td><div className="row" style={{ gap: 6 }}><span className={`badge ${statusClass[s.status] ?? ''}`}>{statusLabel(s.form, s.status)}</span>{s.emailStatus !== 'sent' && emailBadge(s.emailStatus)}</div></td>
        </tr>
        {open === s.id && <tr><td colSpan={5} className="detail"><Detail s={s} nav={{ index: items.findIndex(i => i.id === s.id), total: items.length, go }}/></td></tr>}
      </Fragment>)}</tbody>
    </table></div>
  </>;
}

type Nav = { index: number; total: number; go: (by: number) => void };

/** A photo you can click to see larger, without leaving the page. */
function PhotoThumb({ src, name }: { src: string; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="photo-thumb" onClick={() => dialog.current?.showModal()} title="Click to enlarge" aria-label={`Enlarge photo of ${name}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private admin-only image */}
      <img src={src} alt={`Profile photo of ${name}`}/>
    </button>
    <dialog ref={dialog} className="photo-dialog" onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={`Profile photo of ${name}`}/>
      <button type="button" className="btn sm" onClick={() => dialog.current?.close()}>Close</button>
    </dialog>
  </>;
}

function Detail({ s, nav }: { s: Submission; nav: Nav }) {
  const [notes, setNotes] = useState(s.notes);
  const action = useAction();
  const career = isApplication(s.form);
  const intern = s.form === 'internship';
  const reply = `mailto:${encodeURIComponent(s.email)}?subject=${encodeURIComponent(career ? `Your application for ${s.summary} at MPIITECH` : `Re: your ${s.form === 'enquiry' ? 'center hire enquiry' : 'message'} to MPIITECH`)}`;
  const value = (key: string) => s.fields.find(f => f.key === key)?.value ?? '';
  const phone = value('phone').replace(/[^\d]/g, '');
  // ← and → move between applicants, unless you're typing.
  useEffect(() => {
    if (!career) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input,textarea,select,[contenteditable],dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') nav.go(-1); else if (e.key === 'ArrowRight') nav.go(1);
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });
  const main = <div className="stack">
    {career && <div className="review-nav">
      <button className="btn ghost sm" disabled={nav.index <= 0} onClick={() => nav.go(-1)}>← Previous</button>
      <span className="small muted">Applicant {nav.index + 1} of {nav.total} on this page <span aria-hidden="true">· use ← → keys</span></span>
      <button className="btn ghost sm" disabled={nav.index >= nav.total - 1} onClick={() => nav.go(1)}>Next →</button>
    </div>}
    {career && <div className="applicant">
      {value('photo') ? <PhotoThumb src={applicantFileUrl(value('photo'))} name={s.name}/> : <span className="photo-thumb empty" aria-hidden="true">{intern ? s.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() : 'No photo'}</span>}
      <div className="stack" style={{ gap: 4 }}><b style={{ fontSize: 17 }}>{s.name}</b><span className="muted">Applied for {s.summary}</span>
        <span className="small"><span className={`badge ${statusClass[s.status] ?? ''}`}>{statusLabel(s.form, s.status)}</span></span></div>
    </div>}
    <dl className="kv">{s.fields.filter(f => f.key !== 'photo' && f.key !== 'resume').map(f => <Fragment key={f.key}><dt>{f.label}</dt><dd>{f.value || <span className="muted">Not provided</span>}</dd></Fragment>)}
      <dt>Email notification</dt><dd>{emailBadge(s.emailStatus) ?? '—'}</dd>
    </dl>
    <div className="row">
      <a className="btn sm" href={reply}>Reply by email</a>
      {phone && <a className="btn ghost sm" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">WhatsApp</a>}
      <span className="spacer"/>
      {!career && <label className="row small"><b>Status</b>
        <select className="input" style={{ width: 150 }} value={s.status} disabled={action.busy} onChange={e => action.run(() => updateSubmission(s.id, { status: e.target.value as SubmissionStatus }))}>
          {statusesFor(s.form).map(k => <option key={k} value={k}>{statusLabel(s.form, k)}</option>)}
        </select>
      </label>}
    </div>
    {career && <div className="stack" style={{ gap: 8 }}><b className="small">Update status with one click</b>
      <div className="row" style={{ gap: 8 }}>{statusesFor(s.form).filter(k => k !== 'new' && k !== 'spam').map(k => <button key={k} className={`btn sm status-btn ${k}`} aria-pressed={s.status === k} disabled={action.busy} onClick={() => action.run(() => updateSubmission(s.id, { status: k as SubmissionStatus }))}>{statusLabel(s.form, k)}</button>)}</div>
      <span className="small muted">Now: <b>{statusLabel(s.form, s.status)}</b>. Applicants are not emailed when you change their status.</span></div>}
    <label className="f"><span>Internal notes</span><textarea rows={3} value={notes} maxLength={5000} onChange={e => setNotes(e.target.value)} placeholder="Only visible to admins, e.g. “Called on Monday, sent price list.”"/></label>
    <div className="row">
      <button className="btn ghost sm" disabled={action.busy || notes === s.notes} onClick={() => action.run(() => updateSubmission(s.id, { notes }))}>Save notes</button>
      <span className="spacer"/>
      <button className="btn danger sm" disabled={action.busy} onClick={() => { if (confirm('Permanently delete this submission?')) action.run(() => deleteSubmissions([s.id])); }}>Delete</button>
    </div>
    <Status status={action.status}/>
  </div>;
  if (!career) return main;
  const resume = value('resume'); const oldResume = value('oldResume'); const failure = value('resumeError');
  return <div className="review">
    {main}
    <div className="resume-view">
      <div className="row"><b>{intern ? 'CV' : 'Résumé'}</b><span className="spacer"/>
        {resume && <><a className="btn ghost sm" href={applicantFileUrl(resume)} target="_blank" rel="noreferrer">Open in new tab</a><a className="btn ghost sm" href={applicantFileUrl(resume, true)} download>Download</a></>}</div>
      {resume
        ? <iframe key={resume} title={`${intern ? 'CV' : 'Résumé'} of ${s.name}`} src={`${applicantFileUrl(resume)}#view=FitH&pagemode=none`}/>
        : <div className="empty">No {intern ? 'CV' : 'résumé'} on file.{failure && <> ({failure})</>}{oldResume && <> <a className="text-link" href={oldResume} target="_blank" rel="noreferrer">Old link</a></>}</div>}
      <p className="small muted">If the preview is blank on your phone, use “Open in new tab”.</p>
    </div>
  </div>;
}

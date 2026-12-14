'use client';
import { useState } from 'react';
import { jobIsOpen, todayInLagos, type Careers, type Job, type JobKind } from '@/lib/content';
import { saveCareers } from '../../actions';
import { ImageField, SaveBar, SelectField, TextArea, TextField, Toggle, newKey, useEditor } from '../../ui';

const asLines = (list: string[]) => list.join('\n');
const fromLines = (text: string) => text.split('\n');

export default function CareersEditor({ initial }: { initial: Careers }) {
  const editor = useEditor(initial, saveCareers);
  const { value: c, update, setValue } = editor;
  const [open, setOpen] = useState<string | null>(null);
  const set = (id: string, patch: Partial<Job>) => setValue(v => ({ ...v, jobs: v.jobs.map(j => j.id === id ? { ...j, ...patch } : j) }));
  const move = (index: number, by: number) => setValue(v => { const jobs = [...v.jobs]; const [item] = jobs.splice(index, 1); jobs.splice(index + by, 0, item); return { ...v, jobs }; });
  const remove = (j: Job) => {
    if (!confirm(`Remove “${j.title || 'this role'}” from the website? Applications already received are kept. You can undo this with “Discard” until you save.`)) return;
    setValue(v => ({ ...v, jobs: v.jobs.filter(x => x.id !== j.id) }));
  };
  const add = () => {
    const id = newKey('role');
    setValue(v => ({ ...v, jobs: [...v.jobs, { kind: 'job' as JobKind, deadline: '', opens: '', announce: false, announcement: '', id, title: '', summary: '', image: '', imageAlt: '', open: true, location: 'Modakeke, Osun State', benefits: [], about: '', overview: '', responsibilities: [], requirements: [] }] }));
    setOpen(id);
  };
  return <>
    <div className="card">
      <h2>Careers page</h2>
      <div className="stack">
        <div className="grid2">
          <TextField label="Small heading above the title" value={c.eyebrow} max={80} onChange={eyebrow => update({ eyebrow })}/>
          <TextField label="Title" value={c.heading} max={160} onChange={heading => update({ heading })}/>
        </div>
        <TextArea label="Introduction" rows={2} value={c.intro} max={600} onChange={intro => update({ intro })}/>
        <TextArea label="Message when no role is open" rows={2} value={c.closedNote} max={400} onChange={closedNote => update({ closedNote })}/>
      </div>
    </div>
    <div className="notice"><b>How roles work</b>Each role has its own page at <code>/careers/…</code> with the details and an application form. Turn off <em>Accepting applications</em> to close a role: it disappears from the Careers page and its form closes. Applications are never deleted when you close or remove a role.</div>
    {c.jobs.map((j, i) => {
      const isOpen = open === j.id;
      return <div key={j.id} className={`list-item ${j.open ? '' : 'hidden-item'}`}>
        <div className="list-head">
          <div className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
            <button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
            <button className="icon-btn" aria-label="Move down" disabled={i === c.jobs.length - 1} onClick={() => move(i, 1)}>▼</button>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}><b>{j.title || 'New role'}</b><div className="small muted">{j.kind === 'internship' ? 'Paid internship · ' : ''}{jobIsOpen(j) ? 'Accepting applications' : j.open && j.opens && j.opens > todayInLagos() ? `Opens ${j.opens}` : j.open && j.deadline ? 'Closed: deadline passed' : 'Closed'}{j.deadline && jobIsOpen(j) ? ` until ${j.deadline}` : ''}{j.announce && jobIsOpen(j) ? ' · on home page' : ''}{j.location && ` · ${j.location}`}</div></div>
          <Toggle label="Accepting applications" checked={j.open} onChange={open => set(j.id, { open })}/>
          <button className="btn ghost sm" onClick={() => setOpen(isOpen ? null : j.id)} aria-expanded={isOpen}>{isOpen ? 'Close' : 'Edit'}</button>
          <button className="btn danger sm" onClick={() => remove(j)}>Remove</button>
        </div>
        {isOpen && <div className="list-body"><div className="grid2">
          <TextField label="Job title" value={j.title} max={120} onChange={title => set(j.id, { title })} hint="Also appears in the application form and in notification emails."/>
          <SelectField label="Type" value={j.kind} options={[['job', 'Job (staff role)'], ['internship', 'Paid internship (student form)']]} onChange={kind => set(j.id, { kind: kind as JobKind })} hint="Jobs use the job application form. Internships ask about school, skills and availability, and have their own inbox."/>
          <TextField label="Applications open on (optional)" type="date" value={j.opens} onChange={opens => set(j.id, { opens })} hint="Set this to prepare a role in advance: it stays hidden until this day, Nigerian time. Leave empty to open straight away."/>
          <TextField label="Applications close on (optional)" type="date" value={j.deadline} onChange={deadline => set(j.id, { deadline })} hint="The role closes by itself at the end of this day, Nigerian time. Leave empty for no deadline."/>
          <div className="span2 status-panel">
            <Toggle label="Announce this on the home page" hint="Shows an orange banner at the top of the home page while the role is open, with a link to apply. It disappears by itself when the role closes. If several roles announce, the first one in the list is shown." checked={j.announce} onChange={announce => set(j.id, { announce })}/>
            {j.announce && <TextField label="Banner message (optional)" value={j.announcement} max={240} onChange={announcement => set(j.id, { announcement })} placeholder={j.kind === 'internship' ? `${j.title || 'Paid Internship Programme'} for students · apply by …` : `${j.title || 'This role'}: now hiring`} hint="Leave empty to use the automatic wording, which includes the closing date and the days left."/>}
          </div>
          <TextField label="Location" value={j.location} max={120} onChange={location => set(j.id, { location })}/>
          <TextArea className="span2" label="Short summary (shown on the card)" rows={2} value={j.summary} max={300} onChange={summary => set(j.id, { summary })}/>
          <ImageField className="span2" label="Picture" value={j.image} onChange={image => set(j.id, { image })} cover hint="Shown on the role’s card. A landscape photo, at least 800 px wide, works best."/>
          {j.image && <TextField className="span2" label="Picture description (alt text)" value={j.imageAlt} max={200} onChange={imageAlt => set(j.id, { imageAlt })}/>}
          <TextArea className="span2" label="About the organisation" rows={3} value={j.about} max={1200} onChange={about => set(j.id, { about })}/>
          <TextArea className="span2" label="Role overview" rows={3} value={j.overview} max={1200} onChange={overview => set(j.id, { overview })} hint="Shown under the role’s title."/>
          <TextArea className="span2" label="Key responsibilities" rows={6} value={asLines(j.responsibilities)} onChange={v => set(j.id, { responsibilities: fromLines(v) })} hint="One per line."/>
          <TextArea className="span2" label="Requirements" rows={5} value={asLines(j.requirements)} onChange={v => set(j.id, { requirements: fromLines(v) })} hint="One per line."/>
          <TextArea className="span2" label="Benefits" rows={4} value={asLines(j.benefits)} onChange={v => set(j.id, { benefits: fromLines(v) })} hint="One per line, e.g. “Competitive salary”."/>
        </div></div>}
      </div>;
    })}
    {!c.jobs.length && <div className="card empty">No roles yet. Visitors will see your “no open roles” message.</div>}
    <button className="btn ghost" onClick={add}>+ Add a role</button>
    <SaveBar editor={editor}/>
  </>;
}

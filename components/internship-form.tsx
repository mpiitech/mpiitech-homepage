'use client';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { formatSize, limitsFor } from '@/lib/careers';
import { AVAILABILITY, CONSENTS, FACILITATING, GENDERS, LEVELS, OTHER_SKILL, SKILLS, YES_NO } from '@/lib/internship';
import { sendApplication, uploadDirect, type ApplyResult } from './career-upload';
import { AvailableDays } from './available-days';
import { PhoneInput } from './phone-input';

export default function InternshipForm({ role, direct }: { role: string; direct: boolean }) {
  const limits = limitsFor(direct);
  const year = new Date().getFullYear();
  const [skills, setSkills] = useState<string[]>([]);
  const [days, setDays] = useState<string[]>([]);
  const [resume, setResume] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ApplyResult | null>(null);
  const attempt = useRef(''); // one id per application, so a retried send is never counted twice
  const uploaded = useRef(new Map<File, string>());

  function pickResume(file: File | undefined) {
    setFileError('');
    if (!file) return setResume(null);
    if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) { setResume(null); return setFileError('Your CV must be a PDF file.'); }
    if (file.size > limits.resume) { setResume(null); return setFileError(`Your CV is ${formatSize(file.size)}. Please use a PDF under ${formatSize(limits.resume)}.`); }
    setResume(file);
  }
  const toggle = (skill: string, on: boolean) => setSkills(list => on ? [...list, skill] : list.filter(x => x !== skill));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!skills.length) return setStatus('Please choose at least one area you have skills or experience in.');
    if (!days.length) return setStatus('Please choose at least one day you are available.');
    if (!resume) return setStatus('Please attach your CV as a PDF.');
    const body = new FormData(event.currentTarget);
    body.delete('skills'); skills.forEach(s => body.append('skills', s));
    body.set('role', role); body.set('kind', 'internship'); body.set('consent', 'yes');
    attempt.current ||= crypto.randomUUID(); body.set('submissionId', attempt.current);
    setBusy(true); setStatus('');
    try {
      if (direct) {
        let key = uploaded.current.get(resume);
        if (!key) { setStatus('Uploading your CV…'); key = await uploadDirect('resume', resume); uploaded.current.set(resume, key); setStatus(''); }
        body.set('resumeKey', key);
      } else body.set('resume', resume, 'resume.pdf');
      setDone(await sendApplication(body));
      window.scrollTo({ top: (document.getElementById('apply')?.offsetTop ?? 0) - 40, behavior: 'smooth' });
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Unable to send your application. Please try again.'); }
    finally { setBusy(false); }
  }

  if (done) return <div className="enquiry-form career-done" role="status">
    <span className="career-done-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
    <h3>{done.duplicate ? 'You’ve already applied.' : 'Application received. Thank you!'}</h3>
    <p>{done.duplicate ? 'We already have your internship application, so there’s no need to send it again. We’ll contact you if you’re shortlisted.' : 'Our team will review your application and contact you if you’re shortlisted. We’ve also emailed you a confirmation.'}</p>
    <Link className="pill-button" href="/careers">Back to careers</Link>
  </div>;

  const req = <b> *</b>;
  const radios = (name: string, options: readonly string[]) => <div className="choice-row" role="radiogroup">{options.map((o, i) => <label key={o} className="check"><input type="radio" name={name} value={o} required={i === 0}/><span>{o}</span></label>)}</div>;
  return <form className="enquiry-form career-form" onSubmit={submit}>
    <h3>Internship application</h3>
    <p>Fields marked * are required. Your details are only used for recruitment and internship administration. See our <Link className="text-link" href="/privacy">privacy notice</Link>.</p>
    <fieldset><legend>1. Personal information</legend><div className="form-grid">
      <div className="field-wrap"><label className="field" htmlFor="i-first">First name{req}</label><input id="i-first" name="firstName" required maxLength={60} autoComplete="given-name"/></div>
      <div className="field-wrap"><label className="field" htmlFor="i-last">Surname{req}</label><input id="i-last" name="lastName" required maxLength={60} autoComplete="family-name"/></div>
      <div className="field-wrap"><label className="field" htmlFor="i-email">Email address{req}</label><input id="i-email" name="email" type="email" required maxLength={254} autoComplete="email" placeholder="example@example.com"/></div>
      <div className="field-wrap"><label className="field" htmlFor="i-phone">Phone / WhatsApp number{req}</label><PhoneInput id="i-phone" name="phone" required/></div>
      <div className="field-wrap"><label className="field" htmlFor="i-gender">Gender</label><select id="i-gender" name="gender" defaultValue=""><option value="">Select (optional)</option>{GENDERS.map(g => <option key={g}>{g}</option>)}</select></div>
    </div></fieldset>
    <fieldset><legend>2. Education</legend><div className="form-grid">
      <div className="field-wrap full"><label className="field" htmlFor="i-inst">Institution{req}</label><input id="i-inst" name="institution" required maxLength={150}/></div>
      <div className="field-wrap"><label className="field" htmlFor="i-fac">Faculty{req}</label><input id="i-fac" name="faculty" required maxLength={120}/></div>
      <div className="field-wrap"><label className="field" htmlFor="i-dept">Department{req}</label><input id="i-dept" name="department" required maxLength={120}/></div>
      <div className="field-wrap"><label className="field" htmlFor="i-level">Current level of study{req}</label><select id="i-level" name="level" required defaultValue=""><option value="" disabled>Select</option>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></div>
      <div className="field-wrap"><label className="field" htmlFor="i-year">Expected graduation year{req}</label><input id="i-year" name="gradYear" type="number" inputMode="numeric" required min={year} max={year + 10} placeholder={String(year + 1)}/></div>
    </div></fieldset>
    <fieldset><legend>3. Skills and experience</legend><div className="form-grid">
      <div className="field-wrap full"><span className="field" id="i-skills">Which of these areas do you have knowledge, skills or experience in?{req}</span><small>Choose all that apply.</small>
        <div className="check-grid" role="group" aria-labelledby="i-skills">
          {[...SKILLS, OTHER_SKILL].map(skill => <label key={skill} className="check"><input type="checkbox" checked={skills.includes(skill)} onChange={e => toggle(skill, e.target.checked)}/><span>{skill === OTHER_SKILL ? 'Other (please specify)' : skill}</span></label>)}
        </div>
        {skills.includes(OTHER_SKILL) && <input name="skillsOther" required maxLength={200} placeholder="Please specify" aria-label="Other skill or experience" style={{ marginTop: 10 }}/>}
      </div>
      <div className="field-wrap full"><label className="field" htmlFor="i-exp">Briefly describe your experience in your selected areas, including any volunteering or internship.</label><textarea id="i-exp" name="experience" maxLength={1500} rows={4}/></div>
      <div className="field-wrap full"><span className="field">Have you previously taken part in any volunteering, internship or related professional activity?{req}</span>{radios('priorActivity', YES_NO)}</div>
      <div className="field-wrap full"><span className="field">Are you comfortable assisting or facilitating basic digital skills training for secondary school students and beginners?{req}</span>{radios('facilitating', FACILITATING)}</div>
    </div></fieldset>
    <fieldset><legend>4. Availability</legend><div className="form-grid">
      <div className="field-wrap full"><span className="field">Are you available for on-site internship activities at the MPIITECH Hub every Friday, Saturday and Sunday?{req}</span>{radios('availability', AVAILABILITY)}</div>
      <AvailableDays id="i-days" value={days} onChange={setDays}/>
      <div className="field-wrap full"><label className="field" htmlFor="i-from">Where will you be commuting from? (area and town)</label><input id="i-from" name="commuting" maxLength={150}/></div>
    </div></fieldset>
    <fieldset><legend>5. Documents</legend><div className="form-grid">
      <div className="field-wrap"><span className="field" id="i-cv-label">Your updated CV (PDF){req}</span>
        <label className="file-drop" htmlFor="i-cv">
          <span className="file-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
          <span><b>{resume ? resume.name : 'Choose your CV'}</b><small>{resume ? formatSize(resume.size) : `PDF only, up to ${formatSize(limits.resume)}.`}</small></span>
        </label>
        <input id="i-cv" className="file-input" type="file" accept="application/pdf,.pdf" aria-labelledby="i-cv-label" onChange={e => pickResume(e.target.files?.[0])}/></div>
      <div className="field-wrap"><label className="field" htmlFor="i-port">Portfolio link or work samples</label><textarea id="i-port" name="portfolio" maxLength={1000} rows={3} placeholder="Designs, social media pages, videos or projects (optional)"/></div>
    </div>{fileError && <p className="form-status" role="alert">{fileError}</p>}</fieldset>
    <fieldset><legend>6. Declaration and consent</legend>
      <div className="consents">{(Object.entries(CONSENTS) as [string, string][]).map(([name, text]) => <label key={name} className="check consent"><input type="checkbox" name={name} value="yes" required/><span>{text}</span></label>)}</div>
    </fieldset>
    <div className="trap" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
    <button type="submit" disabled={busy}>{busy ? 'Sending your application…' : 'Submit application'}</button>
    {status && <p role="alert" className="form-status">{status}</p>}
  </form>;
}

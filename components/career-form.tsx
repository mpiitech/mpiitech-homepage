'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BODY_MAX_BYTES, MIN_AGE, PHOTO_MAX_BYTES, SEXES, formatSize, limitsFor } from '@/lib/careers';
import { COUNTRY_NAMES, NIGERIA_STATES } from '@/lib/countries';
import { PhoneInput } from './phone-input';

/** Shrinks a photo to a web-sized JPEG, so a phone camera picture (often 4 to 8 MB) fits the upload limit. */
async function preparePhoto(file: File): Promise<File> {
  if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error('Please choose a JPG or PNG photo.');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('That photo could not be read. Please choose another JPG or PNG.'); }
  const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not process the photo. Please try another browser.');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.78, 0.7, 0.6, 0.5]) {
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', quality));
    if (blob && blob.size <= PHOTO_MAX_BYTES * 0.9) return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  }
  throw new Error('That photo is too detailed to send. Please choose a simpler one.');
}

type Result = { duplicate: boolean };
async function send(body: FormData): Promise<Result> {
  let response: Response;
  try { response = await fetch('/api/careers/apply', { method: 'POST', body }); } catch { throw new Error('We could not reach the server. Check your connection and try again.'); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Unable to send your application. Please try again.');
  return { duplicate: Boolean(result.duplicate) };
}

/** Sends one file straight to R2 and returns where it was put. */
async function uploadDirect(kind: 'photo' | 'resume', file: File): Promise<string> {
  const contentType = kind === 'resume' ? 'application/pdf' : file.type;
  const ticket = await fetch('/api/careers/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, contentType, size: file.size }) }).catch(() => null);
  const grant = await ticket?.json().catch(() => ({}));
  if (!ticket || !ticket.ok) throw new Error(grant?.error || 'We could not start your upload. Please try again.');
  const put = await fetch(grant.url, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file }).catch(() => null);
  if (!put || !put.ok) throw new Error(`Your ${kind === 'photo' ? 'photo' : 'résumé'} could not be uploaded. Check your connection and try again.`);
  return grant.key as string;
}

export default function CareerForm({ roles, role, direct }: { roles: string[]; role: string; direct: boolean }) {
  const limits = limitsFor(direct);
  const uploaded = useRef(new Map<File, string>()); // files already in R2, so a retry doesn't upload them again
  const [country, setCountry] = useState('Nigeria');
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [resume, setResume] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Result | null>(null);
  const attempt = useRef<string>(''); // one id per application, so a retried send is never counted twice
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const latestDob = new Date(); latestDob.setFullYear(latestDob.getFullYear() - MIN_AGE);

  async function pickPhoto(file: File | undefined) {
    setFileError('');
    if (!file) return setPhoto(null);
    try { const ready = await preparePhoto(file); setPhoto({ file: ready, url: URL.createObjectURL(ready) }); }
    catch (error) { setPhoto(null); setFileError(error instanceof Error ? error.message : 'Please choose another photo.'); }
  }
  function pickResume(file: File | undefined) {
    setFileError('');
    if (!file) return setResume(null);
    if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) { setResume(null); return setFileError('Your résumé must be a PDF file.'); }
    if (file.size > limits.resume) { setResume(null); return setFileError(`Your résumé is ${formatSize(file.size)}. Please use a PDF under ${formatSize(limits.resume)}.`); }
    setResume(file);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo) return setStatus('Please attach a profile photo.');
    if (!resume) return setStatus('Please attach your résumé as a PDF.');
    if (!direct && photo.file.size + resume.size > BODY_MAX_BYTES - 100_000) return setStatus('Your files are too large to send together. Please use a smaller résumé.');
    const body = new FormData(event.currentTarget);
    attempt.current ||= crypto.randomUUID();
    body.set('submissionId', attempt.current);
    setBusy(true); setStatus('');
    try {
      if (direct) {
        const keyFor = async (kind: 'photo' | 'resume', file: File, label: string) => {
          const known = uploaded.current.get(file); if (known) return known;
          setStatus(`Uploading your ${label}…`); const key = await uploadDirect(kind, file); uploaded.current.set(file, key); return key;
        };
        body.set('photoKey', await keyFor('photo', photo.file, 'photo')); body.set('resumeKey', await keyFor('resume', resume, 'résumé')); setStatus('');
      } else { body.set('photo', photo.file, 'photo.jpg'); body.set('resume', resume, 'resume.pdf'); }
      setDone(await send(body)); window.scrollTo({ top: (document.getElementById('apply')?.offsetTop ?? 0) - 40, behavior: 'smooth' }); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Unable to send your application. Please try again.'); }
    finally { setBusy(false); }
  }

  if (done) return <div className="enquiry-form career-done" role="status">
    <span className="career-done-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
    <h3>{done.duplicate ? 'You’ve already applied for this role.' : 'Application received. Thank you!'}</h3>
    <p>{done.duplicate ? 'We already have your application and there’s no need to send it again. We’ll contact you if your profile matches what we’re looking for.' : 'Our team will review your application and contact you if your profile matches what we’re looking for. We’ve also emailed you a confirmation.'}</p>
    <Link className="pill-button" href="/careers">See all open roles</Link>
  </div>;

  const req = <b> *</b>;
  return <form className="enquiry-form career-form" onSubmit={submit}>
    <h3>Application form</h3>
    <p>Fields marked * are required. Your details are only used for recruitment. See our <Link className="text-link" href="/privacy">privacy notice</Link>.</p>
    <fieldset><legend>1. About you</legend><div className="form-grid">
      <div className="field-wrap"><label className="field" htmlFor="c-first">First name{req}</label><input id="c-first" name="firstName" required maxLength={60} autoComplete="given-name"/></div>
      <div className="field-wrap"><label className="field" htmlFor="c-last">Surname{req}</label><input id="c-last" name="lastName" required maxLength={60} autoComplete="family-name"/></div>
      <div className="field-wrap"><label className="field" htmlFor="c-email">Email address{req}</label><input id="c-email" name="email" type="email" required maxLength={254} autoComplete="email"/></div>
      <div className="field-wrap"><label className="field" htmlFor="c-phone">Phone / WhatsApp number{req}</label><PhoneInput id="c-phone" name="phone" required/></div>
      <div className="field-wrap"><label className="field" htmlFor="c-dob">Date of birth{req}</label><input id="c-dob" name="dob" type="date" required max={latestDob.toISOString().slice(0, 10)} min="1930-01-01" autoComplete="bday"/></div>
      <div className="field-wrap"><label className="field" htmlFor="c-sex">Sex{req}</label><select id="c-sex" name="sex" required defaultValue=""><option value="" disabled>Select</option>{SEXES.map(s => <option key={s}>{s}</option>)}</select></div>
    </div></fieldset>
    <fieldset><legend>2. Where you live</legend><div className="form-grid">
      <div className="field-wrap"><label className="field" htmlFor="c-country">Country{req}</label><select id="c-country" name="country" required value={country} onChange={e => setCountry(e.target.value)}>{COUNTRY_NAMES.map(c => <option key={c}>{c}</option>)}</select></div>
      <div className="field-wrap"><label className="field" htmlFor="c-state">{country === 'Nigeria' ? 'State' : 'State / region'}{req}</label>
        {country === 'Nigeria'
          ? <select id="c-state" name="state" required defaultValue=""><option value="" disabled>Select a state</option>{NIGERIA_STATES.map(s => <option key={s}>{s}</option>)}</select>
          : <input id="c-state" name="state" required maxLength={80}/>}</div>
      <div className="field-wrap"><label className="field" htmlFor="c-city">City / town{req}</label><input id="c-city" name="city" required maxLength={80} autoComplete="address-level2"/></div>
    </div></fieldset>
    <fieldset><legend>3. Your application</legend><div className="form-grid">
      <div className="field-wrap full"><label className="field" htmlFor="c-role">Role you are applying for{req}</label><select id="c-role" name="role" required defaultValue={roles.includes(role) ? role : ''}><option value="" disabled>Select a role</option>{roles.map(r => <option key={r}>{r}</option>)}</select></div>
      <div className="field-wrap full"><label className="field" htmlFor="c-bio">Short bio{req}</label><textarea id="c-bio" name="bio" required minLength={20} maxLength={1500} rows={5} placeholder="Tell us about yourself, your experience, and why you’d like to join MPIITECH."/></div>
      <div className="field-wrap"><span className="field" id="c-photo-label">Profile photo{req}</span>
        <label className="file-drop" htmlFor="c-photo">
          {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen photo */}
          {photo ? <img src={photo.url} alt="Your chosen profile photo" className="file-thumb"/> : <span className="file-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 16V5m0 0-4 4m4-4 4 4M5 19h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></span>}
          <span><b>{photo ? 'Change photo' : 'Choose a photo'}</b><small>A clear picture of your face. JPG or PNG; large photos are shrunk for you.</small></span>
        </label>
        <input id="c-photo" className="file-input" type="file" accept="image/jpeg,image/png" aria-labelledby="c-photo-label" onChange={e => { void pickPhoto(e.target.files?.[0]); }}/></div>
      <div className="field-wrap"><span className="field" id="c-resume-label">Résumé (PDF){req}</span>
        <label className="file-drop" htmlFor="c-resume">
          <span className="file-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
          <span><b>{resume ? resume.name : 'Choose your résumé'}</b><small>{resume ? formatSize(resume.size) : `PDF only, up to ${formatSize(limits.resume)}.`}</small></span>
        </label>
        <input id="c-resume" className="file-input" type="file" accept="application/pdf,.pdf" aria-labelledby="c-resume-label" onChange={e => pickResume(e.target.files?.[0])}/></div>
    </div>{fileError && <p className="form-status" role="alert">{fileError}</p>}</fieldset>
    <label className="check consent"><input type="checkbox" name="consent" value="yes" required/><span>I confirm the information I’ve given is accurate, and I agree to MPIITECH using my details, photo and résumé to consider my application.</span></label>
    <div className="trap" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
    <button type="submit" disabled={busy}>{busy ? 'Sending your application…' : 'Submit application'}</button>
    {status && <p role="alert" className="form-status">{status}</p>}
  </form>;
}

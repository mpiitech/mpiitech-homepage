// One-off import of job applications exported from the old Formidable Forms form on modakeke.org.
import { createHash } from 'node:crypto';
import { ageOn, limitsFor, sniff } from './careers';
import * as r2 from './r2';
import { r2Config } from './r2';
import { newId, store, type Submission, type SubmissionField, type SubmissionStatus } from './store';

/** Reads CSV text (quoted fields, commas and line breaks inside quotes, "" for a quote). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(cell); cell = ''; rows.push(row); row = []; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

const STATUS: Record<string, SubmissionStatus> = { rejected: 'rejected', hired: 'hired', 'under review': 'under_review', interviewed: 'interviewed', 'on hold': 'on_hold', '': 'new' };

/** "07065807095" → "+234 7065807095". Numbers that don't look Nigerian are kept as written. */
export function normalisePhone(raw: string): string {
  const text = raw.trim(); const digits = text.replace(/\D/g, '');
  if (/^0\d{10}$/.test(digits)) return `+234 ${digits.slice(1)}`;
  if (/^[789]\d{9}$/.test(digits)) return `+234 ${digits}`;
  if (/^234\d{10}$/.test(digits)) return `+234 ${digits.slice(3)}`;
  return text;
}

/** The same old entry always gets the same id, so running the import again never doubles anyone up. */
export function legacyId(entryId: string): string {
  const h = createHash('sha1').update(`formidable:${entryId}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) % 4]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export const LEGACY_MEDIA_ID = /^https:\/\/www\.modakeke\.org\/\?dpg_file=(\d{1,9})$/;
const lagos = (stamp: string) => { const d = new Date(`${stamp.trim().replace(' ', 'T')}+01:00`); return Number.isNaN(d.getTime()) ? null : d.toISOString(); }; // the old site kept Lagos time

export type LegacyEntry = { oldId: string; id: string; submission: Submission; warnings: string[] };

export function readEntries(csv: string): { entries: LegacyEntry[]; problems: string[] } {
  const rows = parseCsv(csv); const problems: string[] = [];
  if (!rows.length) return { entries: [], problems: ['The file is empty.'] };
  const head = rows[0].map(h => h.trim()); const col = (name: string) => head.indexOf(name);
  const need = ['First Name', 'Last Name', 'Select Role', 'Email Address', 'ID'];
  const missing = need.filter(n => col(n) < 0);
  if (missing.length) return { entries: [], problems: [`This doesn’t look like the career application export. Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`] };
  const entries: LegacyEntry[] = [];
  for (const r of rows.slice(1)) {
    const get = (name: string) => (r[col(name)] ?? '').trim();
    const oldId = get('ID'); if (!oldId) continue;
    const warnings: string[] = [];
    const first = get('First Name'); const last = get('Last Name'); const email = get('Email Address'); const role = get('Select Role');
    if (!email || !role || !first) { problems.push(`Entry ${oldId} was skipped: it has no ${!email ? 'email address' : !role ? 'role' : 'name'}.`); continue; }
    const rawStatus = get('Job Status').toLowerCase();
    if (!(rawStatus in STATUS)) warnings.push(`Unknown status “${get('Job Status')}”, imported as New.`);
    const dob = get('Date of birth');
    const age = ageOn(dob);
    if (dob && (age === null || age < 16 || age > 90)) warnings.push(`Date of birth ${dob} looks wrong.`);
    const photo = get('Profile Photo'); const resume = get('Attach Resume');
    const created = lagos(get('Timestamp')) ?? new Date().toISOString();
    const fields: SubmissionField[] = [
      { key: 'role', label: 'Role applied for', value: role }, { key: 'firstName', label: 'First name', value: first }, { key: 'lastName', label: 'Surname', value: last },
      { key: 'email', label: 'Email address', value: email }, { key: 'phone', label: 'Phone / WhatsApp number', value: normalisePhone(get('Phone no')) },
      { key: 'country', label: 'Country', value: get('Country') }, { key: 'state', label: 'State', value: get('State') }, { key: 'city', label: 'City', value: get('City') },
      { key: 'dob', label: 'Date of birth', value: dob }, { key: 'sex', label: 'Sex', value: get('Sex') }, { key: 'bio', label: 'Short bio', value: get('Short Bio') },
      { key: 'oldPhoto', label: 'Old photo link', value: photo }, { key: 'oldResume', label: 'Old résumé link', value: resume }
    ];
    const note = `Imported from the old application form on modakeke.org (entry ${oldId}). Old username: ${get('Preferred Username') || 'none'}.`;
    entries.push({
      oldId, id: legacyId(oldId), warnings,
      submission: { id: legacyId(oldId), createdAt: created, updatedAt: lagos(get('Last Updated')) ?? created, form: 'career', status: STATUS[rawStatus] ?? 'new', name: `${first} ${last}`.trim(), email, summary: role, fields, notes: note, emailStatus: '' }
    });
  }
  return { entries, problems };
}

export type ImportPreview = { total: number; fresh: number; existing: number; byStatus: Record<string, number>; byRole: Record<string, number>; warnings: string[]; problems: string[] };

export async function previewImport(csv: string): Promise<ImportPreview> {
  const { entries, problems } = readEntries(csv);
  let existing = 0; const byStatus: Record<string, number> = {}; const byRole: Record<string, number> = {}; const warnings: string[] = [];
  for (const e of entries) {
    if (await store().getSubmission(e.id)) { existing++; continue; }
    byStatus[e.submission.status] = (byStatus[e.submission.status] ?? 0) + 1; byRole[e.submission.summary] = (byRole[e.submission.summary] ?? 0) + 1;
    for (const w of e.warnings) warnings.push(`${e.submission.name} (entry ${e.oldId}): ${w}`);
  }
  const seen = new Map<string, number>();
  for (const e of entries) { const k = `${e.submission.email.toLowerCase()}|${e.submission.summary}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
  for (const [k, n] of seen) if (n > 1) warnings.push(`${k.split('|')[0]} applied ${n} times for ${k.split('|')[1]}. All ${n} will be imported.`);
  return { total: entries.length, fresh: entries.length - existing, existing, byStatus, byRole, warnings, problems };
}

/** Adds each old entry as an application, without emailing anyone. Entries already imported are left alone. */
export async function importEntries(csv: string): Promise<{ added: number; skipped: number; problems: string[] }> {
  const { entries, problems } = readEntries(csv); let added = 0; let skipped = 0;
  for (const e of entries) {
    if (await store().getSubmission(e.id)) { skipped++; continue; }
    await store().addSubmission(e.submission); added++;
  }
  return { added, skipped, problems };
}

/* ---------- Photos and résumés ---------- */

const MEDIA_API = 'https://www.modakeke.org/wp-json/wp/v2/media/';
const FILE_URL = /^https:\/\/www\.modakeke\.org\/wp-content\/uploads\/[^\s"'<>\\?#]+$/; // the old site's uploads folder only; file names may hold @, ( ) and the like
const get = async (url: string) => fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; MPIITECH import)' } });

/** Finds the real address of an old file from the media number in its protected link, using WordPress's public API. */
async function locate(link: string): Promise<{ url: string } | { error: string }> {
  const m = LEGACY_MEDIA_ID.exec(link.trim());
  if (!m) return { error: 'The old link has an unexpected form.' };
  const response = await get(`${MEDIA_API}${m[1]}`).catch(() => null);
  if (!response) return { error: 'The old site did not answer.' };
  if (!response.ok) return { error: `The old site has no public file ${m[1]} (HTTP ${response.status}). Is protection still on?` };
  const body = await response.json().catch(() => null) as { source_url?: string } | null;
  const url = body?.source_url ?? '';
  return FILE_URL.test(url) ? { url } : { error: 'The old site did not give a usable file address.' };
}

async function pull(kind: 'photo' | 'resume', link: string, id: string): Promise<{ ref: string } | { error: string }> {
  const found = await locate(link); if ('error' in found) return found;
  const response = await get(found.url).catch(() => null);
  if (!response || !response.ok) return { error: `The file could not be downloaded${response ? ` (HTTP ${response.status})` : ''}.` };
  const max = limitsFor(true)[kind];
  if (Number(response.headers.get('content-length') ?? 0) > max) return { error: 'The file is larger than the limit.' };
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > max) return { error: 'The file is larger than the limit.' };
  const type = sniff(bytes);
  if (kind === 'photo' && type !== 'jpeg' && type !== 'png') return { error: 'The photo is not a JPG or PNG.' };
  if (kind === 'resume' && type !== 'pdf') return { error: 'The résumé is not a PDF.' };
  const c = r2Config();
  if (c) {
    const ref = `applicants/${id}/${kind === 'resume' ? 'resume.pdf' : `photo.${type === 'png' ? 'png' : 'jpg'}`}`;
    await r2.put(c, ref, bytes, type === 'png' ? 'image/png' : type === 'pdf' ? 'application/pdf' : 'image/jpeg'); return { ref };
  }
  const ref = newId();
  await store().putFile({ id: ref, name: `applicant/${kind}-${ref.slice(0, 8)}.${type === 'png' ? 'png' : type === 'pdf' ? 'pdf' : 'jpg'}`, contentType: type === 'png' ? 'image/png' : type === 'pdf' ? 'application/pdf' : 'image/jpeg', size: bytes.length, data: Buffer.from(bytes), createdAt: new Date().toISOString() });
  return { ref };
}

export type FileProgress = { remaining: number; done: number; failed: { name: string; problem: string }[] };

/** Brings over the photos and résumés of a few imported applicants at a time. Call again until `remaining` is 0. */
export async function fetchLegacyFiles(batch = 3, retryFailed = false): Promise<FileProgress> {
  const { items } = await store().listSubmissions({ form: 'career', limit: 10000 });
  const wants = (s: Submission, k: 'photo' | 'resume') => !s.fields.some(f => f.key === k && f.value) && (s.fields.find(f => f.key === (k === 'photo' ? 'oldPhoto' : 'oldResume'))?.value ?? '') !== '' && (retryFailed || !s.fields.some(f => f.key === `${k}Error`));
  const todo = items.filter(s => s.fields.some(f => f.key === 'oldPhoto') && (wants(s, 'photo') || wants(s, 'resume')));
  const failed: FileProgress['failed'] = []; let done = 0;
  for (const s of todo.slice(0, batch)) {
    let fields = s.fields.filter(f => retryFailed ? !/Error$/.test(f.key) : true);
    for (const kind of ['photo', 'resume'] as const) {
      if (!wants({ ...s, fields }, kind)) continue;
      const link = s.fields.find(f => f.key === (kind === 'photo' ? 'oldPhoto' : 'oldResume'))!.value;
      const result = await pull(kind, link, s.id).catch(error => ({ error: error instanceof Error ? error.message : 'Unexpected error.' }));
      if ('ref' in result) fields = [...fields.filter(f => f.key !== kind), { key: kind, label: kind === 'photo' ? 'Profile photo' : 'Résumé', value: result.ref }];
      else { fields = [...fields.filter(f => f.key !== `${kind}Error`), { key: `${kind}Error`, label: `${kind === 'photo' ? 'Photo' : 'Résumé'} import problem`, value: result.error }]; failed.push({ name: s.name, problem: `${kind === 'photo' ? 'Photo' : 'Résumé'}: ${result.error}` }); }
    }
    await store().updateSubmission(s.id, { fields }); done++;
  }
  return { remaining: Math.max(0, todo.length - done), done, failed };
}

/** Whether the old site still hands out its files (it should be locked again once the import is finished). Tests with a real imported link. */
export async function oldSiteIsOpen(): Promise<boolean | null> {
  const { items } = await store().listSubmissions({ form: 'career', limit: 10000 });
  const link = items.flatMap(s => s.fields).find(f => f.key === 'oldPhoto' && f.value)?.value;
  if (!link) return null;
  const found = await locate(link);
  if ('error' in found) return false;
  const response = await get(found.url).catch(() => null);
  return Boolean(response?.ok && /^(image|application\/pdf)/.test(response.headers.get('content-type') ?? ''));
}

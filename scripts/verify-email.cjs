// Checks form handling and email delivery using a mocked provider and temporary local storage. Does not send email.
const fs = require('fs'); const os = require('os'); const path = require('path'); const Module = require('module');
const assert = require('node:assert/strict'); const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpiitech-verify-'));
let sent = []; let providerError = false;
let batches = []; let batchLimit = Infinity;
class FakeResend {
  emails = { send: async (message, options) => { sent.push({ message, options }); return providerError ? { data: null, error: { name: 'validation_error', message: 'Invalid' } } : { data: { id: `re-${sent.length}` }, error: null }; } };
  batch = { send: async (messages, options) => {
    if (batches.length >= batchLimit) return { data: null, error: { name: 'daily_quota_exceeded', message: 'Quota reached' } };
    batches.push({ messages, options }); return { data: { data: messages.map((_, n) => ({ id: `rb-${batches.length}-${n}` })) }, error: null };
  } };
}
const stubs = { resend: { Resend: FakeResend }, 'next/cache': { unstable_cache: fn => fn, updateTag() {}, revalidateTag() {} }, react: { cache: fn => fn } };

// Load TypeScript sources directly, resolving the "@/" alias.
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request.startsWith('@/')) request = path.join(root, request.slice(2));
  return resolve.call(this, request, ...rest);
};
const load = Module._load;
Module._load = function (request, ...rest) { return stubs[request] ?? load.call(this, request, ...rest); };
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (module, filename) =>
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, filename);
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  try { return originalResolve.call(this, request, parent, ...rest); }
  catch (error) { for (const ext of ['.ts', '.tsx']) { try { return originalResolve.call(this, request + ext, parent, ...rest); } catch { /* next */ } } throw error; }
};

for (const key of ['RESEND_API_KEY', 'RESEND_FROM_EMAIL', 'CONTACT_TO_EMAIL', 'DATABASE_URL', 'POSTGRES_URL', 'VERCEL']) delete process.env[key];
process.env.MPIITECH_DATA_DIR = dataDir;
console.error = () => {};
const { POST } = require(path.join(root, 'app/api/contact/route.ts'));
const { store } = require(path.join(root, 'lib/store.ts'));

const uuid = () => require('crypto').randomUUID();
const base = () => ({ email: 'visitor@example.com', consent: 'yes', submissionId: uuid() });
const enquiry = () => ({ ...base(), kind: 'enquiry', organisation: 'Test School', name: 'Test Visitor', phone: '+2348012345678', purpose: 'School training sessions', topic: 'Digital skills', participants: '12', startDate: '2026-11-10', endDate: '2026-11-11', support: 'Single session', computers: '0', notes: '<test> & text' });
const contact = () => ({ ...base(), kind: 'contact', name: 'Ada', topic: 'Center hire', message: 'Hello there' });
const post = (payload, origin = 'http://localhost:3000') => POST(new Request('http://localhost:3000/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', origin }, body: JSON.stringify(payload) }));

(async () => {
  // Validation
  assert.equal((await post({ ...base(), kind: 'newsletter', email: 'bad' })).status, 400);
  assert.equal((await post({ ...base(), kind: 'newsletter', consent: '' })).status, 400);
  assert.equal((await post({ ...enquiry(), endDate: '2026-11-09' })).status, 400);
  assert.equal((await post({ ...enquiry(), purpose: 'Not an option' })).status, 400);
  assert.equal((await post({ ...enquiry(), participants: '0' })).status, 400);
  assert.equal((await post({ ...contact(), message: '' })).status, 400);
  assert.equal((await post({ ...base(), kind: 'programme', programme: 'Unknown course' })).status, 400);
  assert.equal((await post({ ...base(), kind: 'newsletter' }, 'https://foreign.example')).status, 403);

  // No storage and no email configuration: the visitor is told delivery failed.
  process.env.MPIITECH_STORAGE = 'none';
  assert.equal((await post(enquiry())).status, 503);
  // With storage, the submission is kept even when email is not configured.
  delete process.env.MPIITECH_STORAGE;
  const kept = enquiry();
  assert.equal((await post(kept)).status, 200);
  const saved = await store().getSubmission(kept.submissionId);
  assert.equal(saved.emailStatus, 'not_configured'); assert.equal(saved.name, 'Test Visitor'); assert.equal(saved.summary, 'Test School');
  assert.equal(sent.length, 0);

  Object.assign(process.env, { RESEND_API_KEY: 'test-only', RESEND_FROM_EMAIL: 'MPIITECH <hello@example.com>', CONTACT_TO_EMAIL: 'admin@example.com,second@example.com' });
  const first = enquiry();
  for (const payload of [first, contact(), { ...base(), kind: 'programme', programme: 'AI Engineering' }, { ...base(), kind: 'newsletter' }]) assert.equal((await post(payload)).status, 200);
  // Programme and newsletter sign-ups also get a confirmation of their own.
  assert.equal(sent.length, 6);
  const toOf = s => JSON.parse(JSON.stringify(s.message.to));
  assert.deepEqual(toOf(sent[3]), ['visitor@example.com']);
  assert.equal(sent[3].message.subject, 'You’re on the list for AI Engineering');
  assert.ok(sent[3].message.text.includes('AI Engineering') && !sent[3].message.text.includes('{'));
  assert.equal(sent[3].options.idempotencyKey, `${sent[2].options.idempotencyKey}-ack`);
  assert.deepEqual(toOf(sent[5]), ['visitor@example.com']);
  assert.ok(sent[5].message.subject.startsWith('Welcome to MPIITECH'));
  assert.deepEqual(JSON.parse(JSON.stringify(sent[0].message.to)), ['admin@example.com', 'second@example.com']);
  assert.equal(sent[0].message.replyTo, 'visitor@example.com');
  assert.ok(sent[0].message.text.includes('Computer systems required: 0'));
  assert.ok(sent[0].message.text.includes('Anything else we should know? (optional): <test> & text'));
  assert.ok(sent[0].message.text.includes('My dates and/or session times are flexible.: No'));
  assert.equal(sent[0].options.idempotencyKey, `mpiitech-${first.submissionId}`);
  assert.equal((await store().getSubmission(first.submissionId)).emailStatus, 'sent');

  // A retried submission is not sent twice; the honeypot sends nothing.
  assert.equal((await post(first)).status, 200); assert.equal(sent.length, 6);
  assert.equal((await post({ ...base(), kind: 'newsletter', website: 'spam' })).status, 200); assert.equal(sent.length, 6);

  // Admin-edited forms: per-form recipients, hidden fields and automatic replies.
  const { DEFAULT_CONTENT } = require(path.join(root, 'lib/content.ts'));
  const form = structuredClone(DEFAULT_CONTENT.forms.contact);
  form.recipients = 'office@example.com'; form.autoReply.enabled = true;
  form.sections[0].fields.find(f => f.key === 'topic').visible = false;
  await store().setDoc('forms', { ...DEFAULT_CONTENT.forms, contact: form });
  assert.equal((await post({ ...contact(), topic: '' })).status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(sent[6].message.to)), ['office@example.com']);
  assert.ok(!sent[6].message.text.includes('What is this about?'));
  assert.deepEqual(JSON.parse(JSON.stringify(sent[7].message.to)), ['visitor@example.com']);
  assert.ok(sent[7].message.text.startsWith('Hello Ada,'));

  // Signing up again with the same address (any capitals) stores and sends nothing more.
  const before = sent.length;
  for (const payload of [{ ...base(), email: 'Visitor@Example.com', kind: 'newsletter' }, { ...base(), kind: 'programme', programme: 'AI Engineering' }]) {
    const response = await post(payload);
    assert.equal(response.status, 200); assert.equal((await response.json()).duplicate, true);
    assert.equal(await store().getSubmission(payload.submissionId), null);
  }
  assert.equal(sent.length, before);
  // ...but the same person can still sign up for a different programme.
  const other = await post({ ...base(), kind: 'programme', programme: DEFAULT_CONTENT.pathways[2].title });
  assert.equal(other.status, 200); assert.equal((await other.json()).duplicate, undefined); assert.equal(sent.length, before + 2);

  // Confirmations can be switched off.
  const messages = structuredClone(DEFAULT_CONTENT.messages); messages.newsletterConfirm.enabled = false;
  await store().setDoc('messages', messages);
  const beforeOff = sent.length;
  assert.equal((await post({ ...base(), email: 'quiet@example.com', kind: 'newsletter' })).status, 200);
  assert.equal(sent.length, beforeOff + 1);
  await store().setDoc('messages', DEFAULT_CONTENT.messages);

  // Active programmes take applications instead of update requests.
  const pathways = structuredClone(DEFAULT_CONTENT.pathways); pathways[1].active = true;
  await store().setDoc('pathways', pathways);
  assert.equal((await post({ ...base(), kind: 'programme', programme: pathways[1].title })).status, 409);
  assert.equal((await post({ ...base(), kind: 'programme', programme: pathways[4].title })).status, 200);

  // Provider failure is logged; the stored submission is still accepted.
  providerError = true;
  assert.equal((await post({ ...base(), email: 'fail1@example.com', kind: 'newsletter' })).status, 200);
  process.env.MPIITECH_STORAGE = 'none';
  assert.equal((await post({ ...base(), email: 'fail2@example.com', kind: 'newsletter' })).status, 502);
  delete process.env.MPIITECH_STORAGE;
  const log = await store().listEmailLog({ limit: 100 });
  assert.ok(log.items.some(e => e.status === 'failed') && log.items.some(e => e.status === 'not_configured') && log.items.some(e => e.status === 'sent' && e.providerId));

  // Links in emails are full addresses even when the portal address is not set.
  const { absoluteUrl } = require(path.join(root, 'lib/seo.ts'));
  const withSite = structuredClone(DEFAULT_CONTENT); withSite.seo.siteUrl = 'https://mpiitech.com';
  assert.equal(absoluteUrl(withSite, '/contact'), 'https://mpiitech.com/contact');
  assert.equal(absoluteUrl(withSite, 'https://portal.mpiitech.com/apply'), 'https://portal.mpiitech.com/apply');
  assert.equal(absoluteUrl(DEFAULT_CONTENT, '/contact', 'http://localhost:3000'), 'http://localhost:3000/contact');

  // Notifying subscribers: one email per unique address, in groups, stopping when the provider refuses.
  providerError = false;
  const { programmeSubscribers, waitingCounts } = require(path.join(root, 'lib/subscribers.ts'));
  const { sendBulk } = require(path.join(root, 'lib/email.ts'));
  const course = pathways[3].title;
  const people = Array.from({ length: 60 }, (_, n) => `learner${n}@example.com`);
  for (const email of people) assert.equal((await post({ ...base(), email, kind: 'programme', programme: course })).status, 200);
  // Requests saved before duplicates were blocked still count each person once.
  await store().addSubmission({ ...(await store().listSubmissions({ form: 'programme', q: 'learner0@', limit: 1 })).items[0], id: uuid(), email: 'LEARNER0@example.com' });
  const subs = await programmeSubscribers(course);
  assert.equal(subs.waiting.length, 60); assert.equal(subs.waitingRequests.length, 61);
  assert.equal((await waitingCounts())[course], 60);
  batchLimit = 1;
  const partial = await sendBulk({ kind: 'programme-notice', subject: 'Open', text: 'Apply', idempotencyKey: 'notice-test' }, subs.waiting);
  assert.equal(partial.sent.length, 50); assert.equal(partial.failed.length, 10); assert.ok(partial.error.includes('Quota reached'));
  assert.ok(batches[0].messages.every(m => m.to.length === 1));
  batchLimit = Infinity;
  const rest = await sendBulk({ kind: 'programme-notice', subject: 'Open', text: 'Apply', idempotencyKey: 'notice-test' }, partial.failed);
  assert.equal(rest.sent.length, 10); assert.equal(rest.error, '');
  assert.notEqual(batches[0].options.idempotencyKey, batches[1].options.idempotencyKey);
  const noticeLog = (await store().listEmailLog({ limit: 500 })).items.filter(e => e.kind === 'programme-notice');
  assert.equal(noticeLog.filter(e => e.status === 'sent').length, 60); assert.equal(noticeLog.filter(e => e.status === 'failed').length, 10);
  for (const s of subs.waitingRequests) await store().updateSubmission(s.id, { status: 'notified' });
  assert.equal((await programmeSubscribers(course)).waiting.length, 0);
  assert.equal((await waitingCounts())[course], undefined);

  // Job applications: files kept privately, checked by content, confirmation sent, repeats ignored.
  const { POST: apply } = require(path.join(root, 'app/api/careers/apply/route.ts'));
  const { GET: media } = require(path.join(root, 'app/media/[file]/route.ts'));
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 1)]);
  const pdf = Buffer.from('%PDF-1.4\n' + 'x'.repeat(500));
  const application = (over = {}, files = {}) => {
    const fd = new FormData();
    const fields = { firstName: 'Ada', lastName: 'Obi', email: 'ada.obi@example.com', phone: '+234 8012345678', role: 'Computer Instructor', country: 'Nigeria', state: 'Osun', city: 'Ife', dob: '1997-10-17', sex: 'Female', bio: 'A passionate teacher with five years of classroom experience.', consent: 'yes', submissionId: uuid(), ...over };
    const { availableDays = ['Saturday', 'Monday'], ...rest } = fields;
    for (const [k, v] of Object.entries(rest)) fd.set(k, v);
    for (const day of availableDays) fd.append('availableDays', day);
    fd.set('photo', new File([files.photo ?? jpeg], 'me.jpg', { type: 'image/jpeg' }));
    fd.set('resume', new File([files.resume ?? pdf], 'cv.pdf', { type: 'application/pdf' }));
    return new Request('http://localhost:3000/api/careers/apply', { method: 'POST', headers: { origin: 'http://localhost:3000' }, body: fd });
  };
  const beforeApps = sent.length;
  const good = application();
  const goodId = (await good.clone().formData()).get('submissionId');
  const ok = await apply(good); assert.equal(ok.status, 200);
  const stored = await store().getSubmission(goodId);
  assert.equal(stored.form, 'career'); assert.equal(stored.status, 'new'); assert.equal(stored.summary, 'Computer Instructor'); assert.equal(stored.name, 'Ada Obi');
  assert.equal(stored.fields.find(f => f.key === 'phone').value, '+234 8012345678');
  assert.equal(stored.fields.find(f => f.key === 'availableDays').value, 'Monday, Saturday'); // put back in week order
  const photoId = stored.fields.find(f => f.key === 'photo').value; const resumeId = stored.fields.find(f => f.key === 'resume').value;
  assert.ok((await store().getFile(photoId)).name.startsWith('applicant/') && (await store().getFile(resumeId)).contentType === 'application/pdf');
  assert.equal((await media(new Request('http://localhost:3000/media/x'), { params: Promise.resolve({ file: photoId }) })).status, 404); // never public
  assert.equal(sent.length, beforeApps + 2);
  assert.ok(sent[beforeApps].message.text.includes('Computer Instructor') && sent[beforeApps].message.text.includes('form=career'));
  assert.deepEqual(JSON.parse(JSON.stringify(sent[beforeApps + 1].message.to)), ['ada.obi@example.com']);
  assert.equal(sent[beforeApps + 1].message.subject, 'We received your application for Computer Instructor'); assert.ok(sent[beforeApps + 1].message.text.startsWith('Hello Ada,'));
  // The same person applying again for the same role is told so; nothing more is stored or sent.
  const again = await apply(application({ email: 'ADA.OBI@example.com' })); assert.equal(again.status, 200); assert.equal((await again.json()).duplicate, true);
  assert.equal(sent.length, beforeApps + 2); assert.equal((await store().listSubmissions({ form: 'career' })).total, 1);
  // Bad input
  assert.equal((await apply(application({ email: 'b@example.com' }, { photo: pdf }))).status, 415);
  assert.equal((await apply(application({ email: 'b@example.com' }, { resume: jpeg }))).status, 415);
  assert.equal((await apply(application({ email: 'b@example.com' }, { photo: Buffer.concat([jpeg, Buffer.alloc(1_300_000)]) }))).status, 413);
  assert.equal((await apply(application({ email: 'b@example.com', dob: '2015-01-01' }))).status, 400);
  assert.equal((await apply(application({ email: 'b@example.com', role: 'Astronaut' }))).status, 409);
  assert.equal((await apply(application({ email: 'b@example.com', bio: 'short' }))).status, 400);
  assert.equal((await apply(application({ email: 'b@example.com', availableDays: [] }))).status, 400); // no day chosen
  assert.equal((await apply(application({ email: 'b@example.com', website: 'spam' }))).status, 200);
  assert.equal((await store().listSubmissions({ form: 'career' })).total, 1); assert.equal(sent.length, beforeApps + 2);
  // A closed role stops taking applications.
  const careers = structuredClone(DEFAULT_CONTENT.careers); careers.jobs.find(j => j.title === 'Computer Instructor').open = false;
  await store().setDoc('careers', careers);
  assert.equal((await apply(application({ email: 'c@example.com' }))).status, 409);
  await store().setDoc('careers', DEFAULT_CONTENT.careers);
  // Deleting an application's files removes them.
  await store().deleteFiles([photoId, resumeId]); assert.equal(await store().getFile(photoId), null);

  // Paid internship: a different form and inbox, closes itself at its deadline, shows up even on sites that saved careers earlier.
  const { jobIsOpen, DEFAULT_CONTENT: DC, LEGACY_JOB_IDS } = require(path.join(root, 'lib/content.ts')); const { normaliseContent } = require(path.join(root, 'lib/site.ts'));
  assert.equal(jobIsOpen({ open: true, deadline: '' }), true); assert.equal(jobIsOpen({ open: false, deadline: '' }), false);
  assert.equal(jobIsOpen({ open: true, deadline: '2026-12-25' }, new Date('2026-12-25T22:30:00Z')), true); // still the 25th in Lagos (UTC+1 → 23:30)
  assert.equal(jobIsOpen({ open: true, deadline: '2026-12-25' }, new Date('2026-12-25T23:30:00Z')), false); // 00:30 on the 26th in Lagos
  assert.equal(jobIsOpen({ open: true, opens: '2099-01-01', deadline: '' }), false); assert.equal(jobIsOpen({ open: true, opens: '2020-01-01', deadline: '2099-01-01' }), true); assert.equal(jobIsOpen({ open: true, opens: '2026-12-26', deadline: '' }, new Date('2026-12-25T22:30:00Z')), false); // opens on the 26th, Lagos time
  assert.equal(DC.careers.jobs[0].announce, true); assert.ok(DC.careers.jobs.filter(j => j.kind === 'job').every(j => !j.announce)); // only the internship announces by default
  const olderSite = normaliseContent({ careers: { ...DC.careers, jobs: DC.careers.jobs.filter(j => j.kind === 'job'), known: undefined } }).careers;
  assert.equal(olderSite.jobs[0].id, 'paid-internship-programme'); assert.equal(olderSite.jobs.length, 6); // added once for a site that saved earlier
  const removed = normaliseContent({ careers: { ...DC.careers, jobs: DC.careers.jobs.filter(j => j.kind === 'job'), known: [...LEGACY_JOB_IDS, 'paid-internship-programme'] } }).careers;
  assert.equal(removed.jobs.length, 5); // …but a removed one stays removed
  assert.equal(normaliseContent({}).careers.jobs[0].kind, 'internship');
  const open2099 = structuredClone(DC.careers); open2099.jobs[0].deadline = '2099-01-01'; await store().setDoc('careers', open2099);
  const internApp = (over = {}, skills = ['UI/UX Design', 'Data Analysis'], files = {}) => {
    const fd = new FormData();
    const f = { kind: 'internship', role: 'Paid Internship Programme', firstName: 'Kemi', lastName: 'Bello', email: 'kemi@example.com', phone: '+234 8012345678', gender: 'Female', institution: 'OAU', faculty: 'Technology', department: 'Computer Science', level: 'Undergraduate', gradYear: String(new Date().getFullYear() + 1), experience: 'Class projects', priorActivity: 'No', facilitating: 'I am willing to learn', availability: 'Yes, I am available all three days.', commuting: 'Ife', portfolio: 'https://example.com/me', consentConduct: 'yes', consentData: 'yes', consentAccurate: 'yes', consent: 'yes', submissionId: uuid(), ...over };
    const { availableDays = ['Friday', 'Saturday', 'Sunday'], ...rest } = f;
    for (const [k, v] of Object.entries(rest)) fd.set(k, v); for (const k of skills) fd.append('skills', k); for (const day of availableDays) fd.append('availableDays', day);
    fd.set('resume', new File([files.resume ?? pdf], 'cv.pdf', { type: 'application/pdf' }));
    if (files.photo !== null) fd.set('photo', new File([files.photo ?? jpeg], 'me.jpg', { type: 'image/jpeg' }));
    return new Request('http://localhost:3000/api/careers/apply', { method: 'POST', headers: { origin: 'http://localhost:3000' }, body: fd });
  };
  const jobsNow = (await store().listSubmissions({ form: 'career' })).total; const internBefore = sent.length; const iReq = internApp(); const iId = (await iReq.clone().formData()).get('submissionId');
  assert.equal((await apply(iReq)).status, 200);
  const iSub = await store().getSubmission(iId);
  assert.equal(iSub.form, 'internship'); assert.equal(iSub.summary, 'Paid Internship Programme'); assert.equal(iSub.name, 'Kemi Bello'); assert.ok(iSub.fields.find(f => f.key === 'skills').value.includes('UI/UX Design; Data Analysis'));
  assert.equal((await store().getFile(iSub.fields.find(f => f.key === 'resume').value)).contentType, 'application/pdf');
  assert.equal((await store().getFile(iSub.fields.find(f => f.key === 'photo').value)).contentType, 'image/jpeg'); // the photo is kept beside the CV
  assert.equal(sent.length, internBefore + 2); assert.ok(sent[internBefore].message.text.includes('form=internship')); assert.equal(sent[internBefore + 1].message.subject, 'We received your internship application');
  assert.equal((await store().listSubmissions({ form: 'career' })).total, jobsNow); // never lands in the job inbox
  const dupI = await apply(internApp({ email: 'KEMI@example.com' })); assert.equal((await dupI.json()).duplicate, true); assert.equal(sent.length, internBefore + 2);
  assert.equal((await apply(internApp({ email: 'b1@example.com' }, []))).status, 400); // no skills chosen
  assert.equal(iSub.fields.find(f => f.key === 'availableDays').value, 'Friday, Saturday, Sunday');
  assert.equal((await apply(internApp({ email: 'b5@example.com', availableDays: [] }))).status, 400); // no day chosen
  assert.equal((await apply(internApp({ email: 'b6@example.com', availableDays: ['Funday'] }))).status, 400); // not a day
  assert.equal((await apply(internApp({ email: 'b2@example.com' }, ['Other']))).status, 400); // "Other" needs saying what
  assert.equal((await apply(internApp({ email: 'b3@example.com', consentData: '' }))).status, 400);
  assert.equal((await apply(internApp({ email: 'b4@example.com', gradYear: '2001' }))).status, 400);
  assert.equal((await apply(internApp({ email: 'b5@example.com' }, ['Not a real skill']))).status, 400);
  assert.equal((await apply(internApp({ email: 'b6@example.com' }, undefined, { resume: jpeg }))).status, 415);
  assert.equal((await apply(internApp({ email: 'b9@example.com' }, undefined, { photo: null }))).status, 400); // the photo is required
  assert.equal((await apply(internApp({ email: 'b9@example.com' }, undefined, { photo: pdf }))).status, 415); // and must be a picture
  assert.equal((await apply(internApp({ email: 'b7@example.com', role: 'Computer Instructor' }))).status, 409); // a job isn't an internship
  assert.equal((await apply(internApp({ email: 'b8@example.com', website: 'spam' }))).status, 200);
  assert.equal((await store().listSubmissions({ form: 'internship' })).total, 1);
  const pastDeadline = structuredClone(DC.careers); pastDeadline.jobs[0].deadline = '2020-01-01'; await store().setDoc('careers', pastDeadline);
  assert.equal((await apply(internApp({ email: 'late@example.com' }))).status, 409); // closed by its own deadline
  await store().setDoc('careers', DC.careers);

  // Job applications with Cloudflare R2: browser uploads straight to the bucket (faked here), the server checks and files them.
  Object.assign(process.env, { R2_ACCOUNT_ID: 'acct123', R2_ACCESS_KEY_ID: 'AKIATEST', R2_SECRET_ACCESS_KEY: 'secret', R2_BUCKET: 'mpiitech-careers' });
  const bucket = new Map(); const realFetch = global.fetch;
  global.fetch = async (input, init = {}) => {
    const url = new URL(String(input)); const method = (init.method ?? 'GET').toUpperCase(); const h = new Headers(init.headers ?? {});
    assert.equal(url.host, 'acct123.r2.cloudflarestorage.com'); assert.ok(url.searchParams.get('X-Amz-Signature')?.length === 64);
    const key = decodeURIComponent(url.pathname).replace(/^\/mpiitech-careers\//, '');
    if (method === 'PUT' && h.get('x-amz-copy-source')) { const from = bucket.get(decodeURIComponent(h.get('x-amz-copy-source')).replace(/^\/mpiitech-careers\//, '')); if (!from) return new Response('', { status: 404 }); bucket.set(key, from); return new Response('', { status: 200 }); }
    if (method === 'PUT') { assert.ok(url.searchParams.get('X-Amz-SignedHeaders').includes('content-type')); bucket.set(key, { bytes: Buffer.from(await new Response(init.body).arrayBuffer()), type: h.get('content-type') }); return new Response('', { status: 200 }); }
    const obj = bucket.get(key);
    if (method === 'DELETE') { bucket.delete(key); return new Response(null, { status: 204 }); }
    if (!obj) return new Response('', { status: 404 });
    if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-length': String(obj.bytes.length), 'content-type': obj.type } });
    return new Response(obj.bytes.subarray(0, Number(/bytes=0-(\d+)/.exec(h.get('range') ?? '')?.[1] ?? obj.bytes.length - 1) + 1), { status: 206 });
  };
  const { POST: ticket } = require(path.join(root, 'app/api/careers/upload/route.ts'));
  const askUpload = body => ticket(new Request('http://localhost:3000/api/careers/upload', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' }, body: JSON.stringify(body) }));
  const browserUpload = async (kind, bytes, type, size = bytes.length) => {
    const grant = await askUpload({ kind, contentType: type, size }); assert.equal(grant.status, 200);
    const { key, url } = await grant.json(); assert.ok(/^pending\/[0-9a-f-]{36}\.(jpg|pdf)$/.test(key));
    assert.equal((await fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body: bytes })).status, 200); return key;
  };
  assert.equal((await askUpload({ kind: 'resume', contentType: 'image/png', size: 10 })).status, 415);
  assert.equal((await askUpload({ kind: 'resume', contentType: 'application/pdf', size: 11_000_000 })).status, 413);
  assert.equal((await askUpload({ kind: 'photo', contentType: 'image/gif', size: 10 })).status, 400);
  const r2App = (over, keys) => { const fd = new FormData(); const f = { firstName: 'Tunde', lastName: 'Ade', email: 'tunde@example.com', phone: '+234 8012345678', role: 'Program Coordinator', country: 'Nigeria', state: 'Lagos', city: 'Ikeja', dob: '1990-03-04', sex: 'Male', bio: 'Operations manager with six years running training programmes.', consent: 'yes', submissionId: uuid(), ...keys, ...over }; for (const [k, v] of Object.entries(f)) fd.set(k, v); fd.append('availableDays', 'Tuesday'); return new Request('http://localhost:3000/api/careers/apply', { method: 'POST', headers: { origin: 'http://localhost:3000' }, body: fd }); };
  const bigPdf = Buffer.concat([pdf, Buffer.alloc(6_000_000)]); // far over Vercel's limit, fine for R2
  const photoKey = await browserUpload('photo', jpeg, 'image/jpeg'); const resumeKey = await browserUpload('resume', bigPdf, 'application/pdf');
  const app = r2App({}, { photoKey, resumeKey }); const appId = (await app.clone().formData()).get('submissionId');
  assert.equal((await apply(app)).status, 200);
  const filed = await store().getSubmission(appId);
  assert.equal(filed.fields.find(f => f.key === 'photo').value, `applicants/${appId}/photo.jpg`); assert.equal(filed.fields.find(f => f.key === 'resume').value, `applicants/${appId}/resume.pdf`);
  assert.ok(bucket.has(`applicants/${appId}/resume.pdf`) && !bucket.has(photoKey) && !bucket.has(resumeKey)); // filed, and the waiting copies removed
  const r2 = require(path.join(root, 'lib/r2.ts')); const c = r2.r2Config();
  assert.ok(r2.downloadUrl(c, `applicants/${appId}/resume.pdf`, 'resume.pdf', true).includes('response-content-disposition=attachment'));
  // Problems: nothing uploaded, wrong content, oversized, made-up key
  assert.equal((await apply(r2App({ email: 'x1@example.com' }, { photoKey, resumeKey: 'pending/' + uuid() + '.pdf' }))).status, 400);
  const fakePhoto = await browserUpload('photo', pdf, 'image/jpeg'); const okResume = await browserUpload('resume', pdf, 'application/pdf');
  assert.equal((await apply(r2App({ email: 'x2@example.com' }, { photoKey: fakePhoto, resumeKey: okResume }))).status, 415); // a PDF renamed as a photo
  assert.equal((await apply(r2App({ email: 'x3@example.com' }, { photoKey: '../../etc/passwd', resumeKey: okResume }))).status, 400);
  assert.equal((await store().listSubmissions({ form: 'career' })).total, 2);
  await r2.remove(c, [`applicants/${appId}/photo.jpg`, `applicants/${appId}/resume.pdf`]); assert.ok(!bucket.has(`applicants/${appId}/photo.jpg`));
  await store().setDoc('careers', open2099);
  const cvKey = await browserUpload('resume', bigPdf, 'application/pdf'); const iFd = await internApp({ email: 'r2intern@example.com' }).formData(); iFd.delete('resume'); iFd.set('resumeKey', cvKey); iFd.delete('photo'); iFd.set('photoKey', await browserUpload('photo', jpeg, 'image/jpeg'));
  const r2Intern = await apply(new Request('http://localhost:3000/api/careers/apply', { method: 'POST', headers: { origin: 'http://localhost:3000' }, body: iFd })); assert.equal(r2Intern.status, 200);
  const r2Sub = (await store().listSubmissions({ form: 'internship', q: 'r2intern@' })).items[0]; assert.equal(r2Sub.fields.find(f => f.key === 'resume').value, `applicants/${r2Sub.id}/resume.pdf`); assert.ok(bucket.has(`applicants/${r2Sub.id}/resume.pdf`) && !bucket.has(cvKey)); assert.equal(r2Sub.fields.find(f => f.key === 'photo').value, `applicants/${r2Sub.id}/photo.jpg`);
  await store().setDoc('careers', DC.careers);
  global.fetch = realFetch; for (const k of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']) delete process.env[k];

  // Importing old applications from the Formidable export: careful CSV reading, statuses, repeat-safe, files fetched later.
  const imp = require(path.join(root, 'lib/formidable-import.ts'));
  const header = '"First Name","Last Name","Preferred Username","Select Role","Email Address","Phone no","State","City","Country","Date of birth","Sex","Short Bio","Profile Photo","Attach Resume","User ID","Job Status","Timestamp","Last Updated","Created By","Updated By","Entry Status","IP","ID","Key"';
  const old = (id, extra = {}) => { const v = { first: 'Test', last: 'Person', role: 'Computer Instructor', email: `t${id}@example.com`, phone: '08012345678', dob: '1995-05-05', bio: 'Line one, with a comma\nand a "quoted" second line', photo: `https://www.modakeke.org/?dpg_file=${id}1`, resume: `https://www.modakeke.org/?dpg_file=${id}2`, status: 'Under Review', ts: '2026-05-12 08:04:04', ...extra }; return `"${v.first}","${v.last}","user${id}","${v.role}","${v.email}","${v.phone}","Osun","Ife","Nigeria","${v.dob}","Male","${v.bio.replace(/"/g, '""')}","${v.photo}","${v.resume}","","${v.status}","${v.ts}","${v.ts}","","","0","1.2.3.4","${id}","k${id}"`; };
  const csv = [header, old(501), old(502, { status: 'Hired', phone: '7065800090' }), old(503, { status: '', dob: '2099-01-01' }), old(504, { role: 'Security Guard', email: 't501@example.com' }), ''].join('\n') + '\n"","","","","","","","","","","","","","","","","","","","","","","",""';
  assert.deepEqual(imp.parseCsv('a,"b,c"\n"x\ny","z""q"\n'), [['a', 'b,c'], ['x\ny', 'z"q']]);
  assert.equal(imp.normalisePhone('07065807095'), '+234 7065807095'); assert.equal(imp.normalisePhone('7065800090'), '+234 7065800090'); assert.equal(imp.normalisePhone('+44 7700 900123'), '+44 7700 900123');
  assert.equal(imp.legacyId('4030'), imp.legacyId('4030')); assert.notEqual(imp.legacyId('4030'), imp.legacyId('4031')); assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(imp.legacyId('4030')));
  const read = imp.readEntries(csv); assert.equal(read.entries.length, 4); assert.deepEqual(read.problems, []);
  const e502 = read.entries.find(e => e.oldId === '502').submission;
  assert.equal(e502.status, 'hired'); assert.equal(e502.fields.find(f => f.key === 'phone').value, '+234 7065800090'); assert.equal(e502.createdAt, '2026-05-12T07:04:04.000Z'); assert.ok(e502.fields.find(f => f.key === 'bio').value.includes('\nand a "quoted"'));
  assert.equal(read.entries.find(e => e.oldId === '503').submission.status, 'new'); assert.ok(read.entries.find(e => e.oldId === '503').warnings[0].includes('looks wrong'));
  assert.ok(imp.readEntries('a,b\n1,2').problems[0].includes('doesn’t look like'));
  const careerBefore = (await store().listSubmissions({ form: 'career' })).total;
  const pv = await imp.previewImport(csv); assert.equal(pv.fresh, 4); assert.equal(pv.byStatus.under_review, 2); assert.equal((await store().listSubmissions({ form: 'career' })).total, careerBefore); // a preview saves nothing
  const run1 = await imp.importEntries(csv); assert.equal(run1.added, 4); const run2 = await imp.importEntries(csv); assert.equal(run2.added, 0); assert.equal(run2.skipped, 4);
  assert.equal((await store().listSubmissions({ form: 'career' })).total, careerBefore + 4);
  // Files: found through the old site's public media API, checked by content, stored privately; failures are recorded, not fatal.
  const realFetch2 = global.fetch; const asked = [];
  global.fetch = async input => {
    const url = String(input); asked.push(url);
    const media = /wp-json\/wp\/v2\/media\/(\d+)$/.exec(url);
    if (media) return Response.json({ source_url: `https://www.modakeke.org/wp-content/uploads/formidable/21/f${media[1]}${media[1].endsWith('2') ? '.pdf' : '@-1429525142-scaled.jpg'}` });
    if (url.includes('/f5011@')) return new Response(Buffer.from('not an image at all'), { headers: { 'content-type': 'image/jpeg' } }); // 501's photo link is bad
    if (url.endsWith('.pdf')) return new Response(pdf, { headers: { 'content-type': 'application/pdf' } });
    if (url.endsWith('.jpg')) return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
    return new Response('', { status: 404 });
  };
  let prog; let rounds = 0; const failures = [];
  do { prog = await imp.fetchLegacyFiles(3); failures.push(...prog.failed); rounds++; } while (prog.remaining > 0 && rounds < 10);
  assert.equal(prog.remaining, 0); assert.equal(failures.length, 1); assert.ok(failures[0].problem.includes('not a JPG or PNG'));
  const filed2 = await store().getSubmission(imp.legacyId('502'));
  const ph2 = filed2.fields.find(f => f.key === 'photo').value; const rs2 = filed2.fields.find(f => f.key === 'resume').value;
  assert.ok((await store().getFile(ph2)).name.startsWith('applicant/') && (await store().getFile(rs2)).contentType === 'application/pdf'); // private, never /media
  assert.ok((await store().getSubmission(imp.legacyId('501'))).fields.some(f => f.key === 'photoError'));
  const askedBefore = asked.length; assert.equal((await imp.fetchLegacyFiles(3)).done, 0); assert.equal(asked.length, askedBefore); // nothing left to do, nothing requested
  assert.equal(await imp.oldSiteIsOpen(), true);
  assert.ok(asked.every(u => u.startsWith('https://www.modakeke.org/'))); // only ever the old site
  global.fetch = realFetch2;

  // The "I am human" check: off unless both keys are set; then a missing or failed token is refused, a passing one goes through.
  process.env.TURNSTILE_SECRET_KEY = 'secret-test';
  assert.equal((await post({ ...contact(), submissionId: uuid(), email: 'cap0@example.com' })).status, 200); // one key alone: still off
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'site-test';
  const realFetch3 = global.fetch; const verified = [];
  global.fetch = async (url, init) => { if (String(url).includes('turnstile/v0/siteverify')) { const token = new URLSearchParams(init.body).get('response'); verified.push(token); return new Response(JSON.stringify({ success: token === 'good' })); } return realFetch3(url, init); };
  assert.equal((await post({ ...contact(), submissionId: uuid(), email: 'cap1@example.com' })).status, 400); // no token
  assert.equal((await post({ ...contact(), submissionId: uuid(), email: 'cap2@example.com', captcha: 'bad' })).status, 400);
  assert.equal((await post({ ...contact(), submissionId: uuid(), email: 'cap3@example.com', captcha: 'good' })).status, 200);
  assert.equal((await post({ ...base(), kind: 'newsletter', submissionId: uuid(), email: 'cap4@example.com' })).status, 200); // the one-box forms keep the honeypot alone
  assert.equal((await apply(internApp({ email: 'cap5@example.com' }))).status, 400); // applications carry it too
  assert.deepEqual(verified, ['bad', 'good']);
  global.fetch = realFetch3; delete process.env.TURNSTILE_SECRET_KEY; delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  fs.rmSync(dataDir, { recursive: true, force: true });
  process.stdout.write('PASS: captcha, validation, consent, dates, options, origin, missing config, storage fallback, four form types, recipients, per-form routing, hidden fields, auto-reply, subscriber confirmations, duplicate sign-ups, job applications, direct R2 uploads, paid internship, old application import, active programmes, reply-to, zero computers, idempotency, retries, honeypot, provider failure, delivery log and subscriber notices. No emails sent.\n');
})().catch(error => { fs.rmSync(dataDir, { recursive: true, force: true }); process.stderr.write(String(error.stack || error) + '\n'); process.exitCode = 1; });

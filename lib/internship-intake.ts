// Server side of the paid internship application: checks the answers, files the CV, saves the application and sends the emails.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { PENDING_KEY, formatSize, limitsFor, readDays, sniff } from './careers';
import { fillTemplate, jobIsOpen } from './content';
import { sendEmail } from './email';
import { AVAILABILITY, CONSENTS, FACILITATING, GENDERS, LEVELS, OTHER_SKILL, SKILLS, YES_NO } from './internship';
import * as r2 from './r2';
import { r2Config } from './r2';
import { absoluteUrl } from './seo';
import { submissionText } from './form-validation';
import { tellPortalLater } from './portal-sync';
import { getContent } from './site';
import { newId, store, storageKind, type Submission, type SubmissionField } from './store';

const name = z.string().trim().min(1).max(60);
const optional = (max: number) => z.string().trim().max(max).optional().default('');
const schema = z.object({
  firstName: name, lastName: name, email: z.email().max(254), phone: z.string().trim().regex(/^\+\d{1,4} \d{4,14}$/), role: z.string().trim().min(1).max(120),
  gender: z.union([z.enum(GENDERS), z.literal('')]).optional().default(''),
  institution: z.string().trim().min(1).max(150), faculty: z.string().trim().min(1).max(120), department: z.string().trim().min(1).max(120),
  level: z.enum(LEVELS), gradYear: z.string().regex(/^\d{4}$/),
  skillsOther: optional(200), experience: optional(1500), priorActivity: z.enum(YES_NO), facilitating: z.enum(FACILITATING), availability: z.enum(AVAILABILITY),
  commuting: optional(150), portfolio: optional(1000),
  consentConduct: z.literal('yes'), consentData: z.literal('yes'), consentAccurate: z.literal('yes'),
  submissionId: z.uuid(), website: optional(200)
});
const LABELS: Record<string, string> = { firstName: 'first name', lastName: 'surname', phone: 'phone number', gradYear: 'expected graduation year', level: 'level of study', institution: 'institution', faculty: 'faculty', department: 'department', priorActivity: 'answer about previous experience', facilitating: 'answer about helping with training', availability: 'availability', consentConduct: 'declarations', consentData: 'declarations', consentAccurate: 'declarations' };

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function handleInternship(request: Request, form: FormData, text: Record<string, FormDataEntryValue>): Promise<NextResponse> {
  const parsed = schema.safeParse(text);
  if (!parsed.success) { const bad = String(parsed.error.issues[0]?.path[0] ?? 'details'); return fail(`Please check your ${LABELS[bad] ?? bad} and try again.`, 400); }
  const data = parsed.data;
  if (data.website) return NextResponse.json({ success: true }); // Honeypot: nothing stored or sent.
  const year = new Date().getFullYear();
  if (Number(data.gradYear) < year || Number(data.gradYear) > year + 10) return fail('Please check your expected graduation year and try again.', 400);
  const picked = form.getAll('skills').filter((v): v is string => typeof v === 'string');
  const allowed = new Set<string>([...SKILLS, OTHER_SKILL]);
  if (!picked.length || picked.some(s => !allowed.has(s))) return fail('Please choose at least one area you have skills or experience in.', 400);
  if (picked.includes(OTHER_SKILL) && !data.skillsOther) return fail('Please say which other area you have skills or experience in.', 400);
  const days = readDays(form.getAll('availableDays'));
  if (!days) return fail('Please choose at least one day you are available.', 400);

  const content = await getContent();
  const job = content.careers.jobs.find(j => j.kind === 'internship' && jobIsOpen(j) && j.title === data.role);
  if (!job) return fail('Applications for this programme have closed. Please refresh the page.', 409);

  // The photo and the CV arrive one of two ways: already in R2 (uploaded straight from the browser), or attached to this request.
  const bucket = r2Config(); const limits = limitsFor(Boolean(bucket)); const max = limits.resume;
  let photo: { key: string } | { bytes: Buffer }; let photoKind: 'jpeg' | 'png';
  if (bucket) {
    const key = String(text.photoKey ?? '');
    if (!PENDING_KEY.test(key) || !/\.(jpg|png)$/.test(key)) return fail('Please attach a profile photo.', 400);
    let found, kind;
    try { found = await r2.head(bucket, key); kind = found ? sniff(await r2.firstBytes(bucket, key)) : null; }
    catch (error) { console.error('R2 check failed:', error instanceof Error ? error.message : error); return fail('We could not check your photo. Please try again shortly.', 502); }
    if (!found) return fail('Your profile photo did not finish uploading. Please choose it again.', 400);
    if (found.size > limits.photo) return fail(`Your photo is too large (${formatSize(found.size)}). The limit is ${formatSize(limits.photo)}.`, 413);
    if (kind !== 'jpeg' && kind !== 'png') return fail('Your profile photo must be a JPG or PNG image.', 415);
    photo = { key }; photoKind = kind;
  } else {
    const file = form.get('photo');
    if (!(file instanceof File) || !file.size) return fail('Please attach a profile photo.', 400);
    if (file.size > limits.photo) return fail(`Your photo is too large (${formatSize(file.size)}). The limit is ${formatSize(limits.photo)}.`, 413);
    const bytes = Buffer.from(await file.arrayBuffer()); const kind = sniff(bytes);
    if (kind !== 'jpeg' && kind !== 'png') return fail('Your profile photo must be a JPG or PNG image.', 415);
    photo = { bytes }; photoKind = kind;
  }
  let source: { key: string } | { bytes: Buffer };
  if (bucket) {
    const key = String(text.resumeKey ?? '');
    if (!PENDING_KEY.test(key) || !key.endsWith('.pdf')) return fail('Please attach your CV as a PDF.', 400);
    let found, kind;
    try { found = await r2.head(bucket, key); kind = found ? sniff(await r2.firstBytes(bucket, key)) : null; }
    catch (error) { console.error('R2 check failed:', error instanceof Error ? error.message : error); return fail('We could not check your CV. Please try again shortly.', 502); }
    if (!found) return fail('Your CV did not finish uploading. Please choose it again.', 400);
    if (found.size > max) return fail(`Your CV is too large (${formatSize(found.size)}). The limit is ${formatSize(max)}.`, 413);
    if (kind !== 'pdf') return fail('Your CV must be a PDF file.', 415);
    source = { key };
  } else {
    const file = form.get('resume');
    if (!(file instanceof File) || !file.size) return fail('Please attach your CV as a PDF.', 400);
    if (file.size > max) return fail(`Your CV is too large (${formatSize(file.size)}). The limit is ${formatSize(max)}.`, 413);
    const bytes = Buffer.from(await file.arrayBuffer());
    if (sniff(bytes) !== 'pdf') return fail('Your CV must be a PDF file.', 415);
    source = { bytes };
  }

  if (storageKind() === 'none') return fail('Applications are temporarily unavailable. Please contact the center directly.', 503);
  const id = data.submissionId;
  if (await store().getSubmission(id)) return NextResponse.json({ success: true }); // Already received (retry).
  const email = data.email.trim().toLowerCase();
  const earlier = await store().listSubmissions({ form: 'internship', q: email, limit: 200 });
  if (earlier.items.some(s => s.email.trim().toLowerCase() === email && s.summary === job.title && s.status !== 'rejected')) return NextResponse.json({ success: true, duplicate: true });

  const now = new Date().toISOString(); const full = `${data.firstName} ${data.lastName}`;
  const skills = picked.map(s => s === OTHER_SKILL ? `Other: ${data.skillsOther}` : s).join('; ');
  const answers: SubmissionField[] = [
    { key: 'role', label: 'Programme applied for', value: job.title }, { key: 'firstName', label: 'First name', value: data.firstName }, { key: 'lastName', label: 'Surname', value: data.lastName },
    { key: 'email', label: 'Email address', value: data.email }, { key: 'phone', label: 'Phone / WhatsApp number', value: data.phone }, { key: 'gender', label: 'Gender', value: data.gender },
    { key: 'institution', label: 'Institution', value: data.institution }, { key: 'faculty', label: 'Faculty', value: data.faculty }, { key: 'department', label: 'Department', value: data.department },
    { key: 'level', label: 'Level of study', value: data.level }, { key: 'gradYear', label: 'Expected graduation year', value: data.gradYear },
    { key: 'skills', label: 'Skills and experience areas', value: skills }, { key: 'experience', label: 'Experience described', value: data.experience },
    { key: 'priorActivity', label: 'Previous volunteering or internship', value: data.priorActivity }, { key: 'facilitating', label: 'Comfortable helping with training', value: data.facilitating },
    { key: 'availability', label: 'Available Fri, Sat and Sun', value: data.availability }, { key: 'availableDays', label: 'Available days', value: days }, { key: 'commuting', label: 'Commuting from', value: data.commuting },
    { key: 'portfolio', label: 'Portfolio / work samples', value: data.portfolio }, { key: 'declarations', label: 'Declarations', value: `Accepted: ${Object.values(CONSENTS).length} of ${Object.values(CONSENTS).length} (conduct and safeguarding, data consent, accuracy)` }
  ];
  let ref: string; let photoRef: string; const made: string[] = [];
  const photoExt = photoKind === 'png' ? 'png' : 'jpg';
  try {
    if (bucket && 'key' in source && 'key' in photo) {
      ref = `applicants/${id}/resume.pdf`; photoRef = `applicants/${id}/photo.${photoExt}`;
      await r2.copy(bucket, source.key, ref); await r2.copy(bucket, photo.key, photoRef);
      await r2.remove(bucket, [source.key, photo.key]).catch(() => undefined); // the 1-day cleanup rule catches any left behind
    } else if ('bytes' in source && 'bytes' in photo) {
      ref = newId(); photoRef = newId(); made.push(ref, photoRef);
      await store().putFile({ id: ref, name: `applicant/cv-${full.replace(/[^\w]+/g, '-').slice(0, 60)}.pdf`, contentType: 'application/pdf', size: source.bytes.length, data: source.bytes, createdAt: now });
      await store().putFile({ id: photoRef, name: `applicant/photo.${photoExt}`, contentType: photoKind === 'png' ? 'image/png' : 'image/jpeg', size: photo.bytes.length, data: photo.bytes, createdAt: now });
    } else throw new Error('Unexpected file source');
    const submission: Submission = { id, createdAt: now, updatedAt: now, form: 'internship', status: 'new', name: full, email: data.email, summary: job.title, fields: [...answers, { key: 'photo', label: 'Profile photo', value: photoRef }, { key: 'resume', label: 'CV', value: ref }], notes: '', emailStatus: 'pending' };
    await store().addSubmission(submission);
  } catch (error) {
    await store().deleteFiles(made).catch(() => undefined);
    if (bucket) await r2.remove(bucket, [`applicants/${id}/resume.pdf`, `applicants/${id}/photo.jpg`, `applicants/${id}/photo.png`]).catch(() => undefined);
    console.error('Could not store internship application:', error instanceof Error ? error.message : error);
    return fail('We could not save your application. Please try again shortly.', 500);
  }
  tellPortalLater(id); // it is handled on the portal's Recruitment page; the applicant does not wait for it

  const link = absoluteUrl(content, `/admin/submissions?form=internship&open=${id}`, new URL(request.url).origin);
  const subject = `${content.branding.siteName} — New internship application: ${full}`;
  const sent = await sendEmail({ kind: 'internship', subject, text: `${submissionText(subject, answers, `${content.branding.siteName} careers page`)}\n\nPhoto, CV and full details: ${link}`, replyTo: data.email, idempotencyKey: `mpiitech-${id}` });
  await store().updateSubmission(id, { emailStatus: sent.ok ? 'sent' : sent.reason }).catch(() => undefined);
  const confirm = content.messages.internshipConfirm;
  if (confirm.enabled && confirm.subject.trim()) {
    const fill = (t: string) => fillTemplate(t, { name: data.firstName, role: job.title, siteName: content.branding.siteName });
    await sendEmail({ kind: 'internship-autoreply', to: [data.email], subject: fill(confirm.subject), text: fill(confirm.body), idempotencyKey: `mpiitech-${id}-ack` });
  }
  return NextResponse.json({ success: true });
}

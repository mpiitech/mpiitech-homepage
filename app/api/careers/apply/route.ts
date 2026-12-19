import { NextResponse } from 'next/server';
import { z } from 'zod';
import { COUNTRY_NAMES } from '@/lib/countries';
import { BODY_MAX_BYTES, MIN_AGE, PENDING_KEY, SEXES, ageOn, formatSize, limitsFor, readDays, sniff } from '@/lib/careers';
import { fillTemplate, jobIsOpen } from '@/lib/content';
import { handleInternship } from '@/lib/internship-intake';
import { CAPTCHA_FIELD, captchaProblem } from '@/lib/captcha';
import { sendEmail } from '@/lib/email';
import * as r2 from '@/lib/r2';
import { r2Config } from '@/lib/r2';
import { absoluteUrl } from '@/lib/seo';
import { submissionText } from '@/lib/form-validation';
import { tellPortalLater } from '@/lib/portal-sync';
import { getContent } from '@/lib/site';
import { newId, store, storageKind, type Submission, type SubmissionField } from '@/lib/store';

export const runtime = 'nodejs';

const name = z.string().trim().min(1).max(60);
const fields = z.object({
  firstName: name, lastName: name, email: z.email().max(254),
  phone: z.string().trim().regex(/^\+\d{1,4} \d{4,14}$/),
  role: z.string().trim().min(1).max(120),
  country: z.enum(COUNTRY_NAMES as [string, ...string[]]),
  state: z.string().trim().min(1).max(80), city: z.string().trim().min(1).max(80),
  dob: z.string().refine(v => { const a = ageOn(v); return a !== null && a >= MIN_AGE && a <= 90; }),
  sex: z.enum(SEXES), bio: z.string().trim().min(20).max(1500),
  consent: z.literal('yes'), submissionId: z.uuid(), website: z.string().max(200).optional().default('')
});

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  try {
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) return fail('Please submit using this website.', 403);
    if (Number(request.headers.get('content-length') ?? 0) > BODY_MAX_BYTES + 100_000) return fail(`Your files are too large. Use a photo under ${formatSize(limitsFor(false).photo)} and a PDF under ${formatSize(limitsFor(false).resume)}.`, 413);
    let form: FormData;
    try { form = await request.formData(); } catch { return fail('We could not read your application. Please try again.', 400); }

    const text = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
    if (!text.website) { const problem = await captchaProblem(text[CAPTCHA_FIELD], request); if (problem) return fail(problem, 400); }
    if (text.kind === 'internship') return handleInternship(request, form, text); // students apply with a different form
    const parsed = fields.safeParse(text);
    if (!parsed.success) {
      const bad = parsed.error.issues[0]?.path[0];
      const names: Record<string, string> = { dob: 'date of birth', bio: 'short bio (at least 20 characters)', phone: 'phone number', firstName: 'first name', lastName: 'surname', consent: 'consent box' };
      return fail(`Please check your ${names[String(bad)] ?? String(bad ?? 'details')} and try again.`, 400);
    }
    const data = parsed.data;
    if (data.website) return NextResponse.json({ success: true }); // Honeypot: nothing stored or sent.
    const days = readDays(form.getAll('availableDays'));
    if (!days) return fail('Please choose at least one day you are available.', 400);

    const content = await getContent();
    const job = content.careers.jobs.find(j => j.kind === 'job' && jobIsOpen(j) && j.title === data.role);
    if (!job) return fail('This role is no longer open for applications. Please refresh the page.', 409);

    // Files arrive one of two ways: already in R2 (the browser uploaded them directly), or attached to this request.
    const bucket = r2Config();
    const limits = limitsFor(Boolean(bucket));
    const tooBig = (what: string, size: number, max: number) => fail(`Your ${what} is too large (${formatSize(size)}). The limit is ${formatSize(max)}.`, 413);
    let photoSource: { key: string } | { bytes: Buffer }; let resumeSource: { key: string } | { bytes: Buffer }; let photoKind: 'jpeg' | 'png' | null;
    if (bucket) {
      const photoKey = String(text.photoKey ?? ''); const resumeKey = String(text.resumeKey ?? '');
      if (!PENDING_KEY.test(photoKey) || !/\.(jpg|png)$/.test(photoKey)) return fail('Please attach a profile photo.', 400);
      if (!PENDING_KEY.test(resumeKey) || !resumeKey.endsWith('.pdf')) return fail('Please attach your résumé as a PDF.', 400);
      let photoHead, resumeHead; let resumeKind: ReturnType<typeof sniff>;
      try { [photoHead, resumeHead] = await Promise.all([r2.head(bucket, photoKey), r2.head(bucket, resumeKey)]); }
      catch (error) { console.error('R2 check failed:', error instanceof Error ? error.message : error); return fail('We could not check your files. Please try again shortly.', 502); }
      if (!photoHead) return fail('Your profile photo did not finish uploading. Please choose it again.', 400);
      if (!resumeHead) return fail('Your résumé did not finish uploading. Please choose it again.', 400);
      if (photoHead.size > limits.photo) return tooBig('photo', photoHead.size, limits.photo);
      if (resumeHead.size > limits.resume) return tooBig('résumé', resumeHead.size, limits.resume);
      try { photoKind = sniff(await r2.firstBytes(bucket, photoKey)) as typeof photoKind; resumeKind = sniff(await r2.firstBytes(bucket, resumeKey)); }
      catch (error) { console.error('R2 read failed:', error instanceof Error ? error.message : error); return fail('We could not check your files. Please try again shortly.', 502); }
      if (photoKind !== 'jpeg' && photoKind !== 'png') return fail('Your profile photo must be a JPG or PNG image.', 415);
      if (resumeKind !== 'pdf') return fail('Your résumé must be a PDF file.', 415);
      photoSource = { key: photoKey }; resumeSource = { key: resumeKey };
    } else {
      const photo = form.get('photo'); const resume = form.get('resume');
      if (!(photo instanceof File) || !photo.size) return fail('Please attach a profile photo.', 400);
      if (!(resume instanceof File) || !resume.size) return fail('Please attach your résumé as a PDF.', 400);
      if (photo.size > limits.photo) return tooBig('photo', photo.size, limits.photo);
      if (resume.size > limits.resume) return tooBig('résumé', resume.size, limits.resume);
      const photoBytes = Buffer.from(await photo.arrayBuffer()); const resumeBytes = Buffer.from(await resume.arrayBuffer());
      photoKind = sniff(photoBytes) as typeof photoKind;
      if (photoKind !== 'jpeg' && photoKind !== 'png') return fail('Your profile photo must be a JPG or PNG image.', 415);
      if (sniff(resumeBytes) !== 'pdf') return fail('Your résumé must be a PDF file.', 415);
      photoSource = { bytes: photoBytes }; resumeSource = { bytes: resumeBytes };
    }

    // Applications are kept in the dashboard, with their files; there is nowhere to keep them without storage.
    if (storageKind() === 'none') return fail('Applications are temporarily unavailable. Please contact the center directly.', 503);
    const id = data.submissionId;
    if (await store().getSubmission(id)) return NextResponse.json({ success: true }); // Already received (retry).
    const email = data.email.trim().toLowerCase();
    const earlier = await store().listSubmissions({ form: 'career', q: email, limit: 200 });
    if (earlier.items.some(s => s.email.trim().toLowerCase() === email && s.summary === job.title && s.status !== 'rejected')) {
      return NextResponse.json({ success: true, duplicate: true });
    }

    const now = new Date().toISOString();
    const full = `${data.firstName} ${data.lastName}`;
    const answers: SubmissionField[] = [
      { key: 'role', label: 'Role applied for', value: job.title }, { key: 'firstName', label: 'First name', value: data.firstName }, { key: 'lastName', label: 'Surname', value: data.lastName },
      { key: 'email', label: 'Email address', value: data.email }, { key: 'phone', label: 'Phone / WhatsApp number', value: data.phone },
      { key: 'country', label: 'Country', value: data.country }, { key: 'state', label: 'State', value: data.state }, { key: 'city', label: 'City', value: data.city },
      { key: 'dob', label: 'Date of birth', value: data.dob }, { key: 'sex', label: 'Sex', value: data.sex }, { key: 'availableDays', label: 'Available days', value: days }, { key: 'bio', label: 'Short bio', value: data.bio }
    ];
    // Private files: in R2 under applicants/, or in the database with names starting "applicant/" (which keeps them out of /media).
    let photoRef: string; let resumeRef: string; const made: string[] = [];
    try {
      const photoExt = photoKind === 'png' ? 'png' : 'jpg';
      if (bucket && 'key' in photoSource && 'key' in resumeSource) {
        photoRef = `applicants/${id}/photo.${photoExt}`; resumeRef = `applicants/${id}/resume.pdf`;
        await r2.copy(bucket, photoSource.key, photoRef); await r2.copy(bucket, resumeSource.key, resumeRef);
        await r2.remove(bucket, [photoSource.key, resumeSource.key]).catch(() => undefined); // the 1-day cleanup rule catches any left behind
      } else if ('bytes' in photoSource && 'bytes' in resumeSource) {
        photoRef = newId(); resumeRef = newId(); made.push(photoRef, resumeRef);
        await store().putFile({ id: photoRef, name: `applicant/photo.${photoExt}`, contentType: photoKind === 'png' ? 'image/png' : 'image/jpeg', size: photoSource.bytes.length, data: photoSource.bytes, createdAt: now });
        await store().putFile({ id: resumeRef, name: `applicant/resume-${full.replace(/[^\w]+/g, '-').slice(0, 60)}.pdf`, contentType: 'application/pdf', size: resumeSource.bytes.length, data: resumeSource.bytes, createdAt: now });
      } else throw new Error('Unexpected file source');
      const submission: Submission = {
        id, createdAt: now, updatedAt: now, form: 'career', status: 'new', name: full, email: data.email, summary: job.title,
        fields: [...answers, { key: 'photo', label: 'Profile photo', value: photoRef }, { key: 'resume', label: 'Résumé', value: resumeRef }], notes: '', emailStatus: 'pending'
      };
      await store().addSubmission(submission);
    } catch (error) {
      await store().deleteFiles(made).catch(() => undefined);
      if (bucket) await r2.remove(bucket, [`applicants/${id}/photo.jpg`, `applicants/${id}/photo.png`, `applicants/${id}/resume.pdf`]).catch(() => undefined);
      console.error('Could not store application:', error instanceof Error ? error.message : error);
      return fail('We could not save your application. Please try again shortly.', 500);
    }
    tellPortalLater(id); // it is handled on the portal's Recruitment page; the applicant does not wait for it

    const link = absoluteUrl(content, `/admin/submissions?form=career&open=${id}`, new URL(request.url).origin);
    const subject = `${content.branding.siteName} — New application: ${job.title} (${full})`;
    const sent = await sendEmail({ kind: 'career', subject, text: `${submissionText(subject, answers, `${content.branding.siteName} careers page`)}\n\nProfile photo and résumé: ${link}`, replyTo: data.email, idempotencyKey: `mpiitech-${id}` });
    await store().updateSubmission(id, { emailStatus: sent.ok ? 'sent' : sent.reason }).catch(() => undefined);

    const confirm = content.messages.applicationConfirm;
    if (confirm.enabled && confirm.subject.trim()) {
      const fill = (t: string) => fillTemplate(t, { name: data.firstName, role: job.title, siteName: content.branding.siteName });
      await sendEmail({ kind: 'career-autoreply', to: [data.email], subject: fill(confirm.subject), text: fill(confirm.body), idempotencyKey: `mpiitech-${id}-ack` });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Application failed:', error instanceof Error ? error.message : error);
    return fail('We could not send your application. Please try again shortly.', 500);
  }
}

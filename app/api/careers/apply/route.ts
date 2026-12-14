import { NextResponse } from 'next/server';
import { z } from 'zod';
import { COUNTRY_NAMES } from '@/lib/countries';
import { BODY_MAX_BYTES, MIN_AGE, PHOTO_MAX_BYTES, RESUME_MAX_BYTES, SEXES, ageOn, formatSize, sniff } from '@/lib/careers';
import { fillTemplate } from '@/lib/content';
import { sendEmail } from '@/lib/email';
import { absoluteUrl } from '@/lib/seo';
import { submissionText } from '@/lib/form-validation';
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
    if (Number(request.headers.get('content-length') ?? 0) > BODY_MAX_BYTES + 100_000) return fail(`Your files are too large. Use a photo under ${formatSize(PHOTO_MAX_BYTES)} and a PDF under ${formatSize(RESUME_MAX_BYTES)}.`, 413);
    let form: FormData;
    try { form = await request.formData(); } catch { return fail('We could not read your application. Please try again.', 400); }

    const text = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
    const parsed = fields.safeParse(text);
    if (!parsed.success) {
      const bad = parsed.error.issues[0]?.path[0];
      const names: Record<string, string> = { dob: 'date of birth', bio: 'short bio (at least 20 characters)', phone: 'phone number', firstName: 'first name', lastName: 'surname', consent: 'consent box' };
      return fail(`Please check your ${names[String(bad)] ?? String(bad ?? 'details')} and try again.`, 400);
    }
    const data = parsed.data;
    if (data.website) return NextResponse.json({ success: true }); // Honeypot: nothing stored or sent.

    const content = await getContent();
    const job = content.careers.jobs.find(j => j.open && j.title === data.role);
    if (!job) return fail('This role is no longer open for applications. Please refresh the page.', 409);

    const photo = form.get('photo'); const resume = form.get('resume');
    if (!(photo instanceof File) || !photo.size) return fail('Please attach a profile photo.', 400);
    if (!(resume instanceof File) || !resume.size) return fail('Please attach your résumé as a PDF.', 400);
    if (photo.size > PHOTO_MAX_BYTES) return fail(`Your photo is too large (${formatSize(photo.size)}). The limit is ${formatSize(PHOTO_MAX_BYTES)}.`, 413);
    if (resume.size > RESUME_MAX_BYTES) return fail(`Your résumé is too large (${formatSize(resume.size)}). The limit is ${formatSize(RESUME_MAX_BYTES)}.`, 413);
    const photoBytes = Buffer.from(await photo.arrayBuffer()); const resumeBytes = Buffer.from(await resume.arrayBuffer());
    const photoKind = sniff(photoBytes);
    if (photoKind !== 'jpeg' && photoKind !== 'png') return fail('Your profile photo must be a JPG or PNG image.', 415);
    if (sniff(resumeBytes) !== 'pdf') return fail('Your résumé must be a PDF file.', 415);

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
    const photoId = newId(); const resumeId = newId();
    const full = `${data.firstName} ${data.lastName}`;
    const answers: SubmissionField[] = [
      { key: 'role', label: 'Role applied for', value: job.title }, { key: 'firstName', label: 'First name', value: data.firstName }, { key: 'lastName', label: 'Surname', value: data.lastName },
      { key: 'email', label: 'Email address', value: data.email }, { key: 'phone', label: 'Phone / WhatsApp number', value: data.phone },
      { key: 'country', label: 'Country', value: data.country }, { key: 'state', label: 'State', value: data.state }, { key: 'city', label: 'City', value: data.city },
      { key: 'dob', label: 'Date of birth', value: data.dob }, { key: 'sex', label: 'Sex', value: data.sex }, { key: 'bio', label: 'Short bio', value: data.bio }
    ];
    // Private files: the names start with "applicant/", which keeps them out of the public /media address.
    try {
      await store().putFile({ id: photoId, name: `applicant/photo.${photoKind === 'png' ? 'png' : 'jpg'}`, contentType: photoKind === 'png' ? 'image/png' : 'image/jpeg', size: photoBytes.length, data: photoBytes, createdAt: now });
      await store().putFile({ id: resumeId, name: `applicant/resume-${full.replace(/[^\w]+/g, '-').slice(0, 60)}.pdf`, contentType: 'application/pdf', size: resumeBytes.length, data: resumeBytes, createdAt: now });
      const submission: Submission = {
        id, createdAt: now, updatedAt: now, form: 'career', status: 'new', name: full, email: data.email, summary: job.title,
        fields: [...answers, { key: 'photo', label: 'Profile photo', value: photoId }, { key: 'resume', label: 'Résumé', value: resumeId }], notes: '', emailStatus: 'pending'
      };
      await store().addSubmission(submission);
    } catch (error) {
      await store().deleteFiles([photoId, resumeId]).catch(() => undefined);
      console.error('Could not store application:', error instanceof Error ? error.message : error);
      return fail('We could not save your application. Please try again shortly.', 500);
    }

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

'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { updateTag } from 'next/cache';
import { z } from 'zod';
import {
  SESSION_COOKIE, UnauthorisedError, checkCredentials, clearLoginAttempts, createSessionValue, loginRateLimited, requireAdmin, adminConfigured
} from '@/lib/auth';
import { APPLY_METHODS, DEFAULT_CONTENT, LEGACY_JOB_IDS, PATHWAY_ART, PATHWAY_COLORS, SKILL_ICONS, applyLink, fillTemplate, slugify, splitList, type ContentKey, type SiteContent } from '@/lib/content';
import { getEmailConfig, isEmail, refreshDeliveryStatus, sendBulk, sendEmail } from '@/lib/email';
import { absoluteUrl } from '@/lib/seo';
import { r2Config, remove as r2Remove } from '@/lib/r2';
import { isEmbedUrl, isMapsLink, resolveMapsLink } from '@/lib/maps';
import { programmeSubscribers } from '@/lib/subscribers';
import { CONTENT_TAG, getEmailSettings, loadContent, saveContent, saveEmailSettings } from '@/lib/site';
import { StorageUnavailableError, store, type SubmissionStatus } from '@/lib/store';

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

/* ---------- Sign in / out ---------- */
export async function login(_prev: { error: string } | null, form: FormData): Promise<{ error: string } | null> {
  if (!adminConfigured()) return { error: 'Admin access is not set up. Add ADMIN_PASSWORD to the environment variables and redeploy.' };
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'local';
  if (loginRateLimited(ip)) return { error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' };
  const ok = checkCredentials(String(form.get('username') ?? ''), String(form.get('password') ?? ''));
  if (!ok) { await new Promise(r => setTimeout(r, 400)); return { error: 'Incorrect username or password.' }; }
  clearLoginAttempts(ip);
  const session = createSessionValue();
  (await cookies()).set(SESSION_COOKIE, session.value, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', expires: session.expires });
  redirect('/admin');
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/admin/login');
}

/* ---------- Helpers ---------- */
/** An error whose message is safe to show in the dashboard. */
class ActionError extends Error {}

function describe(error: unknown): string {
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    const where = issue.path.filter(p => typeof p === 'string').join(' › ');
    return where ? `${where}: ${issue.message}` : issue.message;
  }
  if (error instanceof StorageUnavailableError || error instanceof UnauthorisedError || error instanceof ActionError) return error.message;
  console.error('Admin action failed:', error);
  return 'Something went wrong. Please try again.';
}

async function guarded(fn: () => Promise<string | void>): Promise<ActionResult> {
  try { await requireAdmin(); const message = await fn(); return { ok: true, message: message || 'Saved.' }; }
  catch (error) { return { ok: false, error: describe(error) }; }
}

async function saveSection<K extends ContentKey>(key: K, value: SiteContent[K]) {
  await saveContent(key, value);
  updateTag(CONTENT_TAG);
}

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
const required = (max: number) => text(max).min(1, 'This is required');
const link = z.string().trim().max(2000).refine(v => !v || v.startsWith('/') || /^https?:\/\/\S+$/i.test(v), 'Use a full https:// link or upload a file');
const emailOrEmpty = z.string().trim().max(254).refine(v => !v || isEmail(v), 'Enter a valid email address');
const emailList = z.string().trim().max(1000).refine(v => splitList(v).every(isEmail), 'Separate valid email addresses with commas');
// Accept either the verification code or the whole <meta … content="…"> tag.
const verification = text(400).transform(v => (v.match(/content\s*=\s*["']([^"']+)["']/i)?.[1] ?? v).trim()).pipe(text(200));

/* ---------- Branding ---------- */
const brandingSchema = z.object({
  siteName: required(80), tagline: text(120), logoUrl: link.pipe(z.string().min(1, 'A logo is required')), logoAlt: required(120),
  faviconUrl: link, heroImageUrl: link.pipe(z.string().min(1, 'A hero image is required')), heroImageAlt: required(200),
  heroCaption: text(120), heroCaptionLabel: text(80), topbarText: text(140), footerText: text(200), stickyHeader: z.boolean()
});
export async function saveBranding(input: unknown) {
  return guarded(async () => { await saveSection('branding', brandingSchema.parse(input)); });
}

/* ---------- SEO ---------- */
const pageSeoSchema = z.object({
  title: text(200), description: text(400), focusKeyphrase: text(100), ogTitle: text(200), ogDescription: text(400), ogImageUrl: link, noindex: z.boolean()
});
const seoSchema = z.object({
  siteUrl: z.string().trim().max(200).refine(v => !v || /^https?:\/\/[^\s/]+\/?$/i.test(v), 'Enter the site address only, e.g. https://www.mpiitech.com').transform(v => v.replace(/\/$/, '')),
  titleSeparator: text(5), allowIndexing: z.boolean(), defaultOgImageUrl: link, twitterHandle: text(50),
  googleVerification: verification, bingVerification: verification,
  pages: z.object({ home: pageSeoSchema, hire: pageSeoSchema, contact: pageSeoSchema }),
  schema: z.object({
    enabled: z.boolean(), type: text(60), name: text(120), telephone: text(60), email: emailOrEmpty, streetAddress: text(300),
    locality: text(120), region: text(120), country: text(60), sameAs: z.array(link.pipe(z.string().min(1))).max(20)
  })
});
export async function saveSeo(input: unknown) {
  return guarded(async () => { await saveSection('seo', seoSchema.parse(input)); });
}

/* ---------- Custom code ---------- */
const codeSchema = z.object({ head: z.string().max(30000), bodyStart: z.string().max(30000), bodyEnd: z.string().max(30000) });
export async function saveCode(input: unknown) {
  return guarded(async () => { await saveSection('code', codeSchema.parse(input)); });
}

/* ---------- Pathways ---------- */
const pathwaySchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9-]{1,80}$/), title: required(120), description: required(600), details: text(2000),
  skills: z.array(z.object({ title: text(200), description: text(300), icon: z.enum(SKILL_ICONS) })).max(20).transform(list => list.filter(x => x.title)),
  image: link, imageAlt: text(200), color: z.enum(PATHWAY_COLORS), art: z.enum(PATHWAY_ART), featured: z.boolean(), visible: z.boolean(), notify: z.boolean(), active: z.boolean(), applyUrl: link,
  applyMethod: z.enum(APPLY_METHODS), howToApply: text(3000), fee: text(120),
  startDate: z.string().trim().refine(v => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Choose a valid date'),
  deadline: z.string().trim().refine(v => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Choose a valid date')
});
const pathwaysSchema = z.array(pathwaySchema).max(30).superRefine((items, ctx) => {
  const titles = new Set<string>(); const ids = new Set<string>();
  items.forEach((p, i) => {
    if (titles.has(p.title.toLowerCase())) ctx.addIssue({ code: 'custom', message: `Two pathways are called “${p.title}”. Each title must be unique.`, path: [i, 'title'] });
    if (ids.has(p.id)) ctx.addIssue({ code: 'custom', message: 'Duplicate pathway id.', path: [i, 'id'] });
    titles.add(p.title.toLowerCase()); ids.add(p.id);
  });
});
export async function savePathways(input: unknown) {
  return guarded(async () => { await saveSection('pathways', pathwaysSchema.parse(input)); });
}

/* ---------- Careers ---------- */
const lines = (each: number) => z.array(z.string().trim().max(each)).max(30).transform(list => list.filter(Boolean));
const jobSchema = z.object({
  kind: z.enum(['job', 'internship']), deadline: z.string().trim().refine(v => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Choose a valid date'),
  opens: z.string().trim().refine(v => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Choose a valid date'), announce: z.boolean(), announcement: text(240),
  id: z.string().trim().regex(/^[a-z0-9-]{1,80}$/), title: required(120), summary: required(300), image: link, imageAlt: text(200), open: z.boolean(),
  location: text(120), benefits: lines(120), about: text(1200), overview: text(1200), responsibilities: lines(300), requirements: lines(300)
});
const careersSchema = z.object({
  eyebrow: text(80), heading: required(160), intro: text(600), closedNote: text(400),
  jobs: z.array(jobSchema).max(40).superRefine((items, ctx) => {
    const titles = new Set<string>(); const ids = new Set<string>();
    items.forEach((j, i) => {
      if (j.opens && j.deadline && j.opens > j.deadline) ctx.addIssue({ code: 'custom', message: `“${j.title}” opens after it closes. Check its dates.`, path: [i, 'opens'] });
      if (titles.has(j.title.toLowerCase())) ctx.addIssue({ code: 'custom', message: `Two roles are called “${j.title}”. Each title must be unique.`, path: [i, 'title'] });
      if (ids.has(j.id)) ctx.addIssue({ code: 'custom', message: 'Duplicate role id.', path: [i, 'id'] });
      titles.add(j.title.toLowerCase()); ids.add(j.id);
    });
  })
});
export async function saveCareers(input: unknown) {
  return guarded(async () => {
    const careers = careersSchema.parse(input);
    // A role added in the dashboard starts with a temporary id; give it an address made from its title.
    const taken = new Set(careers.jobs.filter(j => !/^role-[a-z0-9]+$/.test(j.id)).map(j => j.id));
    const jobs = careers.jobs.map(j => {
      if (!/^role-[a-z0-9]+$/.test(j.id)) return j;
      const base = slugify(j.title).slice(0, 70) || 'role'; let id = base; let n = 2;
      while (taken.has(id)) id = `${base}-${n++}`;
      taken.add(id); return { ...j, id };
    });
    const current = (await loadContent()).careers;
    const known = [...new Set([...current.known, ...LEGACY_JOB_IDS, ...DEFAULT_CONTENT.careers.jobs.map(j => j.id)])];
    await saveSection('careers', { ...careers, jobs, known });
  });
}

/* ---------- Forms ---------- */
const RESERVED = ['kind', 'consent', 'website', 'submissionId', 'programme'];
const fieldSchema = z.object({
  id: z.string().trim().min(1).max(80), key: z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/, 'Field keys use letters, numbers and underscores only'),
  label: required(300), type: z.enum(['text', 'email', 'tel', 'number', 'date', 'textarea', 'select', 'checkbox']),
  placeholder: text(200), help: text(300), required: z.boolean(), visible: z.boolean(),
  options: z.array(text(120)).max(50).transform(list => list.filter(Boolean)), width: z.enum(['half', 'full']),
  min: z.number().int().nullable().optional().default(null), max: z.number().int().nullable().optional().default(null), locked: z.boolean().optional().default(false)
});
const formSchema = z.object({
  id: z.enum(['enquiry', 'contact']), eyebrow: text(80), title: text(120), intro: text(1000),
  sections: z.array(z.object({ id: z.string().trim().min(1).max(80), title: text(120), fields: z.array(fieldSchema).max(40) })).min(1).max(10),
  consentText: required(500), submitLabel: required(60), successMessage: required(500), subject: required(200), recipients: emailList,
  checkDateOrder: z.boolean(), autoReply: z.object({ enabled: z.boolean(), subject: text(200), body: text(5000) })
}).superRefine((form, ctx) => {
  const fields = form.sections.flatMap(s => s.fields);
  const keys = new Set<string>();
  for (const f of fields) {
    if (keys.has(f.key)) ctx.addIssue({ code: 'custom', message: `The field key “${f.key}” is used twice.`, path: ['sections'] });
    if (RESERVED.includes(f.key)) ctx.addIssue({ code: 'custom', message: `“${f.key}” is a reserved field key.`, path: ['sections'] });
    if (f.type === 'select' && !f.options.length) ctx.addIssue({ code: 'custom', message: `Add at least one option to “${f.label}”.`, path: ['sections'] });
    keys.add(f.key);
  }
  for (const key of ['name', 'email']) if (!keys.has(key)) ctx.addIssue({ code: 'custom', message: `The form must keep its “${key}” field.`, path: ['sections'] });
  if (form.autoReply.enabled && !form.autoReply.subject) ctx.addIssue({ code: 'custom', message: 'Add a subject for the automatic reply.', path: ['autoReply', 'subject'] });
});
export async function saveForm(input: unknown) {
  return guarded(async () => {
    const form = formSchema.parse(input);
    // The name and email fields are needed for replies and the submissions inbox.
    for (const f of form.sections.flatMap(s => s.fields)) {
      if (f.key === 'email') Object.assign(f, { type: 'email', required: true, visible: true, locked: true });
      if (f.key === 'name') Object.assign(f, { required: true, visible: true, locked: true });
    }
    const forms = (await loadContent()).forms;
    await saveSection('forms', { ...forms, [form.id]: form });
  });
}

/* ---------- Contact page ---------- */
const contactSchema = z.object({
  eyebrow: text(80), heading: required(160), intro: text(600), address: text(500), phone: text(60), whatsapp: text(60), email: emailOrEmpty, hours: text(500),
  showMap: z.boolean(),
  mapEmbedUrl: z.string().trim().max(3000).transform(v => (v.match(/src\s*=\s*["']([^"']+)["']/i)?.[1] ?? v).replace(/&amp;/g, '&').trim())
    .refine(v => !v || /^https:\/\/\S+$/i.test(v), 'Paste a Google Maps link or “Embed a map” code')
});
export async function saveContact(input: unknown) {
  return guarded(async () => {
    const contact = contactSchema.parse(input);
    // A Share link (maps.app.goo.gl/…) can't be shown in a frame, so find the place it points at now.
    let mapPin = '';
    if (contact.mapEmbedUrl && isEmbedUrl(contact.mapEmbedUrl)) mapPin = contact.mapEmbedUrl;
    else if (contact.mapEmbedUrl) {
      if (!isMapsLink(contact.mapEmbedUrl)) throw new ActionError('That isn’t a Google Maps link. In Google Maps, tap Share and copy the link, or use Share → Embed a map → Copy HTML.');
      mapPin = await resolveMapsLink(contact.mapEmbedUrl) ?? '';
      if (!mapPin) throw new ActionError('Couldn’t find the place in that Google Maps link. Try Share → Embed a map → Copy HTML and paste that instead.');
    }
    await saveSection('contact', { ...contact, mapPin });
  });
}

/* ---------- Email ---------- */
const emailSettingsSchema = z.object({
  fromName: text(80), fromEmail: emailOrEmpty, recipients: emailList, apiKey: text(200).optional(), clearApiKey: z.boolean().optional()
});
export async function saveEmail(input: unknown) {
  return guarded(async () => {
    const v = emailSettingsSchema.parse(input);
    if (v.apiKey && !v.apiKey.startsWith('re_')) throw new ActionError('Resend API keys start with “re_”.');
    const current = await getEmailSettings();
    await saveEmailSettings({ fromName: v.fromName, fromEmail: v.fromEmail, recipients: v.recipients, apiKey: v.clearApiKey ? '' : v.apiKey || current.apiKey });
  });
}

export async function sendTestEmail(to: string) {
  return guarded(async () => {
    const config = await getEmailConfig();
    const recipients = to.trim() ? [to.trim()] : config.recipients;
    if (!recipients.length || !recipients.every(isEmail)) throw new ActionError('Enter a valid address to send the test to.');
    const result = await sendEmail({ kind: 'test', to: recipients, subject: 'MPIITECH — Test email', text: `This is a test email from the MPIITECH website admin dashboard.\n\nIf you can read this, email sending is working.\n\nSender: ${config.from}\nSent: ${new Date().toISOString()}` }, config);
    if (!result.ok) throw new ActionError(result.reason === 'not_configured' ? `Email is not configured: ${result.error}` : `Resend rejected the email: ${result.error}`);
    return `Test email accepted by Resend for ${recipients.join(', ')}. Check the inbox and the delivery log.`;
  });
}

export async function refreshEmailLog() {
  return guarded(async () => {
    const { items } = await store().listEmailLog({ limit: 25 });
    const updated = await refreshDeliveryStatus(items);
    return updated ? `Updated ${updated} email${updated === 1 ? '' : 's'}.` : 'Delivery statuses are up to date.';
  });
}

export async function clearEmailLog() {
  return guarded(async () => { await store().clearEmailLog(); return 'Delivery log cleared.'; });
}

/* ---------- Subscriber emails ---------- */
const templateSchema = z.object({ enabled: z.boolean(), subject: text(200), body: text(5000) });
const messagesSchema = z.object({ programmeConfirm: templateSchema, newsletterConfirm: templateSchema, programmeNotice: templateSchema, applicationConfirm: templateSchema, internshipConfirm: templateSchema });
export async function saveMessages(input: unknown) {
  return guarded(async () => { await saveSection('messages', messagesSchema.parse(input)); });
}

const noticeSchema = z.object({
  pathwayId: z.string().min(1).max(80), subject: required(200), body: required(5000),
  sendId: z.uuid(), testTo: z.string().trim().max(254).optional()
});

/** Sends the "applications are open" email to a test address, or to everyone still waiting. */
export async function notifySubscribers(input: { pathwayId: string; subject: string; body: string; sendId: string; testTo?: string; mode: 'test' | 'all' }) {
  return guarded(async () => {
    const v = noticeSchema.parse(input);
    const content = await loadContent();
    const pathway = content.pathways.find(p => p.id === v.pathwayId);
    if (!pathway) throw new ActionError('This programme no longer exists.');
    const values = { programme: pathway.title, siteName: content.branding.siteName, applyLink: absoluteUrl(content, applyLink(pathway)) };
    const subject = fillTemplate(v.subject, values);
    const body = fillTemplate(v.body, values);

    if (input.mode === 'test') {
      if (!v.testTo || !isEmail(v.testTo)) throw new ActionError('Enter a valid address to send the test to.');
      const result = await sendEmail({ kind: 'programme-notice-test', to: [v.testTo], subject: `[Test] ${subject}`, text: body });
      if (!result.ok) throw new ActionError(result.reason === 'not_configured' ? `Email is not configured: ${result.error}` : `Resend rejected the email: ${result.error}`);
      return `Test sent to ${v.testTo}. Nobody else was emailed.`;
    }

    const { waiting, waitingRequests } = await programmeSubscribers(pathway.title);
    if (!waiting.length) return 'Nobody is waiting for this programme, so nothing was sent.';
    const result = await sendBulk({ kind: 'programme-notice', subject, text: body, idempotencyKey: `mpiitech-notice-${v.sendId}` }, waiting);
    const reached = new Set(result.sent.map(e => e.toLowerCase()));
    for (const s of waitingRequests) if (reached.has(s.email.trim().toLowerCase())) await store().updateSubmission(s.id, { status: 'notified' });
    if (result.error && !result.sent.length) throw new ActionError(`Nothing was sent. ${result.error}`);
    if (result.error) throw new ActionError(`Sent to ${result.sent.length} of ${waiting.length} people, then Resend stopped: ${result.error}. The ${result.failed.length} not reached are still waiting; try again later to send to them.`);
    return `Sent to ${result.sent.length} ${result.sent.length === 1 ? 'person' : 'people'}. They are now marked as Notified.`;
  });
}

/* ---------- Submissions ---------- */
const statusSchema = z.enum(['new', 'in_progress', 'notified', 'closed', 'spam', 'under_review', 'interviewed', 'on_hold', 'hired', 'rejected']);
export async function updateSubmission(id: string, patch: { status?: SubmissionStatus; notes?: string }) {
  return guarded(async () => {
    const v = z.object({ status: statusSchema.optional(), notes: text(5000).optional() }).parse(patch);
    await store().updateSubmission(z.string().min(1).max(80).parse(id), v);
  });
}

export async function deleteSubmissions(ids: string[]) {
  return guarded(async () => {
    const list = z.array(z.string().min(1).max(80)).min(1).max(500).parse(ids);
    // Applicants' photos and CVs go with their application.
    const fileIds: string[] = []; const r2Keys: string[] = [];
    for (const id of list) {
      const s = await store().getSubmission(id);
      if (s?.form === 'career' || s?.form === 'internship') for (const f of s.fields) if ((f.key === 'photo' || f.key === 'resume') && f.value) (f.value.startsWith('applicants/') ? r2Keys : fileIds).push(f.value);
    }
    const bucket = r2Config();
    if (r2Keys.length) {
      if (!bucket) throw new ActionError('Cloudflare R2 is not set up, so these applicants’ files can’t be deleted. Nothing was deleted.');
      await r2Remove(bucket, r2Keys);
    }
    await store().deleteFiles(fileIds);
    await store().deleteSubmissions(list);
    return `Deleted ${list.length} submission${list.length === 1 ? '' : 's'}.`;
  });
}

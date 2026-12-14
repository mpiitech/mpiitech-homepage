import { NextResponse } from 'next/server';
import { PORTAL_FORMS, fromPortal, notFound } from '@/lib/portal-sync';
import { getContent } from '@/lib/site';
import { store } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FILE_KEYS = ['photo', 'resume'];
const NAME_KEYS = ['firstName', 'lastName', 'email', 'phone'];

/** For the portal only: one application as it was sent, and which files come with it. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!fromPortal(request)) return notFound();
  const { id } = await params;
  const s = await store().getSubmission(id);
  if (!s || !(PORTAL_FORMS as readonly string[]).includes(s.form)) return notFound();

  const value = (key: string) => s.fields.find(f => f.key === key)?.value ?? '';
  const kind = s.form === 'internship' ? 'internship' : 'job';
  const roleTitle = value('role') || s.summary;
  // The role is found by its title, which is what the application recorded. A role removed since is sent by title alone.
  const job = (await getContent()).careers.jobs.find(j => j.kind === kind && j.title === roleTitle);

  return NextResponse.json({
    id: s.id,
    form: s.form,
    status: s.status,
    notes: s.notes,
    createdAt: s.createdAt,
    firstName: value('firstName'),
    lastName: value('lastName'),
    email: value('email') || s.email,
    phone: value('phone'),
    role: { id: job?.id ?? null, title: roleTitle, kind, summary: job?.summary ?? '', location: job?.location ?? '' },
    answers: s.fields.filter(f => !FILE_KEYS.includes(f.key) && !NAME_KEYS.includes(f.key) && f.key !== 'role' && f.value)
      .map(f => ({ label: f.label, value: f.value })),
    files: s.fields.filter(f => FILE_KEYS.includes(f.key) && f.value).map(f => ({ key: f.key, label: f.label }))
  }, { headers: { 'Cache-Control': 'no-store' } });
}

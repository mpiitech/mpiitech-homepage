import { NextResponse } from 'next/server';
import { ENQUIRY_FORMS, fromPortal, notFound } from '@/lib/portal-sync';
import { store } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Shown on their own on the portal, so left out of the answers.
const OWN_KEYS = ['name', 'email', 'phone'];

/** For the portal only: one center hire enquiry or contact message, as it was sent. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!fromPortal(request)) return notFound();
  const { id } = await params;
  const s = await store().getSubmission(id);
  if (!s || !(ENQUIRY_FORMS as readonly string[]).includes(s.form)) return notFound();

  const value = (key: string) => s.fields.find(f => f.key === key)?.value ?? '';
  return NextResponse.json({
    id: s.id,
    form: s.form,
    status: s.status,
    createdAt: s.createdAt,
    name: s.name || value('name'),
    email: s.email || value('email'),
    phone: value('phone'),
    summary: s.summary,
    answers: s.fields.filter(f => !OWN_KEYS.includes(f.key) && f.value).map(f => ({ label: f.label, value: f.value }))
  }, { headers: { 'Cache-Control': 'no-store' } });
}

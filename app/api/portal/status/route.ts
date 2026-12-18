import { NextResponse } from 'next/server';
import { z } from 'zod';
import { statusesFor } from '@/app/admin/format';
import { HANDLED_ON_PORTAL, fromPortal, notFound } from '@/lib/portal-sync';
import { store, type SubmissionStatus } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ id: z.string().min(1).max(80), status: z.string().min(1).max(40) });

/**
 * For the portal only: an entry it brought in has moved there (picked up, closed, shortlisted, hired…), so this
 * site's copy follows and nobody has to tidy it here as well. Only an entry the portal works can be moved, and only
 * to a status that entry has here.
 */
export async function POST(request: Request) {
  if (!fromPortal(request)) return notFound();
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Send an id and a status.' }, { status: 400 });
  const { id, status } = parsed.data;
  const s = await store().getSubmission(id);
  if (!s || !(HANDLED_ON_PORTAL as readonly string[]).includes(s.form)) return notFound();
  if (!statusesFor(s.form).includes(status)) return NextResponse.json({ error: `“${status}” is not a status for this entry.` }, { status: 400 });
  if (s.status !== status) await store().updateSubmission(id, { status: status as SubmissionStatus });
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}

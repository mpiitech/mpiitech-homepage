import { NextResponse } from 'next/server';
import { ENQUIRY_FORMS, SETTLED_STATUSES, fromPortal, notFound } from '@/lib/portal-sync';
import { store } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * For the portal only: the center hire enquiries and contact messages still open here, newest first, so the
 * portal can bring in any it has not got (one it missed while it was down, or one sent before the two were joined).
 */
export async function GET(request: Request) {
  if (!fromPortal(request)) return notFound();
  const lists = await Promise.all(ENQUIRY_FORMS.map(form => store().listSubmissions({ form, limit: 500 })));
  const items = lists.flatMap(l => l.items)
    .filter(s => !SETTLED_STATUSES.includes(s.status))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(s => ({ id: s.id, form: s.form, createdAt: s.createdAt }));
  return NextResponse.json({ items }, { headers: { 'Cache-Control': 'no-store' } });
}

import { NextResponse } from 'next/server';
import { fromPortal, notFound } from '@/lib/portal-sync';
import { store } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * For the portal only: who asked to hear when a programme opens. Read by the portal each time its Programme
 * interest page is opened, rather than copied there, because the "now open" email is sent from this site's
 * admin and marks people notified here: one list, so the two cannot disagree about who is still waiting.
 */
export async function GET(request: Request) {
  if (!fromPortal(request)) return notFound();
  const { items } = await store().listSubmissions({ form: 'programme', limit: 10000 });
  return NextResponse.json({
    items: items
      .filter(s => s.status !== 'spam')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(s => ({ id: s.id, email: s.email, programme: s.summary, status: s.status, createdAt: s.createdAt }))
  }, { headers: { 'Cache-Control': 'no-store' } });
}

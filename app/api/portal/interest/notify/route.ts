import { NextResponse } from 'next/server';
import { z } from 'zod';
import { applyLink, fillTemplate, pathwayIsOpen } from '@/lib/content';
import { fromPortal, notFound } from '@/lib/portal-sync';
import { absoluteUrl } from '@/lib/seo';
import { loadContent } from '@/lib/site';
import { sendProgrammeNotice } from '@/lib/subscribers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// A long waiting list is sent in batches.
export const maxDuration = 60;

const bodySchema = z.object({ programme: z.string().trim().min(1).max(300), sendId: z.uuid() });

/**
 * For the portal only: “Tell them it’s open” on its Programme interest page. Sends this site’s own “now open”
 * email (Email & delivery log → the programme notice) to everybody still waiting for the programme, through the
 * same function as Pathways → Notify subscribers. Refused while the programme is not open on this site, because
 * the email says applications are open and links to how to apply.
 */
export async function POST(request: Request) {
  if (!fromPortal(request)) return notFound();
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, message: 'Say which programme.' }, { status: 400 });
  const content = await loadContent();
  const name = parsed.data.programme.toLowerCase();
  const pathway = content.pathways.find(p => p.title.trim().toLowerCase() === name);
  if (!pathway) return NextResponse.json({ ok: false, message: 'The website has no programme with that name any more, so nothing was sent.' });
  if (!pathwayIsOpen(pathway)) {
    return NextResponse.json({ ok: false, message: `${pathway.title} is not open for applications on the website yet. Open it in the website’s admin (Pathways → Active) first, so the email’s “Apply” link works. Nothing was sent.` });
  }

  const template = content.messages.programmeNotice;
  const values = { programme: pathway.title, siteName: content.branding.siteName, applyLink: absoluteUrl(content, applyLink(pathway)) };
  const result = await sendProgrammeNotice(pathway.title, {
    subject: fillTemplate(template.subject, values),
    text: fillTemplate(template.body, values),
    idempotencyKey: `mpiitech-notice-${parsed.data.sendId}`
  });
  const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
  if (!result.waiting) return NextResponse.json({ ok: true, sent: 0, message: 'Nobody is waiting for this programme now, so nothing was sent.' });
  if (result.error && !result.sent) return NextResponse.json({ ok: false, sent: 0, message: `Nothing was sent. ${result.error}` });
  if (result.error) return NextResponse.json({ ok: false, sent: result.sent, message: `Sent to ${result.sent} of ${result.waiting}, then the email service stopped. The ${people(result.failed)} not reached are still waiting; press again later to send to them.` });
  return NextResponse.json({ ok: true, sent: result.sent, message: `Sent to ${people(result.sent)}. They are marked as told on the website.` }, { headers: { 'Cache-Control': 'no-store' } });
}

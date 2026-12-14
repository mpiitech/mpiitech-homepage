import { PORTAL_FORMS, fromPortal, notFound } from '@/lib/portal-sync';
import { downloadUrl, r2Config } from '@/lib/r2';
import { store } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const APPLICANT_KEY = /^applicants\/[0-9a-f-]{36}\/(photo\.(jpg|png)|resume\.pdf)$/;

/**
 * For the portal only: an applicant's photo or CV. A file in R2 is handed over as a one-minute signed link
 * (a function's response cannot carry a 10 MB CV); one kept in the database is sent as it is.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; key: string }> }) {
  if (!fromPortal(request)) return notFound();
  const { id, key } = await params;
  if (key !== 'photo' && key !== 'resume') return notFound();
  const s = await store().getSubmission(id);
  if (!s || !(PORTAL_FORMS as readonly string[]).includes(s.form)) return notFound();
  const ref = s.fields.find(f => f.key === key)?.value ?? '';
  if (!ref) return notFound();

  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
  if (ref.startsWith('applicants/')) {
    const c = r2Config();
    if (!c || !APPLICANT_KEY.test(ref) || !ref.startsWith(`applicants/${id}/`)) return notFound();
    return new Response(null, { status: 302, headers: { ...headers, Location: downloadUrl(c, ref, ref.split('/').pop()!, true) } });
  }
  const file = await store().getFile(ref);
  if (!file) return notFound();
  return new Response(new Uint8Array(file.data), { headers: { ...headers, 'Content-Type': file.contentType, 'Content-Length': String(file.size) } });
}

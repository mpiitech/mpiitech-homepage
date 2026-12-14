import { isAdmin } from '@/lib/auth';
import { store } from '@/lib/store';

export const runtime = 'nodejs';

/** An applicant's photo or résumé. Only signed-in admins can open it, and it is never cached. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return new Response('Unauthorised', { status: 401 });
  const id = (await params).id;
  if (!/^[a-f0-9-]{36}$/.test(id)) return new Response('Not found', { status: 404 });
  const file = await store().getFile(id).catch(() => null);
  if (!file || !file.name.startsWith('applicant/')) return new Response('Not found', { status: 404 });
  const download = new URL(request.url).searchParams.has('download') || file.contentType === 'application/pdf';
  return new Response(new Uint8Array(file.data), { headers: {
    'Content-Type': file.contentType,
    'Content-Length': String(file.data.length),
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${file.name.slice('applicant/'.length).replace(/[^\w.-]/g, '_')}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
  } });
}

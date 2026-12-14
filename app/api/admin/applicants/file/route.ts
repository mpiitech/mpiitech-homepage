import { isAdmin } from '@/lib/auth';
import { downloadUrl, r2Config } from '@/lib/r2';

export const runtime = 'nodejs';

/** Opens an applicant's photo or résumé stored in R2. Only signed-in admins get the link, and it expires after a minute. */
export async function GET(request: Request) {
  if (!(await isAdmin())) return new Response('Unauthorised', { status: 401 });
  const c = r2Config();
  const key = new URL(request.url).searchParams.get('key') ?? '';
  if (!c || !/^applicants\/[0-9a-f-]{36}\/(photo\.(jpg|png)|resume\.pdf)$/.test(key)) return new Response('Not found', { status: 404 });
  const name = key.split('/').pop()!;
  return new Response(null, { status: 302, headers: { Location: downloadUrl(c, key, name, new URL(request.url).searchParams.has('download')), 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } });
}

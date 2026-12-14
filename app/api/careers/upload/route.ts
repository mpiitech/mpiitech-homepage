import { NextResponse } from 'next/server';
import { z } from 'zod';
import { limitsFor, formatSize } from '@/lib/careers';
import { newId } from '@/lib/store';
import { r2Config, uploadUrl } from '@/lib/r2';

export const runtime = 'nodejs';

const body = z.object({ kind: z.enum(['photo', 'resume']), contentType: z.enum(['image/jpeg', 'image/png', 'application/pdf']), size: z.number().int().positive() });
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' } as const;

/** Gives the browser a short-lived link to upload one applicant file straight to R2. The file waits in pending/ until the application is sent. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: 'Please submit using this website.' }, { status: 403 });
  const c = r2Config();
  if (!c) return NextResponse.json({ error: 'Direct uploads are not set up.' }, { status: 404 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid upload request.' }, { status: 400 });
  const { kind, contentType, size } = parsed.data;
  if ((kind === 'photo') !== contentType.startsWith('image/')) return NextResponse.json({ error: kind === 'photo' ? 'Your profile photo must be a JPG or PNG image.' : 'Your résumé must be a PDF file.' }, { status: 415 });
  const max = limitsFor(true)[kind];
  if (size > max) return NextResponse.json({ error: `That file is too large (${formatSize(size)}). The limit is ${formatSize(max)}.` }, { status: 413 });
  const key = `pending/${newId()}.${EXT[contentType]}`;
  return NextResponse.json({ key, url: uploadUrl(c, key, contentType) });
}

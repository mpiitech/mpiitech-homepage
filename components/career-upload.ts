// Browser-side helpers shared by the job and internship application forms.
import { PHOTO_MAX_BYTES } from '@/lib/careers';

/** Shrinks a photo to a web-sized JPEG, so a phone camera picture (often 4 to 8 MB) fits the upload limit. */
export async function preparePhoto(file: File): Promise<File> {
  if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error('Please choose a JPG or PNG photo.');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('That photo could not be read. Please choose another JPG or PNG.'); }
  const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not process the photo. Please try another browser.');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.78, 0.7, 0.6, 0.5]) {
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', quality));
    if (blob && blob.size <= PHOTO_MAX_BYTES * 0.9) return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  }
  throw new Error('That photo is too detailed to send. Please choose a simpler one.');
}

export type ApplyResult = { duplicate: boolean };

/** Sends the finished application (text fields, plus files unless they were uploaded straight to R2). */
export async function sendApplication(body: FormData): Promise<ApplyResult> {
  let response: Response;
  try { response = await fetch('/api/careers/apply', { method: 'POST', body }); } catch { throw new Error('We could not reach the server. Check your connection and try again.'); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Unable to send your application. Please try again.');
  return { duplicate: Boolean(result.duplicate) };
}

/** Sends one file straight to R2 and returns where it was put. */
export async function uploadDirect(kind: 'photo' | 'resume', file: File): Promise<string> {
  const contentType = kind === 'resume' ? 'application/pdf' : file.type;
  const ticket = await fetch('/api/careers/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, contentType, size: file.size }) }).catch(() => null);
  const grant = await ticket?.json().catch(() => ({}));
  if (!ticket || !ticket.ok) throw new Error(grant?.error || 'We could not start your upload. Please try again.');
  const put = await fetch(grant.url, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file }).catch(() => null);
  if (!put || !put.ok) throw new Error(`Your ${kind === 'photo' ? 'photo' : 'résumé'} could not be uploaded. Check your connection and try again.`);
  return grant.key as string;
}

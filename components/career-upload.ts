// Browser-side helpers shared by the job and internship application forms.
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

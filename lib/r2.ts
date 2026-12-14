// Cloudflare R2 file storage, used for job applicants' photos and résumés so they can be uploaded straight
// from the browser (bypassing Vercel's 4.5 MB request limit). Talks to R2's S3-compatible API with
// signed ("presigned") URLs, so no extra package is needed.
import { createHash, createHmac } from 'node:crypto';

export type R2Config = { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string };

/** The R2 settings from the environment, or null when R2 is not set up (applications are then kept in the database). */
export function r2Config(): R2Config | null {
  const { R2_ACCOUNT_ID: accountId, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey, R2_BUCKET: bucket } = process.env;
  return accountId && accessKeyId && secretAccessKey && bucket ? { accountId: accountId.trim(), accessKeyId: accessKeyId.trim(), secretAccessKey: secretAccessKey.trim(), bucket: bucket.trim() } : null;
}

const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();

type PresignOptions = {
  method: 'GET' | 'PUT' | 'HEAD' | 'DELETE'; host: string; path: string; region: string; accessKeyId: string; secretAccessKey: string;
  expires: number; headers?: Record<string, string>; query?: Record<string, string>; now?: Date;
};

/** AWS Signature V4 query-string signing. The signed headers (host plus any given) must be sent exactly as signed. */
export function presign(o: PresignOptions): string {
  const stamp = (o.now ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, ''); // 20130524T000000Z
  const day = stamp.slice(0, 8);
  const scope = `${day}/${o.region}/s3/aws4_request`;
  const headers: Record<string, string> = { host: o.host };
  for (const [k, v] of Object.entries(o.headers ?? {})) headers[k.toLowerCase()] = v.trim();
  const names = Object.keys(headers).sort();
  const query: Record<string, string> = { ...o.query, 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${o.accessKeyId}/${scope}`, 'X-Amz-Date': stamp, 'X-Amz-Expires': String(o.expires), 'X-Amz-SignedHeaders': names.join(';') };
  const canonicalQuery = Object.entries(query).map(([k, v]) => [enc(k), enc(v)]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('&');
  const canonical = [o.method, o.path, canonicalQuery, ...names.map(n => `${n}:${headers[n]}`), '', names.join(';'), 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${o.secretAccessKey}`, day), o.region), 's3'), 'aws4_request');
  return `https://${o.host}${o.path}?${canonicalQuery}&X-Amz-Signature=${hmac(key, toSign).toString('hex')}`;
}

function sign(c: R2Config, method: PresignOptions['method'], key: string, extra: Partial<PresignOptions> = {}) {
  return presign({ method, host: `${c.accountId}.r2.cloudflarestorage.com`, path: `/${c.bucket}/${key.split('/').map(enc).join('/')}`, region: 'auto', accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, expires: 300, ...extra });
}

/** A link the browser can PUT one file to, for the next 10 minutes. The Content-Type must match. */
export const uploadUrl = (c: R2Config, key: string, contentType: string) => sign(c, 'PUT', key, { expires: 600, headers: { 'content-type': contentType } });

/** A short-lived link to open or download a stored file. */
export const downloadUrl = (c: R2Config, key: string, filename: string, download: boolean) =>
  sign(c, 'GET', key, { expires: 60, query: { 'response-content-disposition': `${download ? 'attachment' : 'inline'}; filename="${filename.replace(/[^\w.-]/g, '_')}"` } });

/** Size and type of a stored file, or null if it is not there. */
export async function head(c: R2Config, key: string): Promise<{ size: number; contentType: string } | null> {
  const response = await fetch(sign(c, 'HEAD', key), { method: 'HEAD' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`R2 HEAD failed (${response.status})`);
  return { size: Number(response.headers.get('content-length') ?? 0), contentType: response.headers.get('content-type') ?? '' };
}

/** The first bytes of a stored file, to check what it really is. */
export async function firstBytes(c: R2Config, key: string, count = 16): Promise<Uint8Array> {
  const response = await fetch(sign(c, 'GET', key), { headers: { range: `bytes=0-${count - 1}` } });
  if (!response.ok) throw new Error(`R2 GET failed (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Stores a file in the bucket from the server. */
export async function put(c: R2Config, key: string, data: Uint8Array, contentType: string) {
  const response = await fetch(sign(c, 'PUT', key, { headers: { 'content-type': contentType } }), { method: 'PUT', headers: { 'content-type': contentType }, body: data as unknown as BodyInit });
  if (!response.ok) throw new Error(`R2 upload failed (${response.status})`);
}

/** Copies a file inside the bucket, without downloading it. */
export async function copy(c: R2Config, from: string, to: string) {
  const source = `/${c.bucket}/${from.split('/').map(enc).join('/')}`;
  const response = await fetch(sign(c, 'PUT', to, { headers: { 'x-amz-copy-source': source } }), { method: 'PUT', headers: { 'x-amz-copy-source': source } });
  if (!response.ok) throw new Error(`R2 copy failed (${response.status})`);
}

export async function remove(c: R2Config, keys: string[]) {
  await Promise.all(keys.map(async key => { const r = await fetch(sign(c, 'DELETE', key), { method: 'DELETE' }); if (!r.ok && r.status !== 404) throw new Error(`R2 delete failed (${r.status})`); }));
}

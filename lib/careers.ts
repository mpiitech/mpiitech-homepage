// Limits and checks shared by the job application form and its server endpoint.

// Vercel functions accept request bodies up to 4.5 MB in total, so the two files must fit together with the form's text.
export const PHOTO_MAX_BYTES = 1_200_000;
export const RESUME_MAX_BYTES = 3_000_000;
export const BODY_MAX_BYTES = 4_400_000;
// With Cloudflare R2 the files go straight from the browser to storage, so the limits are much larger.
export const DIRECT_PHOTO_MAX_BYTES = 5_000_000;
export const DIRECT_RESUME_MAX_BYTES = 10_000_000;
export const limitsFor = (direct: boolean) => direct ? { photo: DIRECT_PHOTO_MAX_BYTES, resume: DIRECT_RESUME_MAX_BYTES } : { photo: PHOTO_MAX_BYTES, resume: RESUME_MAX_BYTES };
export const PENDING_KEY = /^pending\/[0-9a-f-]{36}\.(jpg|png|pdf)$/;
export const MIN_AGE = 16;
export const SEXES = ['Male', 'Female'] as const;

export const formatSize = (bytes: number) => bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.round(bytes / 1000)} KB`;

/** What a file really is, from its first bytes: the name and type a browser reports can say anything. */
export function sniff(bytes: Uint8Array): 'jpeg' | 'png' | 'pdf' | null {
  const at = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (at(0xff, 0xd8, 0xff)) return 'jpeg';
  if (at(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (at(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'pdf';
  return null;
}

/** Whole years between a YYYY-MM-DD date and today, or null if it isn't a real past date. */
export function ageOn(dob: string, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  let age = today.getUTCFullYear() - y;
  if (today.getUTCMonth() + 1 < mo || (today.getUTCMonth() + 1 === mo && today.getUTCDate() < d)) age--;
  return age >= 0 ? age : null;
}

/** The days an applicant can pick on either application form, in the order they are always shown and stored. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/**
 * The days ticked on a form, checked and put back in week order, or null when none or an unknown one was sent.
 * Stored as one line ("Monday, Wednesday, Saturday") so the inbox and the portal show it like any other answer.
 */
export function readDays(values: unknown[]): string | null {
  const picked = new Set(values.filter((v): v is string => typeof v === 'string'));
  if (!picked.size || [...picked].some(d => !(WEEKDAYS as readonly string[]).includes(d))) return null;
  return WEEKDAYS.filter(d => picked.has(d)).join(', ');
}

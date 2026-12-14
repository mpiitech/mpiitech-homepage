// Job and internship applications are handled on the portal (Recruitment), not only in this site's inbox.
// This site still takes the application, because applying for a job needs no sign-in. Once it is saved here,
// the portal is told, and the portal comes back for the details and files over the routes under /api/portal.
// One shared secret, PORTAL_SYNC_SECRET, set on both projects. Without it nothing is sent and those routes
// answer 404, so the site carries on exactly as before.
import { createHash, timingSafeEqual } from 'node:crypto';
import { after } from 'next/server';
import { portalPage } from './content';

/** Entries the portal takes: staff roles and the paid internship. */
export const PORTAL_FORMS = ['career', 'internship'] as const;

/** Decided entries stay in this site's inbox as history; only open ones are offered to the portal. */
export const SETTLED_STATUSES = ['hired', 'rejected', 'closed', 'spam'];

export const portalSyncSecret = () => process.env.PORTAL_SYNC_SECRET?.trim() || '';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** True only when the request carries the shared secret. Compared in constant time. */
export function fromPortal(request: Request): boolean {
  const secret = portalSyncSecret();
  if (!secret) return false;
  const offered = request.headers.get('authorization') ?? '';
  return timingSafeEqual(digest(offered), digest(`Bearer ${secret}`));
}

/** The answer to anybody else: no door here. */
export const notFound = () => new Response('Not found', { status: 404 });

/**
 * Tells the portal a new application has arrived. Best effort: if the portal is down, the application is
 * still saved here, and "Bring in website applications" on the portal's Recruitment page picks it up later.
 */
export async function notifyPortal(id: string): Promise<void> {
  const secret = portalSyncSecret();
  if (!secret) return;
  try {
    const response = await fetch(portalPage('/api/website/applications'), {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(25_000)
    });
    if (!response.ok) console.error(`Portal did not take application ${id}: ${response.status}`);
  } catch (error) {
    console.error(`Could not reach the portal for application ${id}:`, error instanceof Error ? error.message : error);
  }
}

/** Sends the notice once the applicant has had their answer. Does nothing at all while the link is not set up. */
export function tellPortalLater(id: string) {
  if (!portalSyncSecret()) return;
  after(() => notifyPortal(id));
}

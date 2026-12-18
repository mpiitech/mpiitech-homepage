// Job and internship applications are handled on the portal (Recruitment), and center hire enquiries and
// contact messages on its Website enquiries page, not only in this site's inbox. This site still takes them,
// because none of them needs a sign-in. Once one is saved here, the portal is told, and the portal comes back
// for the details (and an application's files) over the routes under /api/portal. Programme interest is not
// sent: the portal reads that list from here when it is opened, because the "now open" email goes from here.
// One shared secret, PORTAL_SYNC_SECRET, set on both projects. Without it nothing is sent and those routes
// answer 404, so the site carries on exactly as before.
import { createHash, timingSafeEqual } from 'node:crypto';
import { after } from 'next/server';
import { portalPage } from './content';

/** Entries the portal's Recruitment takes: staff roles and the paid internship. */
export const PORTAL_FORMS = ['career', 'internship'] as const;

/** Entries the portal's Website enquiries page takes: center hire and the contact form. */
export const ENQUIRY_FORMS = ['enquiry', 'contact'] as const;

/** Which kind of entry the portal is being told about, and where it is told. */
export type PortalEntry = 'application' | 'enquiry';
const PORTAL_ROUTES: Record<PortalEntry, string> = {
  application: '/api/website/applications',
  enquiry: '/api/website/enquiries'
};

/**
 * Worked on the portal while the link is set up: the portal tells this site when it moves one (see
 * /api/portal/status), and the programme interest list is worked from its Programme interest page. Their tabs
 * here carry no “new” count then, because nobody works them here and the count would never go down.
 * The newsletter is not on the portal and keeps its count.
 */
export const HANDLED_ON_PORTAL = [...PORTAL_FORMS, ...ENQUIRY_FORMS, 'programme'] as const;
export const handledOnPortal = (form: string) => Boolean(portalSyncSecret()) && (HANDLED_ON_PORTAL as readonly string[]).includes(form);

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
 * Tells the portal a new entry has arrived. Best effort: if the portal is down, the entry is still saved
 * here, and the "Bring in" button on the portal's page for it picks it up later.
 */
export async function notifyPortal(id: string, entry: PortalEntry = 'application'): Promise<void> {
  const secret = portalSyncSecret();
  if (!secret) return;
  try {
    const response = await fetch(portalPage(PORTAL_ROUTES[entry]), {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(25_000)
    });
    if (!response.ok) console.error(`Portal did not take ${entry} ${id}: ${response.status}`);
  } catch (error) {
    console.error(`Could not reach the portal for ${entry} ${id}:`, error instanceof Error ? error.message : error);
  }
}

/** Sends the notice once the sender has had their answer. Does nothing at all while the link is not set up. */
export function tellPortalLater(id: string, entry: PortalEntry = 'application') {
  if (!portalSyncSecret()) return;
  after(() => notifyPortal(id, entry));
}

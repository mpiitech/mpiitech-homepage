# Project instructions

## Git
- Commit as `Techlordd <techlordd@gmail.com>`. Before committing, set it for the repo:
  `git config user.name "Techlordd" && git config user.email "techlordd@gmail.com"`
- Never add Claude/AI attribution anywhere: no `Co-Authored-By` trailers, no `Claude-Session` links, and no "Generated with Claude Code" lines in commit messages, pull request titles or descriptions, or comments.

## Checks before pushing
- `npm run typecheck`, `npm run build` and `npm run verify:email` must pass.

## This site and the portal
- **mpiitech.com is for reading; portal.mpiitech.com is for doing.** Anything a person signs into or fills in for the centre (sign-in, applications, fees, results, membership cards, certificate checks) lives on the portal, a separate project (`techlordd/Mpiitech`). This site informs and links across.
- **Exception: job applications.** Applying for a staff role at the centre happens here, on `/careers`, and lands in the admin's "Job applications" inbox. It is recruitment, not a trainee or member task, so it has no sign-in. Applicants' photos and résumés are private: served only to the signed-in admin, never through `/media`. They live in a private Cloudflare R2 bucket (`mpiitech-careers`, separate from the portal's `mpiitech-file`), uploaded directly from the browser.
- **Job and internship applications are handled on the portal.** This site still takes them and keeps its own copy, but once one is saved it tells the portal (`tellPortalLater` in `lib/portal-sync.ts`, after the response, and not at all without the secret), and the portal fetches the answers and files through `/api/portal/applications/…`. Those routes answer only a request carrying `PORTAL_SYNC_SECRET` (the portal's `WEBSITE_SYNC_SECRET`), and 404 to anything else, including when the secret is not set. A file in R2 is handed over as a one-minute signed link, never streamed, because a function's response cannot carry a 10 MB CV. Settled entries (hired, rejected, closed, spam) are not offered. Nothing flows back: a status changed in this site's inbox does not change on the portal, and the inbox says so.
- **Center hire enquiries and contact messages go to the portal the same way**, to its Website enquiries page (`tellPortalLater(id, 'enquiry')` in the contact route, fetched through `/api/portal/enquiries/…`). **Programme interest is not copied**: the portal reads `/api/portal/interest` each time its Programme interest page opens, because the "now open" email is sent from this site's Pathways screen and marks people notified here, and two copies would disagree about who is still waiting. The newsletter stays here alone.
- **Do not build a `/login` page here.** One sign-in for the whole centre is what keeps members and trainees from typing their portal password into the wrong box. This site's own admin stays at `/admin/login`.
- **The names in `PORTAL_PAGES` in `next.config.ts` are reserved.** Those addresses used to be the system's, so emails already sent link to them on this domain, and they are forwarded to the portal. A page built here with one of those names does show (the list is filtered against this site's own routes at build time), but every old link to it then stops reaching the portal. Pick a different name: `/programmes`, not `/apply`.
- **The list never needs to grow.** New portal pages only ever exist on the portal, so there are no old links to them on this domain.
- **Link to the portal through `portalPage()` in `lib/content.ts`**, which reads `NEXT_PUBLIC_PORTAL_URL` (default `https://portal.mpiitech.com`, set as `DEFAULT_PORTAL_URL` there), never a typed address. If the portal moves, one setting changes. "Apply now" goes to the portal's `/apply` form, not its front page, which is a sign-in screen.
- **Never set a cookie on `.mpiitech.com`.** Each site keeps its sign-in to its own host, so signing out of one cannot affect the other.

## Forms
- **The job, internship, center hire and contact forms carry an "I am human" check (Cloudflare Turnstile).** `components/captcha.tsx` draws it and puts its answer in a hidden `captcha` field; `captchaProblem` in `lib/captcha.ts` checks it on the server. It is on only when **both** `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set — one without the other is treated as off, so a half-added setting can never refuse every form. A token works once, so a refused send calls `resetCaptcha`. The one-box newsletter and programme forms keep the honeypot alone.
- **An internship application needs a profile photo, like a job application**, checked by its first bytes on the server (`lib/internship-intake.ts`) and stored beside the CV; the portal brings it in with the rest.

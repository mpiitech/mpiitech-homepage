// The server half of the forms' captcha (Cloudflare Turnstile).
//
// It is switched on by two settings put into Vercel together:
// NEXT_PUBLIC_TURNSTILE_SITE_KEY (the widget) and TURNSTILE_SECRET_KEY (this
// check). With either missing the captcha is simply not there — the honeypot
// still runs — so a form is never broken by a setting nobody has added yet.

export const CAPTCHA_FIELD = 'captcha';

export function captchaOn(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
}

/** null when the check passed (or is off), otherwise the sentence to show. */
export async function captchaProblem(token: unknown, request: Request): Promise<string | null> {
  if (!captchaOn()) return null;
  if (typeof token !== 'string' || !token || token.length > 4096) return 'Please tick the “I am human” check at the bottom of the form, then send it again.';
  const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: token });
  const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (ip) body.set('remoteip', ip);
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(8000) });
    const result = await response.json().catch(() => ({})) as { success?: boolean };
    return result.success ? null : 'The “I am human” check did not pass or has expired. Please tick it again and send the form.';
  } catch (error) {
    console.error('Captcha check failed:', error instanceof Error ? error.message : error);
    return 'We could not check the “I am human” box just now. Please try again in a moment.';
  }
}

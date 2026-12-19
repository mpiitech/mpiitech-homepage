'use client';
// The "I am human" check (Cloudflare Turnstile) at the foot of a form. It puts
// its answer in a hidden field named "captcha", so a form that reads its own
// FormData sends it without anything else to wire up. Without the site key it
// draws nothing, and lib/captcha.ts lets the form through.
import { useEffect, useRef } from 'react';

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type Turnstile = { render: (el: HTMLElement, options: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id: string) => void };
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<Turnstile> | null = null;
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT; script.async = true; script.defer = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile'));
    script.onerror = () => { loading = null; reject(new Error('turnstile did not load')); };
    document.head.appendChild(script);
  });
  return loading;
}

/** Starts a fresh check after a send that the server refused: a token works once. */
export function resetCaptcha(form: HTMLFormElement | null) {
  const id = form?.querySelector<HTMLElement>('[data-captcha-id]')?.dataset.captchaId;
  if (id && window.turnstile) window.turnstile.reset(id);
}

export function Captcha() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!SITE_KEY || !box.current) return;
    const el = box.current; let id = ''; let gone = false;
    loadTurnstile().then(t => {
      if (gone) return;
      id = t.render(el, { sitekey: SITE_KEY, 'response-field-name': 'captcha', theme: 'light', size: 'flexible' });
      el.dataset.captchaId = id;
    }).catch(() => { el.textContent = 'The “I am human” check could not load. Check your connection and refresh the page.'; });
    return () => { gone = true; if (id) window.turnstile?.remove(id); };
  }, []);
  if (!SITE_KEY) return null;
  return <div className="field-wrap full captcha" ref={box}/>;
}

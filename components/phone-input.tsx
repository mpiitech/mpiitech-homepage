'use client';
import { useEffect, useRef, useState } from 'react';

import { COUNTRIES } from '@/lib/countries';
const byIso = new Map(COUNTRIES.map(c => [c.iso, c]));
const DEFAULT = 'NG';

// The visitor's time zone is a good guess at their country; anything not listed stays on Nigeria.
const ZONES: Record<string, string> = {
  'Africa/Lagos': 'NG', 'Africa/Accra': 'GH', 'Africa/Abidjan': 'CI', 'Africa/Nairobi': 'KE', 'Africa/Johannesburg': 'ZA', 'Africa/Cairo': 'EG',
  'Africa/Kampala': 'UG', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kigali': 'RW', 'Africa/Douala': 'CM', 'Africa/Porto-Novo': 'BJ', 'Africa/Lome': 'TG',
  'Africa/Dakar': 'SN', 'Africa/Freetown': 'SL', 'Africa/Monrovia': 'LR', 'Africa/Banjul': 'GM', 'Africa/Niamey': 'NE', 'Africa/Casablanca': 'MA',
  'Africa/Addis_Ababa': 'ET', 'Africa/Lusaka': 'ZM', 'Africa/Harare': 'ZW', 'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR',
  'Europe/Berlin': 'DE', 'Europe/Amsterdam': 'NL', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'America/New_York': 'US', 'America/Chicago': 'US',
  'America/Denver': 'US', 'America/Los_Angeles': 'US', 'America/Phoenix': 'US', 'America/Toronto': 'CA', 'America/Vancouver': 'CA',
  'America/Sao_Paulo': 'BR', 'America/Mexico_City': 'MX', 'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA', 'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN', 'Asia/Shanghai': 'CN', 'Asia/Tokyo': 'JP', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU'
};

/** A number typed with its own code (+44…, 0044…) moves the picker to that country. */
function splitInternational(raw: string, current: string) {
  const digits = raw.replace(/^\s*(\+|00)/, '').replace(/\D/g, '');
  const matches = COUNTRIES.filter(c => digits.startsWith(c.dial)).sort((a, b) => b.dial.length - a.dial.length);
  if (!matches.length) return null;
  const longest = matches.filter(c => c.dial === matches[0].dial);
  const country = longest.find(c => c.iso === current) ?? longest.find(c => c.iso === 'US' || c.iso === 'GB' || c.iso === 'RU') ?? longest[0];
  return { iso: country.iso, number: digits.slice(country.dial.length) };
}

/**
 * Phone number with a country-code picker. Nigeria by default, or the country the
 * visitor's time zone suggests. The form sends one value, e.g. "+234 8012345678";
 * a leading 0 typed out of habit (0801…) is dropped.
 */
export function PhoneInput({ id, name, required, placeholder, describedBy }: { id: string; name: string; required: boolean; placeholder?: string; describedBy?: string }) {
  const [iso, setIso] = useState(DEFAULT);
  const [number, setNumber] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try { const zone = ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone]; if (zone && byIso.has(zone)) setIso(zone); } catch { /* keep Nigeria */ }
    const form = box.current?.closest('form');
    const reset = () => setNumber('');
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, []);
  const country = byIso.get(iso) ?? byIso.get(DEFAULT)!;
  const national = number.replace(/\D/g, '').replace(/^0+/, '');
  const change = (raw: string) => {
    if (/^\s*(\+|00)/.test(raw)) { const split = splitInternational(raw, iso); if (split) { setIso(split.iso); setNumber(split.number); return; } }
    setNumber(raw);
  };
  return <div className="phone-input" ref={box}>
    <label className="phone-country">
      <span aria-hidden="true">{country.iso} <b>+{country.dial}</b></span>
      <select aria-label="Country code" value={iso} onChange={e => setIso(e.target.value)}>
        {COUNTRIES.map(c => <option key={c.iso} value={c.iso}>{c.name} (+{c.dial})</option>)}
      </select>
    </label>
    <input id={id} type="tel" inputMode="tel" autoComplete="tel-national" value={number} onChange={e => change(e.target.value)}
      required={required} placeholder={placeholder || '801 234 5678'} maxLength={20} pattern="[0-9\s()+\-]{4,20}" aria-describedby={describedBy}/>
    <input type="hidden" name={name} value={national ? `+${country.dial} ${national}` : ''}/>
  </div>;
}

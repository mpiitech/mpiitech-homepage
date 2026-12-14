import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { daysUntil, formatDeadline, inPersonSteps, pathwayIsOpen } from '@/lib/content';
import { HUB_MAP, coordinatesIn, isEmbedUrl } from '@/lib/maps';
import { getContent } from '@/lib/site';

export const dynamic = 'force-dynamic';

/** A programme people apply for in person: open, shown, and set to “In person” in the admin. */
async function inPersonPathway(id: string) {
  const content = await getContent();
  const pathway = content.pathways.find(p => p.id === id && p.visible && p.active && p.applyMethod === 'in-person');
  return { content, pathway };
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { content, pathway } = await inPersonPathway((await params).id);
  if (!pathway) return {};
  return {
    title: { absolute: `How to apply for ${pathway.title} | ${content.branding.siteName}` },
    description: `How to apply for ${pathway.title} in person at ${content.branding.siteName}: collect the form, fill it in with a parent or guardian, and bring it to the front desk.`,
    alternates: { canonical: `/how-to-apply/${pathway.id}` }
  };
}

export default async function HowToApplyPage({ params }: { params: Promise<{ id: string }> }) {
  const { content, pathway } = await inPersonPathway((await params).id);
  if (!pathway) notFound();
  const c = content.contact;
  const steps = inPersonSteps(pathway);
  const oneLineAddress = c.address.replace(/\s*\n\s*/g, ' ');
  const map = c.mapPin || (isEmbedUrl(c.mapEmbedUrl) ? c.mapEmbedUrl : HUB_MAP);
  const pin = coordinatesIn(map);
  const directions = pin ? `https://www.google.com/maps/dir/?api=1&destination=${pin[0]},${pin[1]}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(oneLineAddress)}`;
  const whatsapp = c.whatsapp.replace(/[^\d]/g, '');
  const open = pathwayIsOpen(pathway);
  const left = open && pathway.deadline ? daysUntil(pathway.deadline) : null;
  const facts = [
    pathway.fee && { label: 'Fee', value: pathway.fee },
    pathway.startDate && { label: 'Classes start', value: formatDeadline(pathway.startDate) },
    open && pathway.deadline && { label: 'Apply by', value: formatDeadline(pathway.deadline), note: left === 0 ? 'Last day today' : left === 1 ? '1 day left' : `${left} days left` }
  ].filter(Boolean) as { label: string; value: string; note?: string }[];
  return <main id="how-to-apply">
    <section className="page-hero"><div className="wrap">
      <span className="eyebrow">How to apply</span>
      <h1>Apply for {pathway.title} in person.</h1>
      <p>{open
        ? 'There is no online form for this programme. You apply at the centre with a paper form. It only takes a few simple steps.'
        : 'There is no online form for this programme. You apply at the centre with a paper form when an intake is open.'}</p>
    </div></section>
    <section className="section pale"><div className="wrap contact-grid">
      <div>
        {!open && <div className="notice-box apply-closed" role="status"><b>Applications for this intake closed on {formatDeadline(pathway.deadline)}.</b> Ask at the front desk or <Link className="text-link" href="/contact">send us a message</Link> to find out when the next intake opens.</div>}
        {facts.length > 0 && <dl className="apply-facts">{facts.map(f => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}{f.note && <small>{f.note}</small>}</dd></div>)}</dl>}
        <h2 className="apply-steps-title">What to do</h2>
        <ol className="apply-steps">{steps.map((step, i) => <li key={i}><span className="apply-step-num" aria-hidden="true">{i + 1}</span><p>{step}</p></li>)}</ol>
        <p className="apply-steps-note">Have a question first? <Link className="text-link" href="/contact">Send us a message</Link> and we will get back to you.</p>
      </div>
      <div className="contact-details">
        <div className="card contact-card">
          <h2>Where to come</h2>
          <dl>
            {c.address && <div><dt>Address</dt><dd className="address">{c.address}</dd></div>}
            {c.hours && <div><dt>Opening hours</dt><dd className="address">{c.hours}</dd></div>}
            {c.phone && <div><dt>Call</dt><dd><a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a></dd></div>}
            {whatsapp && <div><dt>WhatsApp</dt><dd><a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">{c.whatsapp}</a></dd></div>}
          </dl>
        </div>
        {c.address && <a className="text-link map-directions" href={directions} target="_blank" rel="noopener noreferrer">Get directions in Google Maps</a>}
      </div>
    </div></section>
  </main>;
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import CareerForm from '@/components/career-form';
import { ArrowIcon } from '@/components/illustrations';
import { r2Config } from '@/lib/r2';
import { getContent } from '@/lib/site';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { branding, careers } = await getContent();
  const job = careers.jobs.find(j => j.id === slug);
  if (!job) return { title: 'Role not found' };
  return {
    title: { absolute: `${job.title} | Careers | ${branding.siteName}` }, description: job.summary, alternates: { canonical: `/careers/${job.id}` },
    robots: job.open ? undefined : { index: false }
  };
}

const Check = () => <svg viewBox="0 0 18 18" aria-hidden="true"><path d="m5 9.5 2.5 2.5L13 6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;

export default async function JobPage({ params }: Props) {
  const { slug } = await params;
  const { branding, careers } = await getContent();
  const job = careers.jobs.find(j => j.id === slug);
  if (!job) notFound();
  const openRoles = careers.jobs.filter(j => j.open).map(j => j.title);
  const posting = job.open ? {
    '@context': 'https://schema.org', '@type': 'JobPosting', title: job.title, description: [job.overview, ...job.responsibilities, ...job.requirements].join(' '),
    hiringOrganization: { '@type': 'Organization', name: branding.siteName }, jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: 'Modakeke', addressRegion: 'Osun State', addressCountry: 'NG' } }
  } : null;
  return <main id="job">
    {posting && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(posting).replace(/</g, '\\u003c') }}/>}
    <section className="page-hero job-hero"><div className="wrap">
      <Link className="job-back" href="/careers">← All careers</Link>
      {job.location && <span className="eyebrow">{job.location}</span>}
      <h1>{job.title}</h1>
      {job.overview && <p>{job.overview}</p>}
      {job.open && <a className="pill-button" href="#apply">Apply for this role<span className="pill-arrow"><ArrowIcon/></span></a>}
    </div></section>
    <section className="section"><div className="wrap job-layout">
      <div className="job-details">
        {!job.open && <div className="notice-box"><b>This role is no longer accepting applications.</b> <Link className="text-link" href="/careers">See open roles</Link></div>}
        {job.about && <><h2>About {branding.siteName}</h2><p>{job.about}</p></>}
        {job.responsibilities.length > 0 && <><h2>Key responsibilities</h2><ul className="tick-list">{job.responsibilities.map(r => <li key={r}><Check/>{r}</li>)}</ul></>}
        {job.requirements.length > 0 && <><h2>Requirements</h2><ul className="tick-list">{job.requirements.map(r => <li key={r}><Check/>{r}</li>)}</ul></>}
      </div>
      <aside className="job-aside card">
        <h2>At a glance</h2>
        <dl>
          <div><dt>Role</dt><dd>{job.title}</dd></div>
          {job.location && <div><dt>Location</dt><dd>{job.location}</dd></div>}
        </dl>
        {job.benefits.length > 0 && <><h3>Benefits</h3><ul className="tick-list">{job.benefits.map(b => <li key={b}><Check/>{b}</li>)}</ul></>}
        {job.open && <a className="pill-button" href="#apply">Apply now<span className="pill-arrow"><ArrowIcon/></span></a>}
      </aside>
    </div></section>
    {job.open && <section id="apply" className="section pale"><div className="wrap job-form-wrap"><CareerForm roles={openRoles} role={job.title} direct={Boolean(r2Config())}/></div></section>}
  </main>;
}

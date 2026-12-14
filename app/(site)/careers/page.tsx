import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowIcon } from '@/components/illustrations';
import { formatDeadline, jobIsOpen } from '@/lib/content';
import { getContent } from '@/lib/site';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { branding, careers } = await getContent();
  return { title: { absolute: `Careers | ${branding.siteName}` }, description: careers.intro, alternates: { canonical: '/careers' } };
}

const PinIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/><circle cx="12" cy="9.5" r="2.5" fill="none" stroke="currentColor" strokeWidth="2"/></svg>;

export default async function CareersPage() {
  const { careers } = await getContent();
  const open = careers.jobs.filter(j => jobIsOpen(j));
  const featured = open.find(j => j.kind === 'internship'); // a paid internship leads the page
  const jobs = open.filter(j => j !== featured);
  return <main id="careers">
    <section className="page-hero"><div className="wrap"><span className="eyebrow">{careers.eyebrow}</span><h1>{careers.heading}</h1>{careers.intro && <p>{careers.intro}</p>}</div></section>
    <section className="section pale"><div className="wrap">
      {featured && <article className="intern-feature">
        <Link className="intern-media" href={`/careers/${featured.id}`} tabIndex={-1} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin-managed image */}
          {featured.image ? <img src={featured.image} alt=""/> : <span className="job-media-empty"/>}
        </Link>
        <div className="intern-copy">
          <span className="intern-badge">Paid internship · for students</span>
          <h2><Link href={`/careers/${featured.id}`}>{featured.title}</Link></h2>
          <p>{featured.summary}</p>
          <ul className="intern-facts">
            {featured.deadline && <li><b>Apply by</b> {formatDeadline(featured.deadline)}</li>}
            {featured.location && <li><PinIcon/>{featured.location}</li>}
            <li>Stipend for selected interns</li>
          </ul>
          <Link className="pill-button" href={`/careers/${featured.id}`}>See details &amp; apply<span className="pill-arrow"><ArrowIcon/></span></Link>
        </div>
      </article>}
      {open.length > 0
        ? <>
          {jobs.length > 0 && <div className="job-count"><b>{jobs.length}</b> open {jobs.length === 1 ? 'job' : 'jobs'}</div>}
          <ul className="job-grid">{jobs.map(j => <li key={j.id} className="job-card">
            <Link className="job-media" href={`/careers/${j.id}`} tabIndex={-1} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element -- admin-managed image */}
              {j.image ? <img src={j.image} alt="" loading="lazy"/> : <span className="job-media-empty"/>}
            </Link>
            <div className="job-body">
              {j.location && <span className="job-where"><PinIcon/>{j.location}</span>}
              {j.deadline && <span className="job-deadline">Apply by {formatDeadline(j.deadline)}</span>}
              <h2><Link href={`/careers/${j.id}`}>{j.title}</Link></h2>
              <p>{j.summary}</p>
              <span className="job-cta">View role &amp; apply<span className="pill-arrow" aria-hidden="true"><ArrowIcon/></span></span>
            </div>
          </li>)}</ul>
        </>
        : <div className="card job-empty"><h2>No open roles right now</h2><p>{careers.closedNote}</p><Link className="pill-button" href="/contact">Contact us<span className="pill-arrow"><ArrowIcon/></span></Link></div>}
    </div></section>
  </main>;
}

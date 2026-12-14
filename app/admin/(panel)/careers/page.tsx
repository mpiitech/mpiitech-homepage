import Link from 'next/link';
import { loadContent } from '@/lib/site';
import { store } from '@/lib/store';
import { PageHead } from '../../ui';
import CareersEditor from './editor';

export const metadata = { title: 'Careers' };

export default async function CareersPage() {
  const [{ careers }, counts] = await Promise.all([loadContent(), store().submissionCounts().catch(() => [])]);
  const total = counts.filter(c => c.form === 'career').reduce((n, c) => n + c.count, 0);
  return <>
    <PageHead title="Careers" description="The job openings shown on the Careers page. Add, edit, close or remove roles; each one gets its own page with an application form.">
      <Link className="btn ghost" href="/admin/submissions?form=career">Job applications ({total})</Link>
      <a className="btn ghost" href="/careers" target="_blank" rel="noreferrer">View page ↗</a>
    </PageHead>
    <CareersEditor initial={careers}/>
  </>;
}

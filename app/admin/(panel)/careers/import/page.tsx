import Link from 'next/link';
import { PageHead } from '../../../ui';
import ImportTool from './tool';

export const metadata = { title: 'Import old applications' };
export const maxDuration = 60; // each step brings over a few applicants' files

export default function ImportPage() {
  return <>
    <PageHead title="Import old applications" description="Bring over the applications received on the old form at modakeke.org, with their status, photo and résumé. Nobody is emailed.">
      <Link className="btn ghost" href="/admin/submissions?form=career">Job applications</Link>
    </PageHead>
    <ImportTool/>
  </>;
}

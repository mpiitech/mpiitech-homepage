export const FORM_LABELS: Record<string, string> = { enquiry: 'Center hire', contact: 'Contact', programme: 'Programme', newsletter: 'Newsletter', career: 'Job applications' };
export const STATUS_LABELS: Record<string, string> = { new: 'New', in_progress: 'In progress', notified: 'Notified', closed: 'Closed', spam: 'Spam', under_review: 'Under review', interviewed: 'Interviewed', on_hold: 'On hold', hired: 'Hired', rejected: 'Rejected' };

/** The statuses that make sense for each kind of submission, in the order shown. */
export const STATUSES_FOR: Record<string, string[]> = {
  career: ['new', 'under_review', 'interviewed', 'on_hold', 'hired', 'rejected', 'spam'],
  default: ['new', 'in_progress', 'notified', 'closed', 'spam']
};
export const statusesFor = (form: string) => STATUSES_FOR[form] ?? STATUSES_FOR.default;

/** Where an admin opens an applicant's file: R2 keys start with applicants/, older ones are database file ids. */
export const applicantFileUrl = (value: string, download = false) => (value.startsWith('applicants/') ? `/api/admin/applicants/file?key=${encodeURIComponent(value)}` : `/api/admin/applicants/${value}`) + (download ? (value.startsWith('applicants/') ? '&download' : '?download') : '');

export function formatDate(iso: string) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }).format(new Date(iso));
}

'use server';
import { requireAdmin } from '@/lib/auth';
import { fetchLegacyFiles, importEntries, oldSiteIsOpen, previewImport, type FileProgress, type ImportPreview } from '@/lib/formidable-import';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try { await requireAdmin(); return { ok: true, data: await fn() }; }
  catch (error) { return { ok: false, error: error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.' }; }
}

export async function previewCareersImport(csv: string) { return run<ImportPreview>(() => previewImport(String(csv).slice(0, 2_000_000))); }
export async function importCareersEntries(csv: string) { return run(() => importEntries(String(csv).slice(0, 2_000_000))); }
export async function fetchCareersFiles(retryFailed: boolean) { return run<FileProgress>(() => fetchLegacyFiles(3, Boolean(retryFailed))); }
export async function checkOldSite() { return run(() => oldSiteIsOpen()); }

'use client';

import { useState } from 'react';
import { FileDown, Loader2 } from 'lucide-react';
import { fetchProjectsReport } from '@/lib/api/projects';
import { downloadProjectsReportPdf } from '@/lib/projects/projectReportPdf';
import { useToast } from '@/lib/hooks/useToast';
import { classNames } from '@/lib/utils';

/**
 * "Download Projects Report" — ONE consolidated PDF of every project the user may
 * see. Shared by the Development Projects page and the Master Dashboard so both
 * produce the identical report. The data is fetched fresh in a single request and is
 * deliberately independent of the page's search / status tab / category filters.
 */
export function DownloadProjectsReportButton({ className }: { className?: string }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const download = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const n = await downloadProjectsReportPdf(await fetchProjectsReport()); // = rows in the PDF (completed / planning / cancelled excluded)
      toast(`Projects report downloaded (${n} ${n === 1 ? 'project' : 'projects'}).`, 'success');
    } catch (err) {
      console.error('Failed to generate the projects report:', err);
      toast((err instanceof Error && err.message) || 'Failed to generate the projects report. Try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={download}
      disabled={busy}
      aria-busy={busy}
      title="Download one PDF report of all your projects"
      className={classNames(
        'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer',
        'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:border-blue-300',
        'dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20',
        'disabled:cursor-wait disabled:opacity-70',
        className,
      )}
    >
      {busy ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
      {busy ? 'Preparing report…' : 'Download Projects Report'}
    </button>
  );
}

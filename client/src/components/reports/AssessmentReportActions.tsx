import { Download, Printer } from 'lucide-react';
import { downloadAssessmentJsonReport } from '../../lib/reportExport';
import type { AssessmentSnapshot } from '../../types/api';

export function AssessmentReportActions({
  assessment,
  onPrint,
}: {
  assessment: AssessmentSnapshot;
  onPrint?: () => void;
}) {
  const handlePrint = () => {
    if (onPrint) {
      onPrint();
      return;
    }
    window.print();
  };

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <button
        type="button"
        onClick={() => downloadAssessmentJsonReport(assessment)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
      >
        <Download className="h-3.5 w-3.5 text-sunset-500" />
        <span>Download JSON Report</span>
      </button>

      <button
        type="button"
        onClick={handlePrint}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
      >
        <Printer className="h-3.5 w-3.5 text-sunset-500" />
        <span>Print Report</span>
      </button>
    </div>
  );
}

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';
import type { QaIssue, QaReport } from '../utils/preExportQa';

interface Props {
  report: QaReport;
  onCancel: () => void;
  onExportAnyway: () => void;
}

const CHECKLIST = ['Photos checked', 'Numbers heard once', 'Title and thumbnail', 'Audio levels', 'Chapters and opening'];

const iconFor = (sev: QaIssue['severity']) =>
  sev === 'block' ? (
    <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
  ) : sev === 'warn' ? (
    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
  ) : (
    <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
  );

/** Shown before export when the quality gate found something. Warnings need a sign-off. */
export default function PreExportQaDialog({ report, onCancel, onExportAnyway }: Props) {
  const [ticked, setTicked] = useState<boolean[]>(CHECKLIST.map(() => false));
  const [numbersOpen, setNumbersOpen] = useState(false);
  const allTicked = ticked.every(Boolean);
  const hasBlockers = report.blockers > 0;
  const canExport = report.warnings === 0 || allTicked;

  return (
    <div role="dialog" aria-modal="true" aria-label="Pre-export check" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-lg border border-white/[0.1] bg-[#12151A] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Pre-export check</h2>
            <p className="text-[11px] text-[#8B93A1] mt-0.5">
              {report.blockers} must-fix · {report.warnings} to review · {report.issues.length - report.blockers - report.warnings} notes
            </p>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close" className="text-[#8B93A1] hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul className="mt-3 flex flex-col gap-2">
          {report.issues.map((issue) => (
            <li key={issue.id} className="flex gap-2 text-xs text-[#E5E7EB] leading-relaxed">
              {iconFor(issue.severity)}
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>

        {report.numbersToVerify.length > 0 && (
          <div className="mt-3">
            <button type="button" onClick={() => setNumbersOpen((v) => !v)} className="text-[11px] text-[#F59E0B] hover:text-[#FBBF24]">
              {numbersOpen ? 'Hide' : 'Show'} {report.numbersToVerify.length} numbers to listen for
            </button>
            {numbersOpen && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {report.numbersToVerify.map((n, i) => (
                  <span key={`${n.sceneIndex}-${i}`} className="px-2 py-0.5 rounded bg-white/[0.06] text-[11px] text-[#E5E7EB]">
                    Scene {n.sceneIndex + 1}: {n.text}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {report.warnings > 0 && (
          <fieldset className="mt-4 border-t border-white/[0.08] pt-3">
            <legend className="text-[11px] text-[#8B93A1] pr-2">Sign-off</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {CHECKLIST.map((label, i) => (
                <label key={label} className="flex items-center gap-2 text-xs text-[#E5E7EB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ticked[i]}
                    onChange={(e) => setTicked((prev) => prev.map((v, j) => (j === i ? e.target.checked : v)))}
                    className="w-3.5 h-3.5 accent-[#E85D2A]"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={onCancel} className="px-3 py-1.5 rounded text-xs text-[#E5E7EB] bg-white/[0.06] hover:bg-white/[0.1]">
            Go back and fix
          </button>
          <button
            type="button"
            onClick={onExportAnyway}
            disabled={!canExport}
            className="px-3 py-1.5 rounded text-xs font-semibold text-white bg-[#E85D2A] hover:bg-[#D45020] disabled:opacity-40"
          >
            {hasBlockers ? 'Export anyway' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
}

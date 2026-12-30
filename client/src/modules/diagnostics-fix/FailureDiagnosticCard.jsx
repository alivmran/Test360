import React from 'react';
import { AlertCircle } from 'lucide-react';

const friendlyExplanation = (defect) => {
  const desc = defect.description || defect.plainEnglishExplanation || '';
  if (/returned HTTP 200 instead of expected 400/i.test(desc)) {
    return `${desc}. Your API accepted invalid or negative input instead of rejecting it with a 400 Bad Request error. Adding an input check prevents bad data from being saved.`;
  }
  if (/Cast to ObjectId failed/i.test(desc)) {
    return `Passing an invalid ID caused Mongoose to crash instead of returning a clean 400 error. Validate the ID format before querying the database.`;
  }
  return desc;
};

export const FailureDiagnosticCard = ({ defect }) => {
  if (!defect) return null;

  return (
    <div className="p-5 bg-zinc-900/50 border-b border-zinc-800 shrink-0">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center space-x-2">
            <span className="inline-flex items-center space-x-1 text-[11px] px-2.5 py-0.5 bg-rose-500/15 text-rose-300 border border-rose-500/30 rounded-full font-medium">
              <AlertCircle size={12} />
              <span>Issue Found</span>
            </span>
            <span className="font-mono text-xs text-zinc-300">
              {defect.file || defect.filePath} · Line {defect.line || defect.lineNumber || 1}
            </span>
          </div>
          <h2 className="text-sm font-semibold text-zinc-100">
            What went wrong
          </h2>
          <p className="text-xs text-zinc-300 leading-relaxed max-w-4xl">
            {friendlyExplanation(defect)}
          </p>
          {defect.changeSummary && (
            <div className="mt-2 inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
              <span className="font-semibold">What this fix changes:</span>
              <span>{defect.changeSummary}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

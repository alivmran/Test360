import React from 'react';

export const FailureDiagnosticCard = ({ defect }) => {
  if (!defect) return null;

  const traceLines = String(defect.stderrSnippet || defect.description || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .slice(0, 3);

  return (
    <div className="p-4 bg-zinc-925 border-b border-zinc-800 shrink-0">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center space-x-2">
            <span className="font-mono text-[10px] uppercase px-2 py-0.5 bg-semantic-rose/15 text-semantic-rose border border-semantic-rose/30 rounded font-semibold">
              Defect Confirmed
            </span>
            <span className="font-mono text-xs font-bold text-zinc-200">
              {defect.file || defect.filePath}:{defect.line || defect.lineNumber || 1}
            </span>
          </div>
          <h2 className="text-sm font-semibold text-zinc-100">
            {defect.errorType || 'Application Runtime Defect'}
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed max-w-4xl">
            <strong>Root Cause:</strong> {defect.description || defect.plainEnglishExplanation}
          </p>
        </div>

        {/* Real Captured Stderr Evidence */}
        <div className="p-2.5 bg-zinc-950 border border-zinc-800 rounded font-mono text-[10px] text-zinc-400 max-w-sm shrink-0">
          <div className="text-semantic-rose font-semibold mb-1">Captured Stderr Trace:</div>
          {traceLines.map((line, i) => (
            <div key={i} className="text-zinc-500 truncate">
              {line}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

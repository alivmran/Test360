import React from 'react';
import { Wrench, CheckCircle2, RotateCw } from 'lucide-react';
import { FailureDiagnosticCard } from './FailureDiagnosticCard';
import { MonacoDiffSection } from './MonacoDiffSection';

export const View6DiagnosticsFix = ({
  originalCode,
  repairedCode,
  defect,
  repository = '',
  prNumber = 1,
  onRepairApplied,
  onRerunPipeline,
  isRerunning,
}) => {
  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden">
      {/* Clean Top Bar (Fake GitHub Settings sub-tab removed; real settings live in Repos -> Settings) */}
      <div className="h-14 border-b border-zinc-800 bg-zinc-950 px-5 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-3">
          <Wrench size={16} className={defect ? 'text-rose-400' : 'text-emerald-400'} />
          <div>
            <h1 className="text-sm font-semibold text-zinc-100">Found Issue &amp; Suggested Fix</h1>
            <p className="text-xs text-zinc-400">
              {defect
                ? `Review the suggested code fix for ${defect.file || defect.filePath}. Saving tests it on your local copy without touching GitHub.`
                : 'No open bugs found in the latest test run.'}
            </p>
          </div>
        </div>
      </div>

      {defect ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <FailureDiagnosticCard defect={defect} />
          <MonacoDiffSection
            originalCode={originalCode}
            repairedCode={repairedCode}
            defectFile={defect.file || defect.filePath}
            repository={repository}
            prNumber={prNumber}
            onRepairApplied={onRepairApplied}
            onRerunPipeline={onRerunPipeline}
            isRerunning={isRerunning}
          />
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="max-w-md text-center space-y-3 bg-zinc-900/50 border border-zinc-800 rounded-xl p-8">
            <CheckCircle2 size={28} className="mx-auto text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-100">No Issues to Fix</h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Either all tests passed cleanly or you haven&apos;t run checks on{' '}
              <span className="font-mono text-zinc-300">{repository || 'this repository'}</span> yet.
            </p>
            {onRerunPipeline && (
              <button
                type="button"
                onClick={onRerunPipeline}
                disabled={isRerunning}
                className="mt-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center space-x-1.5"
              >
                <RotateCw size={13} className={isRerunning ? 'animate-spin' : ''} />
                <span>{isRerunning ? 'Running checks...' : 'Run Checks Now'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

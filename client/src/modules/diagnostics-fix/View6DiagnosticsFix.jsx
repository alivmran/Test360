import React, { useState } from 'react';
import { ShieldAlert, Settings, CheckCircle2, RotateCw } from 'lucide-react';
import { FailureDiagnosticCard } from './FailureDiagnosticCard';
import { MonacoDiffSection } from './MonacoDiffSection';
import { GitHubAppConfigPanel } from './GitHubAppConfigPanel';

export const View6DiagnosticsFix = ({
  originalCode,
  repairedCode,
  defect,
  actorRole = 'developer',
  repository = '',
  prNumber = 1,
  onRepairApplied,
  onRerunPipeline,
  isRerunning,
}) => {
  const [activeSection, setActiveSection] = useState('repair');

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden">
      {/* Top Stage Bar */}
      <div className="h-12 border-b border-zinc-800 bg-zinc-950 px-4 flex items-center justify-between shrink-0 select-none">
        <div className="flex items-center space-x-3 text-xs font-mono">
          <span className="text-zinc-500 uppercase tracking-wider flex items-center space-x-1.5">
            <ShieldAlert size={13} strokeWidth={1.5} className={defect ? 'text-semantic-rose' : 'text-semantic-emerald'} />
            <span>Stage 8: Plain-English Triage, Monaco Diff &amp; Governance</span>
          </span>
          <span className="text-zinc-700">|</span>
          <span className="text-zinc-400">
            {activeSection === 'repair'
              ? defect
                ? `Target File: ${defect.file || defect.filePath}:${defect.line || 1}`
                : 'No active defects isolated'
              : 'Repository Administrator Settings'}
          </span>
        </div>

        <div className="flex items-center space-x-2 text-xs font-mono">
          <button
            onClick={() => setActiveSection('repair')}
            className={`px-3 py-1 rounded transition-colors ${
              activeSection === 'repair'
                ? 'bg-zinc-800 text-zinc-100 font-semibold border border-zinc-700'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Diagnostics &amp; Monaco Diff
          </button>
          <button
            onClick={() => setActiveSection('config')}
            className={`px-3 py-1 rounded flex items-center space-x-1.5 transition-colors ${
              activeSection === 'config'
                ? 'bg-zinc-800 text-zinc-100 font-semibold border border-zinc-700'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Settings size={12} strokeWidth={1.5} />
            <span>GitHub App Config {actorRole === 'admin' ? '(Admin)' : ''}</span>
          </button>
        </div>
      </div>

      {activeSection === 'repair' ? (
        defect ? (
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
              <h2 className="text-sm font-semibold text-zinc-100">
                No Active Application Defects Isolated
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Either all executed checks passed cleanly or no live run has been triggered for{' '}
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
                  <span>{isRerunning ? 'Executing checks...' : 'Run Checks Now'}</span>
                </button>
              )}
            </div>
          </div>
        )
      ) : (
        <GitHubAppConfigPanel repository={repository} />
      )}
    </div>
  );
};

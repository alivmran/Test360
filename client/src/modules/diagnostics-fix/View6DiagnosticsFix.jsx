import React, { useState, useEffect } from 'react';
import { Wrench, CheckCircle2, RotateCw, FileCode2, Check } from 'lucide-react';
import { FailureDiagnosticCard } from './FailureDiagnosticCard';
import { MonacoDiffSection } from './MonacoDiffSection';

export const View6DiagnosticsFix = ({
  originalCode,
  repairedCode,
  defect,
  defects = [],
  repository = '',
  prNumber = 1,
  onRepairApplied,
  onRerunPipeline,
  isRerunning,
}) => {
  const rawDefects =
    Array.isArray(defects) && defects.length > 0
      ? defects
      : defect
      ? [defect]
      : [];

  // Never show a file if there is no actual code difference between Current Code and Suggested Fix
  const allDefects = rawDefects.filter(
    (d) =>
      d &&
      typeof d.originalCode === 'string' &&
      typeof d.repairedCode === 'string' &&
      d.originalCode.trim().length > 0 &&
      d.originalCode.trim() !== d.repairedCode.trim()
  );

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [savedFiles, setSavedFiles] = useState({});

  useEffect(() => {
    setSelectedIdx(0);
    setSavedFiles({});
  }, [repository, prNumber, allDefects.length]);

  const activeDefect = allDefects[selectedIdx] || allDefects[0] || null;
  const activeOrig = activeDefect?.originalCode ?? originalCode ?? '';
  const activeRepaired = activeDefect?.repairedCode ?? repairedCode ?? '';

  const handleFileSaved = (filePath) => {
    if (filePath) setSavedFiles((prev) => ({ ...prev, [filePath]: true }));
    onRepairApplied?.();
  };

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden">
      {/* Clean Top Bar */}
      <div className="h-14 border-b border-zinc-800 bg-zinc-950 px-5 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-3">
          <Wrench size={16} className={activeDefect ? 'text-rose-400' : 'text-emerald-400'} />
          <div>
            <h1 className="text-sm font-semibold text-zinc-100">
              Found Issues &amp; Suggested Fixes
              {allDefects.length > 0 && (
                <span className="ml-2 text-xs font-normal text-zinc-400">
                  ({allDefects.length} {allDefects.length === 1 ? 'file' : 'files'} need attention)
                </span>
              )}
            </h1>
            <p className="text-xs text-zinc-400">
              {activeDefect
                ? 'Review each file below. Saving tests the fix on your local copy without touching GitHub.'
                : 'No open bugs found in the latest test run.'}
            </p>
          </div>
        </div>
      </div>

      {/* Multi-File Switcher Strip (shown whenever 1+ files need fixing) */}
      {allDefects.length > 1 && (
        <div className="px-5 py-2.5 bg-zinc-950 border-b border-zinc-800 flex items-center space-x-2 overflow-x-auto shrink-0">
          <span className="text-[11px] font-medium text-zinc-400 shrink-0 mr-1">
            Files to fix:
          </span>
          {allDefects.map((d, idx) => {
            const fileName = d.file || d.filePath || `File ${idx + 1}`;
            const shortName = fileName.split('/').slice(-2).join('/');
            const isSelected = idx === selectedIdx;
            const isSaved = Boolean(savedFiles[fileName]);
            return (
              <button
                key={fileName}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                title={fileName}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono inline-flex items-center space-x-1.5 border transition-colors shrink-0 ${
                  isSelected
                    ? 'bg-zinc-800 text-zinc-100 border-indigo-500/60 font-semibold'
                    : 'bg-zinc-900/60 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:bg-zinc-900'
                }`}
              >
                {isSaved ? (
                  <Check size={12} className="text-emerald-400 shrink-0" />
                ) : (
                  <FileCode2 size={12} className={isSelected ? 'text-indigo-400' : 'text-zinc-500'} />
                )}
                <span>{shortName}</span>
              </button>
            );
          })}
        </div>
      )}

      {activeDefect ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <FailureDiagnosticCard defect={activeDefect} />
          <MonacoDiffSection
            originalCode={activeOrig}
            repairedCode={activeRepaired}
            problemLines={activeDefect.problemLines || []}
            defectFile={activeDefect.file || activeDefect.filePath}
            repository={repository}
            prNumber={prNumber}
            onRepairApplied={() => handleFileSaved(activeDefect.file || activeDefect.filePath)}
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

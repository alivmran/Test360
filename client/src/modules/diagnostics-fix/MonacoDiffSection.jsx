import React, { useState, useRef, useEffect } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import { ShieldCheck, GitCommit, Check, RotateCw } from 'lucide-react';
import { apiClient } from '../../shared/api/apiClient';

export const MonacoDiffSection = ({
  originalCode,
  repairedCode,
  defectFile = '',
  repository = '',
  prNumber = 1,
  onRepairApplied,
  onRerunPipeline,
  isRerunning,
}) => {
  const [commitMessage, setCommitMessage] = useState(
    `fix(${defectFile ? defectFile.split('/').pop() : 'api'}): add input validation guard for isolated defect`
  );
  const [isApplying, setIsApplying] = useState(false);
  const [appliedInfo, setAppliedInfo] = useState(null);
  const [applyError, setApplyError] = useState('');
  const modifiedEditorRef = useRef(null);

  useEffect(() => {
    setAppliedInfo(null);
    setApplyError('');
    setCommitMessage(
      `fix(${defectFile ? defectFile.split('/').pop() : 'api'}): add input validation guard for isolated defect`
    );
  }, [defectFile, repository, prNumber]);

  const handleApplyFix = async () => {
    setIsApplying(true);
    setApplyError('');
    try {
      const latestPatch = modifiedEditorRef.current?.getValue?.() || repairedCode;
      const res = await apiClient.applyOneClickRepair({
        repository,
        prNumber,
        commitMessage,
        repairedCodePatch: latestPatch,
      });
      setAppliedInfo(res);
      if (onRepairApplied) onRepairApplied();
    } catch (err) {
      setApplyError(err.message || 'Could not apply repair patch.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Monaco Diff Canvas */}
      <div className="flex-1 relative bg-zinc-950">
        <div className="absolute top-2 left-4 z-10 text-[10px] font-mono bg-zinc-900/90 border border-zinc-800 px-2 py-0.5 rounded text-zinc-400 pointer-events-none select-none">
          Original File: {defectFile || `PR #${prNumber}`}
        </div>
        <div className="absolute top-2 right-4 z-10 text-[10px] font-mono bg-semantic-emerald/10 border border-semantic-emerald/30 px-2 py-0.5 rounded text-semantic-emerald pointer-events-none select-none font-semibold">
          Recommended Repair Patch (Editable)
        </div>

        <DiffEditor
          height="100%"
          original={originalCode}
          modified={repairedCode}
          language="javascript"
          theme="vs-dark"
          onMount={(editor) => {
            modifiedEditorRef.current = editor.getModifiedEditor();
          }}
          options={{
            readOnly: false,
            originalEditable: false,
            fontSize: 12,
            fontFamily: 'JetBrains Mono',
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            lineNumbers: 'on',
            renderSideBySide: true,
            padding: { top: 28 },
          }}
        />
      </div>

      {/* Developer Governance Approval Bar */}
      <div className="p-3 bg-zinc-925 border-t border-zinc-800 shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center space-x-2 text-xs font-mono text-zinc-400">
            <ShieldCheck size={16} strokeWidth={1.5} className="text-zinc-500 shrink-0" />
            <span>
              <strong className="text-zinc-300">Governance:</strong>{' '}
              {applyError ? (
                <span className="text-rose-400">{applyError}</span>
              ) : appliedInfo ? (
                <span className="text-semantic-emerald">{appliedInfo.message}</span>
              ) : (
                'Fixes are never merged automatically. Patches are written only upon explicit developer approval.'
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative">
              <GitCommit size={13} className="absolute left-2.5 top-2.5 text-zinc-500" />
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 text-zinc-200 text-xs font-mono rounded pl-7 pr-3 py-1.5 w-72 focus:outline-none focus:border-zinc-600"
              />
            </div>

            <button
              onClick={handleApplyFix}
              disabled={isApplying || Boolean(appliedInfo)}
              className={`px-4 py-1.5 rounded text-xs font-mono font-medium flex items-center space-x-1.5 border transition-colors ${
                appliedInfo
                  ? 'bg-semantic-emerald text-zinc-950 border-semantic-emerald font-bold'
                  : isApplying
                  ? 'bg-zinc-800 text-zinc-400 border-zinc-700 cursor-not-allowed'
                  : 'bg-zinc-50 text-zinc-950 hover:bg-zinc-200 border-zinc-200 font-semibold shadow-sm'
              }`}
            >
              {appliedInfo ? (
                <>
                  <Check size={13} strokeWidth={2} />
                  <span>Patch Applied</span>
                </>
              ) : isApplying ? (
                <>
                  <RotateCw size={13} className="animate-spin" />
                  <span>Applying Patch...</span>
                </>
              ) : (
                <span>Approve &amp; Apply Repair</span>
              )}
            </button>

            {appliedInfo && onRerunPipeline && (
              <button
                type="button"
                onClick={onRerunPipeline}
                disabled={isRerunning}
                className="px-3.5 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-semibold inline-flex items-center space-x-1.5"
              >
                <RotateCw size={13} className={isRerunning ? 'animate-spin' : ''} />
                <span>{isRerunning ? 'Verifying...' : 'Re-run Checks'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import { ShieldCheck, Check, Copy, RotateCw } from 'lucide-react';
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
  const [isApplying, setIsApplying] = useState(false);
  const [appliedInfo, setAppliedInfo] = useState(null);
  const [applyError, setApplyError] = useState('');
  const [copied, setCopied] = useState(false);
  const [sideBySide, setSideBySide] = useState(true);
  const modifiedEditorRef = useRef(null);

  useEffect(() => {
    setAppliedInfo(null);
    setApplyError('');
  }, [defectFile, repository, prNumber, repairedCode]);

  const handleCopyCode = () => {
    const latest = modifiedEditorRef.current?.getValue?.() || repairedCode || '';
    navigator.clipboard.writeText(latest);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleApplyFix = async () => {
    setIsApplying(true);
    setApplyError('');
    try {
      const latestPatch = modifiedEditorRef.current?.getValue?.() || repairedCode;
      const res = await apiClient.applyOneClickRepair({
        repository,
        prNumber,
        filePath: defectFile,
        commitMessage: `fix(${defectFile ? defectFile.split('/').pop() : 'api'}): apply local test fix`,
        repairedCodePatch: latestPatch,
      });
      setAppliedInfo(res);
      if (onRepairApplied) onRepairApplied();
    } catch (err) {
      setApplyError(err.message || 'Could not save fix locally.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Clean Non-Overlapping Diff Header Bar */}
      <div className="grid grid-cols-2 bg-zinc-900/90 border-b border-zinc-800 shrink-0 select-none">
        <div className="px-4 py-2 border-r border-zinc-800 text-xs text-zinc-300 font-medium flex items-center justify-between">
          <span>Current Code ({defectFile || `PR #${prNumber}`})</span>
          <span className="text-[11px] text-zinc-500">Unchanged original</span>
        </div>
        <div className="px-4 py-2 text-xs text-emerald-300 font-medium flex items-center justify-between gap-2">
          <span>Suggested Fix (Editable) · Green = added lines</span>
          <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSideBySide(true)}
              className={`px-2 py-0.5 rounded transition-colors ${sideBySide ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              Side-by-Side
            </button>
            <button
              type="button"
              onClick={() => setSideBySide(false)}
              className={`px-2 py-0.5 rounded transition-colors ${!sideBySide ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              Inline
            </button>
          </div>
        </div>
      </div>

      {/* Monaco Diff Canvas */}
      <div className="flex-1 relative bg-zinc-950 min-h-0">
        <DiffEditor
          height="100%"
          original={originalCode}
          modified={repairedCode}
          language="javascript"
          theme="vs-dark"
          onMount={(editor) => {
            modifiedEditorRef.current = editor.getModifiedEditor();
            editor.getOriginalEditor()?.updateOptions({ wordWrap: 'on', wrappingStrategy: 'advanced' });
            editor.getModifiedEditor()?.updateOptions({ wordWrap: 'on', wrappingStrategy: 'advanced' });
          }}
          options={{
            readOnly: false,
            originalEditable: false,
            fontSize: 12,
            fontFamily: 'JetBrains Mono',
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            lineNumbers: 'on',
            renderSideBySide: sideBySide,
            wordWrap: 'on',
            diffWordWrap: 'on',
            wordWrapOverride1: 'on',
            wordWrapOverride2: 'on',
            renderOverviewRuler: false,
            padding: { top: 12 },
          }}
        />
      </div>

      {/* Clear, Honest Bottom Action Bar */}
      <div className="px-5 py-3 bg-zinc-900/80 border-t border-zinc-800 shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center space-x-2 text-xs text-zinc-400">
            <ShieldCheck size={16} className="text-zinc-500 shrink-0" />
            <span>
              {applyError ? (
                <span className="text-rose-400">{applyError}</span>
              ) : appliedInfo ? (
                <span className="text-emerald-400">
                  Saved to your local test copy ({appliedInfo.patchedFilePath || defectFile}). Click Re-run Checks to verify the fix passes!
                </span>
              ) : (
                'This only saves to your local temporary copy so you can test the fix — it never modifies the GitHub repo.'
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyCode}
              className="px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium inline-flex items-center space-x-1.5 transition-colors"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy Fixed Code'}</span>
            </button>

            <button
              type="button"
              onClick={handleApplyFix}
              disabled={isApplying || Boolean(appliedInfo)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1.5 border transition-colors ${
                appliedInfo
                  ? 'bg-emerald-500 text-zinc-950 border-emerald-500'
                  : isApplying
                  ? 'bg-zinc-800 text-zinc-400 border-zinc-700 cursor-not-allowed'
                  : 'bg-zinc-100 text-zinc-950 hover:bg-white border-zinc-200'
              }`}
            >
              {appliedInfo ? (
                <>
                  <Check size={13} strokeWidth={2.5} />
                  <span>Saved Locally</span>
                </>
              ) : isApplying ? (
                <>
                  <RotateCw size={13} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save &amp; Test Fix Locally</span>
              )}
            </button>

            {appliedInfo && onRerunPipeline && (
              <button
                type="button"
                onClick={onRerunPipeline}
                disabled={isRerunning}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center space-x-1.5"
              >
                <RotateCw size={13} className={isRerunning ? 'animate-spin' : ''} />
                <span>{isRerunning ? 'Verifying fix...' : 'Re-run Checks'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

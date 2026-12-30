import React, { useState, useRef, useEffect } from 'react';
import Editor, { DiffEditor } from '@monaco-editor/react';
import { ShieldCheck, Check, Copy, RotateCw } from 'lucide-react';
import { apiClient } from '../../shared/api/apiClient';

/**
 * Returns 1-indexed line numbers in `modified` that were newly added/changed compared to `original`.
 */
function findAddedLineNumbers(original = '', modified = '') {
  const origLines = String(original).replace(/\r\n/g, '\n').split('\n');
  const modLines = String(modified).replace(/\r\n/g, '\n').split('\n');
  const origCounts = new Map();
  for (const l of origLines) origCounts.set(l, (origCounts.get(l) || 0) + 1);

  const added = [];
  const remaining = new Map(origCounts);
  for (let i = 0; i < modLines.length; i += 1) {
    const line = modLines[i];
    const count = remaining.get(line) || 0;
    if (count > 0) {
      remaining.set(line, count - 1);
    } else if (line.trim().length > 0) {
      added.push(i + 1);
    }
  }
  return added;
}

export const MonacoDiffSection = ({
  originalCode,
  repairedCode,
  problemLines = [],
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
  const [viewMode, setViewMode] = useState('split'); // 'split' | 'inline'
  const originalEditorRef = useRef(null);
  const modifiedEditorRef = useRef(null);
  const monacoRef = useRef(null);
  const origDecorationsRef = useRef([]);
  const modDecorationsRef = useRef([]);

  useEffect(() => {
    setAppliedInfo(null);
    setApplyError('');
  }, [defectFile, repository, prNumber, repairedCode]);

  const applyHighlights = () => {
    const monaco = monacoRef.current;
    if (!monaco || viewMode !== 'split') return;

    const origEd = originalEditorRef.current;
    const modEd = modifiedEditorRef.current;
    const addedLines = findAddedLineNumbers(originalCode, repairedCode);
    const removedOrChanged = findAddedLineNumbers(repairedCode, originalCode);
    const redLines = [...new Set([...(problemLines || []), ...removedOrChanged])].filter((n) => n > 0).sort((a, b) => a - b);

    if (origEd) {
      origDecorationsRef.current = origEd.deltaDecorations(
        origDecorationsRef.current,
        redLines.map((ln) => ({
          range: new monaco.Range(ln, 1, ln, 1),
          options: {
            isWholeLine: true,
            className: 'test360-problem-line',
            linesDecorationsClassName: 'test360-problem-gutter',
          },
        }))
      );
      if (redLines.length > 0) origEd.revealLineInCenter(redLines[0]);
    }

    if (modEd) {
      modDecorationsRef.current = modEd.deltaDecorations(
        modDecorationsRef.current,
        addedLines.map((ln) => ({
          range: new monaco.Range(ln, 1, ln, 1),
          options: {
            isWholeLine: true,
            className: 'test360-added-line',
            linesDecorationsClassName: 'test360-added-gutter',
          },
        }))
      );
      if (addedLines.length > 0) {
        const focusLine =
          (redLines.length > 0 && addedLines.find((ln) => ln >= redLines[0] - 2)) ||
          addedLines.find((ln) => ln > 3) ||
          addedLines[0];
        modEd.revealLineInCenter(focusLine);
      }
    }
  };

  useEffect(() => {
    applyHighlights();
  }, [originalCode, repairedCode, JSON.stringify(problemLines), viewMode]);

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

  const commonEditorOptions = {
    fontSize: 12,
    fontFamily: 'JetBrains Mono',
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    lineNumbers: 'on',
    wordWrap: 'on',
    renderOverviewRuler: false,
    overviewRulerLanes: 0,
    padding: { top: 12 },
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Clean Header Bar */}
      <div className="grid grid-cols-2 bg-zinc-900/90 border-b border-zinc-800 shrink-0 select-none">
        <div className="px-4 py-2 border-r border-zinc-800 text-xs text-rose-300 font-medium flex items-center justify-between">
          <span>Current Code ({defectFile || `PR #${prNumber}`})</span>
          <span className="text-[11px] text-rose-400/90">Red = issue found</span>
        </div>
        <div className="px-4 py-2 text-xs text-emerald-300 font-medium flex items-center justify-between gap-2">
          <span>Suggested Fix (Editable) · Green = fix</span>
          <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`px-2 py-0.5 rounded transition-colors ${viewMode === 'split' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              Side-by-Side
            </button>
            <button
              type="button"
              onClick={() => setViewMode('inline')}
              className={`px-2 py-0.5 rounded transition-colors ${viewMode === 'inline' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              Inline
            </button>
          </div>
        </div>
      </div>

      {/* Code Comparison Canvas */}
      <div className="flex-1 relative bg-zinc-950 min-h-0">
        {viewMode === 'split' ? (
          <div className="grid grid-cols-2 h-full w-full">
            {/* Left: Continuous Read-Only Original Code with RED highlights on issue lines */}
            <div className="h-full border-r border-zinc-800 min-w-0">
              <Editor
                height="100%"
                value={originalCode}
                language="javascript"
                theme="vs-dark"
                onMount={(editor, monaco) => {
                  originalEditorRef.current = editor;
                  monacoRef.current = monaco;
                  applyHighlights();
                }}
                options={{
                  ...commonEditorOptions,
                  readOnly: true,
                }}
              />
            </div>

            {/* Right: Editable Suggested Fix with GREEN highlights on fix lines */}
            <div className="h-full min-w-0">
              <Editor
                height="100%"
                value={repairedCode}
                language="javascript"
                theme="vs-dark"
                onMount={(editor, monaco) => {
                  modifiedEditorRef.current = editor;
                  monacoRef.current = monaco;
                  applyHighlights();
                }}
                options={{
                  ...commonEditorOptions,
                  readOnly: false,
                }}
              />
            </div>
          </div>
        ) : (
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
              ...commonEditorOptions,
              readOnly: false,
              originalEditable: false,
              renderSideBySide: false,
              diffWordWrap: 'on',
            }}
          />
        )}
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

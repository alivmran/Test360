import React, { useState, useEffect } from 'react';
import { Layers, Braces, Sparkles, Play, RotateCw, Download, CheckCircle2, AlertCircle, Cpu, ArrowRight } from 'lucide-react';
import { HybridMatrixTable } from './HybridMatrixTable';
import { TemplateOutputViewer } from './TemplateOutputViewer';
import { apiClient } from '../../shared/api/apiClient';

const mapExecutionTierToTab = (tier) => {
  const normalized = (tier || '').toLowerCase();
  if (normalized.includes('unit')) return 'jest';
  if (normalized.includes('smoke') || normalized.includes('ui') || normalized.includes('browser')) {
    return 'playwright';
  }
  if (normalized.includes('load') || normalized.includes('speed')) return 'autocannon';
  return 'supertest';
};

export const View3TestSpec = ({
  repository = '',
  testCases = [],
  templates = {},
  rawJsonMatrix = '',
  onSynthesize,
  onRunTests,
  isRunningTests = false,
  onNavigateToOverview,
  onExport,
}) => {
  const [showRawJson, setShowRawJson] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState(testCases?.[0]?.id || null);
  const [selectedTemplateTab, setSelectedTemplateTab] = useState('supertest');
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [banner, setBanner] = useState(null); // { type: 'success' | 'error', text: string }
  const [slmStatus, setSlmStatus] = useState(null);

  useEffect(() => {
    let active = true;
    apiClient
      .getSlmStatus()
      .then((res) => {
        if (active) setSlmStatus(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (testCases?.length > 0 && !testCases.some((tc) => tc.id === selectedCaseId)) {
      setSelectedCaseId(testCases[0].id);
    }
  }, [testCases, selectedCaseId]);

  const handleSelectCase = (testCase) => {
    setSelectedCaseId(testCase.id);
    if (!showRawJson && testCase.executionTier) {
      setSelectedTemplateTab(mapExecutionTierToTab(testCase.executionTier));
    }
  };

  const handleSynthesizeClick = async () => {
    if (!onSynthesize) return;
    setIsSynthesizing(true);
    setBanner(null);
    try {
      const res = await onSynthesize();
      const modeLabel =
        res?.slmStatus?.mode === 'ollama-live' ? 'Ollama Live' : 'BVA + Fallback';
      setBanner({
        type: 'success',
        text: `${res?.message || 'Test cases generated.'} (${modeLabel})`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not generate test cases.' });
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleRunTestsClick = async () => {
    if (!onRunTests || isRunningTests) return;
    setBanner(null);
    try {
      await onRunTests();
      setBanner({
        type: 'success',
        text: 'All tests finished executing against the repository.',
        showOverviewLink: true,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not run tests.' });
    }
  };

  const handleExportClick = async () => {
    if (!onExport) return;
    setIsExporting(true);
    setBanner(null);
    try {
      const res = await onExport();
      setBanner({
        type: 'success',
        text: res?.message || 'Compiled test files exported to disk.',
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Export failed.' });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden">
      {/* Top Banner */}
      <div className="h-12 border-b border-zinc-800 bg-zinc-950 px-5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center space-x-3 text-xs min-w-0">
          <span className="text-zinc-200 font-semibold flex items-center space-x-2 shrink-0">
            <Layers size={15} className="text-indigo-400" />
            <span>Generated Tests</span>
          </span>
          <span className="text-zinc-700 hidden sm:inline">|</span>
          {slmStatus && (
            <span
              className={`hidden md:inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full text-[11px] border shrink-0 ${
                slmStatus.online && slmStatus.modelInstalled
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800'
              }`}
              title={`Ollama URL: ${slmStatus.ollamaUrl || 'http://127.0.0.1:11434'} · Model: ${slmStatus.configuredModel || 'test360-coder'}`}
            >
              <Cpu size={11} />
              <span>
                {slmStatus.online && slmStatus.modelInstalled
                  ? 'SLM Online'
                  : slmStatus.online
                  ? 'Ollama Ready (Model Pending)'
                  : 'Local Fuzzer Active'}
              </span>
            </span>
          )}
          <span className="text-zinc-400 truncate hidden xl:inline">
            {repository ? `Repo: ${repository}` : 'Review generated scenarios and compiled code.'}
          </span>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          {onSynthesize && (
            <button
              type="button"
              onClick={handleSynthesizeClick}
              disabled={isSynthesizing || isRunningTests}
              className="px-3 py-1.5 text-xs rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium flex items-center space-x-1.5 transition-colors"
            >
              <Sparkles size={13} className={isSynthesizing ? 'animate-spin' : ''} />
              <span>{isSynthesizing ? 'Generating...' : 'Generate Test Cases'}</span>
            </button>
          )}

          {onRunTests && (
            <button
              type="button"
              onClick={handleRunTestsClick}
              disabled={isRunningTests || isSynthesizing}
              className="px-3 py-1.5 text-xs rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium flex items-center space-x-1.5 transition-colors"
            >
              {isRunningTests ? (
                <RotateCw size={13} className="animate-spin" />
              ) : (
                <Play size={13} />
              )}
              <span>{isRunningTests ? 'Running Tests...' : 'Run Tests'}</span>
            </button>
          )}

          {onExport && (
            <button
              type="button"
              onClick={handleExportClick}
              disabled={isExporting}
              className="px-3 py-1.5 text-xs rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 disabled:opacity-50 flex items-center space-x-1.5 transition-colors"
              title="Write compiled Jest/Supertest files into the repository's tests/generated folder"
            >
              <Download size={13} />
              <span className="hidden sm:inline">{isExporting ? 'Exporting...' : 'Export to Disk'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowRawJson(!showRawJson)}
            className={`px-3 py-1.5 text-xs rounded-lg border flex items-center space-x-1.5 transition-colors shrink-0 ${
              showRawJson
                ? 'bg-indigo-600/20 text-indigo-200 border-indigo-500/40 font-medium'
                : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-zinc-100'
            }`}
          >
            <Braces size={13} />
            <span>{showRawJson ? 'Hide JSON' : 'Raw JSON'}</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-5 py-2 text-xs border-b flex items-center justify-between shrink-0 ${
            banner.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/50 text-emerald-200'
              : 'bg-rose-950/40 border-rose-800/50 text-rose-200'
          }`}
        >
          <span className="flex items-center space-x-2">
            {banner.type === 'success' ? (
              <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle size={14} className="text-rose-400 shrink-0" />
            )}
            <span>{banner.text}</span>
          </span>
          <div className="flex items-center space-x-3 ml-4 shrink-0">
            {banner.showOverviewLink && onNavigateToOverview && (
              <button
                type="button"
                onClick={onNavigateToOverview}
                className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-medium inline-flex items-center space-x-1 transition-colors"
              >
                <span>View Results</span>
                <ArrowRight size={12} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-zinc-400 hover:text-zinc-200"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* Split Inspector */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <HybridMatrixTable
          testCases={testCases}
          selectedCaseId={selectedCaseId}
          onSelectCase={handleSelectCase}
        />
        <TemplateOutputViewer
          templates={templates}
          rawJsonMatrix={rawJsonMatrix}
          showRawJson={showRawJson}
          selectedTab={selectedTemplateTab}
          onSelectTab={setSelectedTemplateTab}
        />
      </div>
    </div>
  );
};

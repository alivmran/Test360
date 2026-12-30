import React, { useState } from 'react';
import { Terminal, Download, AlertCircle, CheckCircle2, ArrowRight, ListChecks } from 'lucide-react';
import { HardenedTelemetry } from './HardenedTelemetry';
import { SelfHealingStepper } from './SelfHealingStepper';
import { LiveTerminalStream } from './LiveTerminalStream';

export const View4Sandbox = ({
  logs = [],
  scorecard = null,
  selfHealingSteps = [],
  telemetry = {},
  onNavigateToStage,
}) => {
  const [rightTab, setRightTab] = useState('issues'); // 'issues' | 'console'

  const handleDownloadLogs = () => {
    const raw = (logs || []).map((l) => `[${l.timestamp}] [${l.stream}] ${l.message}`).join('\n');
    const blob = new Blob([raw], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `test360-run-logs-${telemetry?.prNumber || 'live'}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Combine all executed test cases across tiers so user clearly sees WHICH test caused WHICH error
  const allCases = [
    ...(scorecard?.tiers?.unit?.cases || []).map((c) => ({ ...c, tierLabel: 'Unit Test' })),
    ...(scorecard?.tiers?.api?.cases || []).map((c) => ({ ...c, tierLabel: 'API Test' })),
    ...(scorecard?.tiers?.uiSmoke?.cases || []).map((c) => ({ ...c, tierLabel: 'Browser Test' })),
    ...(scorecard?.tiers?.load?.cases || []).map((c) => ({ ...c, tierLabel: 'Speed Test' })),
  ];
  const failedCases = allCases.filter((c) => c.status === 'failed');
  const passedCases = allCases.filter((c) => c.status === 'passed');

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden">
      {/* Clean Top Bar */}
      <div className="h-14 border-b border-zinc-800 bg-zinc-950 px-5 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center space-x-3">
          <Terminal size={16} className="text-indigo-400" />
          <div>
            <h1 className="text-sm font-semibold text-zinc-100">Test Results &amp; Logs</h1>
            <p className="text-xs text-zinc-400">
              See exactly which test failed, why it failed, and the raw console output.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setRightTab('issues')}
              className={`px-3 py-1 rounded-md inline-flex items-center space-x-1.5 font-medium transition-colors ${
                rightTab === 'issues' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ListChecks size={13} />
              <span>Issues by Test ({failedCases.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setRightTab('console')}
              className={`px-3 py-1 rounded-md inline-flex items-center space-x-1.5 font-medium transition-colors ${
                rightTab === 'console' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Terminal size={13} />
              <span>Raw Console ({logs.length})</span>
            </button>
          </div>

          <button
            onClick={handleDownloadLogs}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center space-x-1.5 transition-colors"
          >
            <Download size={13} />
            <span>Download</span>
          </button>
        </div>
      </div>

      {/* Main Split */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <div className="w-full lg:w-5/12 border-r border-zinc-800 bg-zinc-950 flex flex-col h-full overflow-y-auto">
          <HardenedTelemetry telemetry={telemetry} />
          <SelfHealingStepper steps={selfHealingSteps} onNavigateToStage={onNavigateToStage} />
        </div>

        {rightTab === 'console' ? (
          <LiveTerminalStream logs={logs} />
        ) : (
          <div className="w-full lg:w-7/12 bg-zinc-950 overflow-y-auto p-5 space-y-5">
            {allCases.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-xl">
                No tests have run yet. Click <strong className="text-zinc-300">Run Checks</strong> above.
              </div>
            ) : (
              <>
                {/* Failed Tests Grouped Clearly */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold text-zinc-200 flex items-center space-x-1.5">
                      <AlertCircle size={14} className="text-rose-400" />
                      <span>Failed Tests ({failedCases.length})</span>
                    </h2>
                    {failedCases.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onNavigateToStage?.('diagnostics-fix')}
                        className="text-xs text-indigo-400 hover:text-indigo-300 inline-flex items-center space-x-1"
                      >
                        <span>Go to Suggested Fix</span>
                        <ArrowRight size={12} />
                      </button>
                    )}
                  </div>

                  {failedCases.length === 0 ? (
                    <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-center space-x-2">
                      <CheckCircle2 size={15} />
                      <span>Zero failed tests — every check passed cleanly!</span>
                    </div>
                  ) : (
                    failedCases.map((fc) => (
                      <div
                        key={`${fc.tierLabel}-${fc.id}`}
                        className="p-4 rounded-xl bg-rose-950/15 border border-rose-900/40 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center space-x-2 min-w-0">
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 shrink-0">
                              {fc.id}
                            </span>
                            <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 shrink-0">
                              {fc.tierLabel}
                            </span>
                            <span className="text-xs font-medium text-zinc-100 truncate">
                              {fc.name}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                            {fc.duration}
                          </span>
                        </div>
                        {fc.error && (
                          <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-rose-200/90 break-words leading-relaxed">
                            {fc.error}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Passed Tests Summary */}
                <div className="space-y-2 pt-2 border-t border-zinc-800">
                  <h2 className="text-xs font-semibold text-zinc-300 flex items-center space-x-1.5">
                    <CheckCircle2 size={14} className="text-emerald-400" />
                    <span>Passed Tests ({passedCases.length})</span>
                  </h2>
                  <div className="space-y-1.5">
                    {passedCases.map((pc) => (
                      <div
                        key={`${pc.tierLabel}-${pc.id}`}
                        className="px-3.5 py-2 rounded-lg bg-zinc-900/50 border border-zinc-800/80 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center space-x-2 min-w-0">
                          <span className="font-mono text-[11px] text-emerald-400 shrink-0">{pc.id}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-400 shrink-0">
                            {pc.tierLabel}
                          </span>
                          <span className="text-zinc-300 truncate">{pc.name}</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-500 shrink-0">{pc.duration}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

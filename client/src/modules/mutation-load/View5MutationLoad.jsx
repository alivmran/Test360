import React from 'react';
import { RotateCw } from 'lucide-react';
import { AutocannonLatencyCharts } from './AutocannonLatencyCharts';
import { MutantMatrixTable } from './MutantMatrixTable';

export const View5MutationLoad = ({
  mutants = [],
  autocannonMetrics = [],
  onRerunPipeline,
  isRerunning,
}) => {
  const killedCount = (mutants || []).filter((m) => m.verdict === 'KILLED').length;
  const survivedCount = (mutants || []).filter((m) => m.verdict === 'SURVIVED').length;
  const total = mutants?.length || 0;
  const killRate = total > 0 ? ((killedCount / total) * 100).toFixed(1) : '0.0';

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header & Mutation Summary Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-zinc-800 gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-mono text-zinc-500 mb-1">
            <span>STAGE 7</span>
            <span>/</span>
            <span>REAL BABEL AST FAULT INJECTION &amp; CONCURRENCY BENCHMARK</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-50">
            Mutation Kill Score &amp; Autocannon Load Telemetry
          </h1>
          <p className="text-xs text-zinc-400 font-mono mt-1">
            20-Mutant Blast-Radius Cap &bull; Real @babel/parser Fault Injection &bull; Live Autocannon Metrics
          </p>
        </div>

        <div className="flex items-center space-x-3">
          {total === 0 && onRerunPipeline && (
            <button
              type="button"
              onClick={onRerunPipeline}
              disabled={isRerunning}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center space-x-1.5"
            >
              <RotateCw size={13} className={isRerunning ? 'animate-spin' : ''} />
              <span>{isRerunning ? 'Running checks...' : 'Run Mutation & Load'}</span>
            </button>
          )}

          {/* Mutation Score Card */}
          <div className="flex items-center space-x-3 bg-zinc-925 border border-zinc-800 p-2.5 rounded">
            <div className="text-right font-mono">
              <span className="text-[10px] text-zinc-500 block uppercase">Kill Score</span>
              <span className="text-lg font-bold text-semantic-emerald">
                {total > 0 ? `${killRate}%` : '—'}
              </span>
            </div>
            <div className="h-8 w-px bg-zinc-800"></div>
            <div className="text-[11px] font-mono text-zinc-400 space-y-0.5">
              <div className="text-semantic-emerald font-semibold">{killedCount} Killed</div>
              <div className="text-semantic-amber">{survivedCount} Survived</div>
            </div>
          </div>
        </div>
      </div>

      <AutocannonLatencyCharts metrics={autocannonMetrics} />
      <MutantMatrixTable mutants={mutants} />
    </div>
  );
};

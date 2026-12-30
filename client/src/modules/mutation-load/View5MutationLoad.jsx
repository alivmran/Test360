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
  const caughtCount = (mutants || []).filter((m) => m.verdict === 'KILLED').length;
  const missedCount = (mutants || []).filter((m) => m.verdict === 'SURVIVED').length;
  const total = mutants?.length || 0;
  const catchRate = total > 0 ? Math.round((caughtCount / total) * 100) : 0;

  return (
    <div className="p-6 sm:p-8 space-y-6 max-w-6xl mx-auto">
      {/* Friendly Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-5 border-b border-zinc-800 gap-4">
        <div className="max-w-2xl">
          <h1 className="text-xl font-bold tracking-tight text-zinc-50">
            Test Quality &amp; API Speed
          </h1>
          <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
            First we stress-test how fast your API responds under heavy traffic. Then we intentionally
            break small parts of your code (simulated bugs) to check whether your tests actually catch them.
          </p>
        </div>

        <div className="flex items-center space-x-3 shrink-0">
          {total === 0 && onRerunPipeline && (
            <button
              type="button"
              onClick={onRerunPipeline}
              disabled={isRerunning}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center space-x-1.5"
            >
              <RotateCw size={13} className={isRerunning ? 'animate-spin' : ''} />
              <span>{isRerunning ? 'Running checks...' : 'Run Quality & Speed Check'}</span>
            </button>
          )}

          {/* Simple Score Card */}
          <div className="flex items-center space-x-3 bg-zinc-900/70 border border-zinc-800 px-4 py-2.5 rounded-xl">
            <div className="text-right">
              <span className="text-[11px] text-zinc-400 block">Bugs Caught</span>
              <span className="text-lg font-bold text-emerald-400">
                {total > 0 ? `${catchRate}%` : '—'}
              </span>
            </div>
            <div className="h-8 w-px bg-zinc-800"></div>
            <div className="text-xs space-y-0.5">
              <div className="text-emerald-400 font-medium">{caughtCount} caught</div>
              <div className="text-amber-400">{missedCount} missed</div>
            </div>
          </div>
        </div>
      </div>

      <AutocannonLatencyCharts metrics={autocannonMetrics} />
      <MutantMatrixTable mutants={mutants} />
    </div>
  );
};

import React from 'react';
import { CheckCircle2, AlertTriangle, FolderGit2, ShieldCheck, Gauge } from 'lucide-react';

export const KpiCards = ({ scorecard, onNavigateToStage, onCardAction }) => {
  if (!scorecard) return null;

  const tiersList = scorecard.tiers ? Object.values(scorecard.tiers) : [];
  const executedTiers = tiersList.filter((t) => t?.status === 'passed' || t?.status === 'failed');
  const passedTiers = executedTiers.filter((t) => t.status === 'passed').length;
  const failedTiers = executedTiers.filter((t) => t.status === 'failed').length;
  const totalExecutedTiers = executedTiers.length;
  const isPendingRun = scorecard.status === 'queued' || totalExecutedTiers === 0;

  const unitTotal = scorecard.tiers?.unit?.total || 0;
  const unitPassed = scorecard.tiers?.unit?.passed || 0;
  const apiTotal = scorecard.tiers?.api?.total || 0;
  const apiPassed = scorecard.tiers?.api?.passed || 0;
  const totalCases = unitTotal + apiTotal;
  const passedCases = unitPassed + apiPassed;
  const passRate = totalCases > 0 ? Math.round((passedCases / totalCases) * 100) : 0;

  const durationLabel =
    scorecard.totalDurationMs > 0
      ? `${(scorecard.totalDurationMs / 1000).toFixed(1)}s`
      : '—';

  const p90 = scorecard.latency?.p90 ?? scorecard.tiers?.load?.p90 ?? 0;
  const rps = scorecard.tiers?.load?.rps ?? 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {/* Card 1: Checks Passed */}
      <button
        type="button"
        onClick={() => onCardAction?.('checks')}
        className="text-left bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 transition-all flex flex-col justify-between"
      >
        <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
          <span>Checks</span>
          {failedTiers > 0 ? (
            <AlertTriangle size={15} className="text-rose-400" />
          ) : isPendingRun ? (
            <Gauge size={15} className="text-zinc-500" />
          ) : (
            <CheckCircle2 size={15} className="text-emerald-400" />
          )}
        </div>
        <div>
          <div className="text-xl font-bold text-zinc-100">
            {isPendingRun ? 'Not run yet' : `${passedTiers} of ${totalExecutedTiers} tiers passed`}
          </div>
          <p className={`text-xs mt-1 ${failedTiers > 0 ? 'text-rose-400' : 'text-zinc-400'}`}>
            {isPendingRun
              ? 'Click Run Checks to execute'
              : failedTiers > 0
              ? `${failedTiers} ${failedTiers === 1 ? 'category' : 'categories'} failed · ${durationLabel}`
              : `Ran in ${durationLabel}`}
          </p>
        </div>
      </button>

      {/* Card 2: Files Checked */}
      <button
        type="button"
        onClick={() => onNavigateToStage?.('ast-graph')}
        className="text-left bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 transition-all flex flex-col justify-between"
      >
        <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
          <span>Files Analyzed</span>
          <FolderGit2 size={15} className="text-zinc-400" />
        </div>
        <div>
          <div className="text-xl font-bold text-zinc-100">
            {scorecard.blastRadius?.routesImpacted ?? 0} routes
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            {scorecard.blastRadius?.filesTraversed ?? 0} files mapped &rarr;
          </p>
        </div>
      </button>

      {/* Card 3: Real Mutation Kill Score (or Pass Rate) */}
      <button
        type="button"
        onClick={() => onNavigateToStage?.('mutation-load')}
        className="text-left bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 transition-all flex flex-col justify-between"
      >
        <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
          <span>{(scorecard.mutationScore?.sampled || 0) > 0 ? 'Bug Catch Rate' : 'Unit & API Pass Rate'}</span>
          <ShieldCheck
            size={15}
            className={
              isPendingRun
                ? 'text-zinc-500'
                : (scorecard.mutationScore?.score || passRate) >= 70
                ? 'text-emerald-400'
                : 'text-amber-400'
            }
          />
        </div>
        <div>
          <div className="text-xl font-bold text-zinc-100">
            {isPendingRun
              ? 'Not run yet'
              : (scorecard.mutationScore?.sampled || 0) > 0
              ? `${Number(scorecard.mutationScore.score).toFixed(0)}% caught`
              : totalCases > 0
              ? `${passRate}% passed`
              : 'Not run yet'}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            {isPendingRun
              ? 'View synthesized tests →'
              : (scorecard.mutationScore?.sampled || 0) > 0
              ? `Caught ${scorecard.mutationScore.killed} of ${scorecard.mutationScore.sampled} simulated bugs →`
              : `${passedCases} of ${totalCases} real checks passed →`}
          </p>
        </div>
      </button>

      {/* Card 4: Real Autocannon API Speed */}
      <button
        type="button"
        onClick={() => onCardAction?.('speed')}
        className="text-left bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 transition-all flex flex-col justify-between"
      >
        <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
          <span>API Speed (Autocannon)</span>
          <Gauge size={15} className={p90 > 0 ? 'text-indigo-400' : 'text-zinc-500'} />
        </div>
        <div>
          <div className="text-xl font-bold text-zinc-100">
            {isPendingRun || !scorecard.tiers?.load || scorecard.tiers.load.status === 'pending'
              ? '—'
              : `${p90} ms`}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            {isPendingRun || !scorecard.tiers?.load || scorecard.tiers.load.status === 'pending'
              ? 'Load benchmark not run'
              : rps > 0
              ? `p90 latency · ${rps.toLocaleString()} req/s`
              : 'Measured under live load'}
          </p>
        </div>
      </button>
    </div>
  );
};

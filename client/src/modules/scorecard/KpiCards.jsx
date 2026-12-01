import React from 'react';
import { CheckCircle2, AlertTriangle, FolderGit2, ShieldCheck, Gauge } from 'lucide-react';

export const KpiCards = ({ scorecard, onNavigateToStage, onCardAction }) => {
  if (!scorecard) return null;

  const tiersList = scorecard.tiers ? Object.values(scorecard.tiers) : [];
  const passedTiers = tiersList.filter((t) => t.status === 'passed').length;
  const failedTiers = tiersList.filter((t) => t.status === 'failed').length;
  const totalTiers = tiersList.length || 4;
  const isPendingRun = scorecard.status === 'queued' || (passedTiers === 0 && failedTiers === 0);

  const mutationScore = scorecard.mutationKillScore?.score ?? scorecard.mutationScore?.score ?? 0;
  const killedCount = scorecard.mutationKillScore?.killed ?? scorecard.mutationScore?.killed ?? 0;
  const totalMutants = scorecard.mutationKillScore?.sampled ?? scorecard.mutationScore?.sampled ?? 0;

  const durationLabel =
    scorecard.totalPipelineDuration ||
    (scorecard.totalDurationMs ? `${(scorecard.totalDurationMs / 1000).toFixed(1)}s` : '—');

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
            {isPendingRun ? 'Not run yet' : `${passedTiers} of ${totalTiers} passed`}
          </div>
          <p className={`text-xs mt-1 ${failedTiers > 0 ? 'text-rose-400' : 'text-zinc-400'}`}>
            {isPendingRun
              ? 'Sandbox execution pending (FYP-II)'
              : failedTiers > 0
              ? `${failedTiers} issue found · ${durationLabel}`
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

      {/* Card 3: Test Quality */}
      <button
        type="button"
        onClick={() => onNavigateToStage?.('test-spec')}
        className="text-left bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 transition-all flex flex-col justify-between"
      >
        <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
          <span>Test Quality</span>
          <ShieldCheck size={15} className={isPendingRun ? 'text-zinc-500' : 'text-emerald-400'} />
        </div>
        <div>
          <div className="text-xl font-bold text-zinc-100">
            {isPendingRun || totalMutants === 0 ? 'Pending run' : `${Number(mutationScore).toFixed(0)}% score`}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            {isPendingRun || totalMutants === 0
              ? 'View synthesized tests →'
              : `Caught ${killedCount} of ${totalMutants} simulated bugs →`}
          </p>
        </div>
      </button>

      {/* Card 4: API Speed */}
      <button
        type="button"
        onClick={() => onCardAction?.('speed')}
        className="text-left bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 transition-all flex flex-col justify-between"
      >
        <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
          <span>API Speed</span>
          <Gauge size={15} className="text-zinc-400" />
        </div>
        <div>
          <div className="text-xl font-bold text-zinc-100">
            {isPendingRun || !scorecard.latency?.p90 ? '—' : `${scorecard.latency.p90} ms`}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            {isPendingRun || !scorecard.latency?.p90 ? 'Load benchmark pending' : 'Response time under load'}
          </p>
        </div>
      </button>
    </div>
  );
};

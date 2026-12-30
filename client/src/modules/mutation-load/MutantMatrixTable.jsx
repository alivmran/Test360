import React, { useState } from 'react';
import { ShieldCheck, AlertTriangle } from 'lucide-react';

const friendlyCategory = (cat = '') => {
  const map = {
    'Condition Removal': 'Removed an if-check',
    'Operator Inversion': 'Flipped an operator',
    'Return Value Mutation': 'Changed status code',
    'Boundary Change': 'Shifted a limit',
    'Statement Deletion': 'Deleted a line',
  };
  return map[cat] || cat || 'Code change';
};

const friendlyHowCaught = (suite) => {
  if (!suite) return 'Tests missed this bug';
  if (/timeout|infinite/i.test(suite)) return 'Caught (blocked infinite hang)';
  if (/exception/i.test(suite)) return 'Caught (triggered crash)';
  return suite.replace(/^Unit\/Behavior Probe:\s*/i, 'Caught by ');
};

export const MutantMatrixTable = ({ mutants = [] }) => {
  const [verdictFilter, setVerdictFilter] = useState('ALL');

  const caughtCount = (mutants || []).filter((m) => m.verdict === 'KILLED').length;
  const missedCount = (mutants || []).filter((m) => m.verdict === 'SURVIVED').length;

  const filteredMutants = (mutants || []).filter((m) => {
    if (verdictFilter === 'KILLED') return m.verdict === 'KILLED';
    if (verdictFilter === 'SURVIVED') return m.verdict === 'SURVIVED';
    return true;
  });

  return (
    <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl overflow-hidden">
      <div className="p-5 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100 flex items-center space-x-2">
            <ShieldCheck size={15} className="text-emerald-400" />
            <span>Simulated Bug Checks ({mutants?.length || 0} tested)</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Each row breaks one line of your code temporarily. <strong className="text-emerald-400">Caught</strong> means your tests noticed the bug; <strong className="text-amber-400">Missed</strong> means you could add a stronger test.
          </p>
        </div>

        {/* Simple Filter Pills */}
        <div className="flex items-center space-x-1 bg-zinc-950 border border-zinc-800 rounded-lg p-1 text-xs shrink-0">
          <button
            onClick={() => setVerdictFilter('ALL')}
            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
              verdictFilter === 'ALL' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            All ({mutants?.length || 0})
          </button>
          <button
            onClick={() => setVerdictFilter('KILLED')}
            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
              verdictFilter === 'KILLED' ? 'bg-emerald-500/15 text-emerald-300' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Caught ({caughtCount})
          </button>
          <button
            onClick={() => setVerdictFilter('SURVIVED')}
            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
              verdictFilter === 'SURVIVED' ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Missed ({missedCount})
          </button>
        </div>
      </div>

      {filteredMutants.length === 0 ? (
        <div className="p-10 text-center text-xs text-zinc-500">
          {mutants.length === 0
            ? 'No simulated bug checks run yet. Click Run Checks to test your suite quality.'
            : 'No items match this filter.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-zinc-950/60 border-b border-zinc-800 text-[11px] text-zinc-400">
              <tr>
                <th className="py-3 px-4 font-medium">File &amp; Line</th>
                <th className="py-3 px-4 font-medium">What We Broke</th>
                <th className="py-3 px-4 font-medium">Code Change</th>
                <th className="py-3 px-4 font-medium">Result</th>
                <th className="py-3 px-4 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {filteredMutants.map((mutant) => {
                const isCaught = mutant.verdict === 'KILLED';
                return (
                  <tr key={mutant.id} className="hover:bg-zinc-900/60 transition-colors">
                    <td className="py-3 px-4 font-mono text-[11px] text-zinc-200 whitespace-nowrap">
                      {mutant.file}
                      <span className="text-zinc-500">:{mutant.line}</span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-800/80 text-zinc-300 border border-zinc-700/60">
                        {friendlyCategory(mutant.category)}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] max-w-[240px]">
                      <div className="truncate text-zinc-400" title={`${mutant.originalAstCode} -> ${mutant.mutatedAstCode}`}>
                        <span className="line-through text-zinc-500">{mutant.originalAstCode}</span>
                        <span className="mx-1.5 text-zinc-600">&rarr;</span>
                        <span className="text-zinc-100">{mutant.mutatedAstCode}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center space-x-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                          isCaught
                            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                            : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {isCaught ? <ShieldCheck size={11} /> : <AlertTriangle size={11} />}
                        <span>{isCaught ? 'Caught' : 'Missed'}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-400 min-w-[180px]">
                      {friendlyHowCaught(mutant.killingTestSuite)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

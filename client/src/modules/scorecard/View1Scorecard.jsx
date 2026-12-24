import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GitBranch,
  GitPullRequest,
  Copy,
  Check,
  ArrowRight,
} from 'lucide-react';
import { KpiCards } from './KpiCards';
import { ExecutionTable } from './ExecutionTable';
import { HistoricalRegressionChart } from './HistoricalRegressionChart';

export const View1Scorecard = ({
  scorecard,
  historicalRuns = [],
  executionLogs = [],
  selectedPrNumber,
  onSelectPrNumber,
  onNavigateToStage,
  onRerunPipeline,
  isRerunning,
}) => {
  const [activeSubTab, setActiveSubTab] = useState('checks'); // 'checks' | 'logs' | 'history' | 'summary'
  const [selectedTier, setSelectedTier] = useState(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Interactive PR Comment Builder state
  const [commentViewMode, setCommentViewMode] = useState('preview'); // 'preview' | 'markdown'
  const [commentVerdict, setCommentVerdict] = useState('auto'); // 'auto' | 'approve' | 'changes'
  const [includeSuites, setIncludeSuites] = useState(true);
  const [includeMetrics, setIncludeMetrics] = useState(true);
  const [includeIssueDetails, setIncludeIssueDetails] = useState(true);
  const [reviewerNote, setReviewerNote] = useState('');

  if (!scorecard) {
    return (
      <div className="p-12 text-center text-zinc-400 font-sans text-sm">
        Loading pull request summary...
      </div>
    );
  }

  const isFailed =
    scorecard.status === 'failed' ||
    scorecard.tiers?.api?.status === 'failed' ||
    scorecard.tiers?.unit?.status === 'failed' ||
    scorecard.tiers?.load?.status === 'failed';
  const isPending = scorecard.status === 'queued';
  const unit = scorecard.tiers?.unit;
  const api = scorecard.tiers?.api;
  const load = scorecard.tiers?.load;
  const speedMs = scorecard.latency?.p90 ?? load?.p90 ?? 0;
  const qualityScore = scorecard.mutationKillScore?.score ?? scorecard.mutationScore?.score ?? 0;

  const sortedPrOptions = [...(historicalRuns || [])].sort((a, b) => b.prNumber - a.prNumber);

  const handleCardAction = (action) => {
    if (action === 'checks') {
      setActiveSubTab('checks');
      setSelectedTier(isFailed ? 'api' : 'unit');
    } else if (action === 'speed') {
      setActiveSubTab('checks');
      setSelectedTier('load');
    }
  };

  const handleSelectHistoricalPr = (prNum) => {
    onSelectPrNumber?.(prNum);
    setSelectedTier(null);
    setActiveSubTab('checks');
  };

  const resolvedVerdictLabel =
    commentVerdict === 'approve'
      ? 'Approved'
      : commentVerdict === 'changes'
      ? 'Changes Requested'
      : isFailed
      ? 'Issue Found'
      : 'All Passed';

  const markdownSummary = [
    `### Test360 AI Check: ${resolvedVerdictLabel} (PR #${scorecard.prNumber})`,
    includeSuites
      ? `- **Unit Tests:** ${unit?.passed ?? 0}/${unit?.total ?? 0} passed\n- **API Tests (Supertest):** ${api?.passed ?? 0}/${api?.total ?? 0} passed\n- **Load Tests (Autocannon):** ${load?.passed ?? 0}/${load?.total ?? 0} passed (${load?.rps ?? 0} req/s)`
      : '',
    includeMetrics
      ? `- **API Speed (p90):** ${speedMs} ms`
      : '',
    includeIssueDetails && isFailed
      ? `\n**Issue:** ${api?.failureMessage || scorecard.isolatedDefect?.description || 'Check failed during live run.'}`
      : '',
    reviewerNote.trim() ? `\n**Reviewer note:** ${reviewerNote.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopySummary = () => {
    navigator.clipboard.writeText(markdownSummary);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  return (
    <div className="p-6 sm:p-8 space-y-6 max-w-6xl mx-auto">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-5 border-b border-zinc-800 gap-4">
        <div className="min-w-0">
          <div className="flex items-center space-x-2 text-xs text-zinc-400 mb-1">
            <span>{scorecard.repository}</span>
            <span>/</span>
            <span>PR #{scorecard.prNumber}</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-50 truncate">
            {scorecard.prTitle}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 mt-1.5">
            <span className="inline-flex items-center space-x-1 font-mono">
              <GitBranch size={12} className="text-zinc-500" />
              <span>{scorecard.branch}</span>
            </span>
            <span>·</span>
            <span>by @{scorecard.author}</span>
          </div>
        </div>

        {/* Interactive PR Selector + Status */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {sortedPrOptions.length > 0 && (
            <select
              aria-label="Select Pull Request"
              value={selectedPrNumber ?? scorecard.prNumber}
              onChange={(e) => handleSelectHistoricalPr(Number(e.target.value))}
              className="bg-zinc-900 border border-zinc-800 text-zinc-200 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-zinc-600 cursor-pointer"
            >
              {sortedPrOptions.map((pr) => (
                <option key={pr.prNumber} value={pr.prNumber}>
                  PR #{pr.prNumber} · {pr.status === 'failed' ? 'Issue found' : pr.status === 'queued' ? 'Not run yet' : 'Passed'}
                </option>
              ))}
            </select>
          )}

          {isFailed ? (
            <div className="px-3 py-1.5 bg-rose-500/10 border border-rose-500/30 rounded-lg inline-flex items-center space-x-1.5 text-xs font-medium text-rose-300">
              <AlertCircle size={14} className="text-rose-400" />
              <span>1 issue found</span>
            </div>
          ) : isPending ? (
            <div className="px-3 py-1.5 bg-zinc-800/80 border border-zinc-700 rounded-lg inline-flex items-center space-x-1.5 text-xs font-medium text-zinc-300">
              <span>Analyzed · Not run yet</span>
            </div>
          ) : (
            <div className="px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg inline-flex items-center space-x-1.5 text-xs font-medium text-emerald-300">
              <CheckCircle2 size={14} className="text-emerald-400" />
              <span>Ready to merge</span>
            </div>
          )}
        </div>
      </div>

      {/* 4 Interactive Summary Cards */}
      <KpiCards
        scorecard={scorecard}
        onNavigateToStage={onNavigateToStage}
        onCardAction={handleCardAction}
      />

      {/* Focused Sub-Navigation Tabs */}
      <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
        <div className="flex items-center space-x-1 bg-zinc-900/80 border border-zinc-800 rounded-lg p-1">
          {[
            { id: 'checks', label: 'Checks' },
            { id: 'logs', label: `Execution Logs (${executionLogs.length})` },
            { id: 'history', label: `History (${sortedPrOptions.length})` },
            { id: 'summary', label: 'PR Comment' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeSubTab === tab.id
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onNavigateToStage?.('test-spec')}
          className="text-xs text-zinc-400 hover:text-zinc-100 inline-flex items-center space-x-1 transition-colors"
        >
          <span>All test cases</span>
          <ArrowRight size={13} />
        </button>
      </div>

      {/* Active Sub-View (1 focused view at a time) */}
      {activeSubTab === 'checks' && (
        <ExecutionTable
          scorecard={scorecard}
          selectedTier={selectedTier}
          onSelectTier={setSelectedTier}
          onNavigateToStage={onNavigateToStage}
          onRerunPipeline={onRerunPipeline}
          isRerunning={isRerunning}
        />
      )}

      {activeSubTab === 'logs' && (
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-200">
              Live Runner Output (Unit · Supertest · Autocannon)
            </span>
            <span className="text-[11px] font-mono text-zinc-500">
              {executionLogs.length} lines captured
            </span>
          </div>
          <div className="p-4 max-h-[420px] overflow-y-auto font-mono text-xs space-y-1">
            {executionLogs.length === 0 ? (
              <div className="text-zinc-500 py-8 text-center">
                No execution logs yet. Click Run Checks to execute tests and capture live output.
              </div>
            ) : (
              executionLogs.map((entry, idx) => (
                <div key={entry.id || idx} className="flex items-start space-x-2.5 leading-relaxed">
                  <span className="text-zinc-600 shrink-0">{entry.timestamp}</span>
                  <span
                    className={`shrink-0 uppercase text-[10px] px-1.5 py-0.5 rounded ${
                      entry.stream === 'STDERR'
                        ? 'bg-rose-500/15 text-rose-300'
                        : entry.stream === 'SYSTEM'
                        ? 'bg-indigo-500/15 text-indigo-300'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {entry.stream}
                  </span>
                  <span
                    className={
                      entry.stream === 'STDERR'
                        ? 'text-rose-200 break-all'
                        : 'text-zinc-300 break-all'
                    }
                  >
                    {entry.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'history' && (
        <HistoricalRegressionChart
          historicalRuns={historicalRuns}
          activePrNumber={scorecard.prNumber}
          onSelectPr={handleSelectHistoricalPr}
        />
      )}

      {activeSubTab === 'summary' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Comment Controls */}
          <div className="lg:col-span-5 bg-zinc-900/50 border border-zinc-800 rounded-xl p-5 space-y-5 self-start">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">Customize PR Comment</h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Choose what details to include before copying to GitHub.
              </p>
            </div>

            <div className="space-y-2 text-xs">
              <span className="text-zinc-300 font-medium block">Comment Status</span>
              <div className="grid grid-cols-3 gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg p-1">
                {[
                  { id: 'auto', label: 'Auto' },
                  { id: 'approve', label: 'Approve' },
                  { id: 'changes', label: 'Needs Fix' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCommentVerdict(opt.id)}
                    className={`py-1.5 rounded-md font-medium transition-colors ${
                      commentVerdict === opt.id
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <span className="text-zinc-300 font-medium block">Included Sections</span>
              {[
                {
                  label: 'Test suite breakdown (Unit, API, Browser)',
                  checked: includeSuites,
                  onChange: setIncludeSuites,
                },
                {
                  label: 'API speed & test quality metrics',
                  checked: includeMetrics,
                  onChange: setIncludeMetrics,
                },
                ...(isFailed
                  ? [
                      {
                        label: 'Issue summary & failing file',
                        checked: includeIssueDetails,
                        onChange: setIncludeIssueDetails,
                      },
                    ]
                  : []),
              ].map((item) => (
                <label
                  key={item.label}
                  className="flex items-center space-x-2.5 p-2.5 rounded-lg bg-zinc-950/70 border border-zinc-800 cursor-pointer hover:border-zinc-700 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-0"
                  />
                  <span className="text-zinc-300">{item.label}</span>
                </label>
              ))}
            </div>

            <div className="space-y-1.5 text-xs">
              <label htmlFor="reviewer-note" className="text-zinc-300 font-medium block">
                Reviewer Note (optional)
              </label>
              <textarea
                id="reviewer-note"
                rows={3}
                placeholder="Add a note for the PR author..."
                value={reviewerNote}
                onChange={(e) => setReviewerNote(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
              />
            </div>
          </div>

          {/* Right: Live GitHub Comment Preview / Raw Markdown */}
          <div className="lg:col-span-7 bg-zinc-900/50 border border-zinc-800 rounded-xl overflow-hidden self-start">
            <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2 text-xs font-medium text-zinc-200">
                <GitPullRequest size={14} className="text-indigo-400" />
                <span>GitHub PR Comment</span>
              </div>

              <div className="flex items-center space-x-2">
                <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setCommentViewMode('preview')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      commentViewMode === 'preview'
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommentViewMode('markdown')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      commentViewMode === 'markdown'
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Markdown
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center space-x-1.5 transition-colors"
                >
                  {copiedSummary ? (
                    <>
                      <Check size={12} />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} />
                      <span>Copy Markdown</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {commentViewMode === 'markdown' ? (
              <div className="p-5 bg-zinc-950 font-mono text-xs text-zinc-300 overflow-x-auto">
                <pre className="whitespace-pre-wrap leading-relaxed">{markdownSummary}</pre>
              </div>
            ) : (
              <div className="p-5 space-y-4 text-xs">
                <div className="flex items-center justify-between text-zinc-400 pb-3 border-b border-zinc-800/80">
                  <div>
                    <span className="font-semibold text-zinc-200">test360-bot</span>
                    <span className="ml-1.5">posted on PR #{scorecard.prNumber}</span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                      commentVerdict === 'changes' || (commentVerdict === 'auto' && isFailed)
                        ? 'bg-rose-500/15 text-rose-300'
                        : 'bg-emerald-500/10 text-emerald-300'
                    }`}
                  >
                    {resolvedVerdictLabel}
                  </span>
                </div>

                {(includeSuites || includeMetrics) && (
                  <div className="space-y-2 bg-zinc-950 border border-zinc-800 rounded-lg p-4">
                    {includeSuites && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-zinc-400">Unit Tests</span>
                          <span className="text-emerald-400 font-medium">
                            {unit?.passed ?? 0} / {unit?.total ?? 0} passed
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-zinc-400">API Tests (Supertest)</span>
                          <span
                            className={
                              api?.status === 'failed'
                                ? 'text-rose-400 font-medium'
                                : 'text-emerald-400 font-medium'
                            }
                          >
                            {api?.passed ?? 0} / {api?.total ?? 0} passed
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-zinc-400">Load Tests (Autocannon)</span>
                          <span
                            className={
                              load?.status === 'failed'
                                ? 'text-rose-400 font-medium'
                                : 'text-emerald-400 font-medium'
                            }
                          >
                            {load?.passed ?? 0} / {load?.total ?? 0} passed
                          </span>
                        </div>
                      </>
                    )}
                    {includeMetrics && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-zinc-400">API Speed</span>
                          <span className="text-zinc-200 font-medium">{speedMs} ms</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-zinc-400">Test Quality</span>
                          <span className="text-zinc-200 font-medium">
                            {Number(qualityScore).toFixed(0)}%
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {includeIssueDetails && isFailed && (
                  <div className="p-3.5 bg-rose-950/20 border border-rose-900/40 rounded-lg space-y-1">
                    <div className="font-semibold text-rose-300">Issue found</div>
                    <p className="text-zinc-300 leading-relaxed">
                      {api?.failureMessage ||
                        scorecard.isolatedDefect?.description ||
                        'An input validation issue was caught during API testing.'}
                    </p>
                  </div>
                )}

                {reviewerNote.trim() && (
                  <div className="p-3.5 bg-zinc-950 border border-zinc-800 rounded-lg space-y-1">
                    <div className="font-semibold text-zinc-200">Reviewer note</div>
                    <p className="text-zinc-300 leading-relaxed whitespace-pre-wrap">
                      {reviewerNote.trim()}
                    </p>
                  </div>
                )}

                {!includeSuites && !includeMetrics && !(includeIssueDetails && isFailed) && !reviewerNote.trim() && (
                  <div className="p-6 text-center text-zinc-500 border border-dashed border-zinc-800 rounded-lg">
                    Select at least one section or add a note on the left.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  Copy,
  Check,
  RotateCw,
  FileCode2,
  Play,
} from 'lucide-react';

const PAGE_SIZE = 5;

export const ExecutionTable = ({
  scorecard,
  selectedTier,
  onSelectTier,
  onNavigateToStage,
  onRerunPipeline,
  isRerunning,
}) => {
  const [filter, setFilter] = useState('all');
  const [copiedError, setCopiedError] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const tiers = scorecard?.tiers || {};
  const { unit, api, uiSmoke, load } = tiers;
  const tiersList = Object.values(tiers);
  const isPendingRun =
    scorecard?.status === 'queued' ||
    (tiersList.length > 0 && tiersList.every((t) => !t || t.status === 'pending'));

  const checkItems = [
    {
      id: 'unit',
      title: 'Unit Tests',
      status: unit?.status || 'pending',
      summary:
        unit?.status === 'pending'
          ? 'Not run yet'
          : `${unit?.passed ?? 0}/${unit?.total ?? 0} passed`,
      duration: unit?.duration || '—',
      details: unit?.details || 'Real Node.js module and handler unit verification.',
      cases: Array.isArray(unit?.cases) ? unit.cases : [],
    },
    {
      id: 'api',
      title: 'API Tests (Supertest)',
      status: api?.status || 'pending',
      summary:
        api?.status === 'pending'
          ? 'Not run yet'
          : api?.status === 'failed'
          ? `${api?.passed ?? 0}/${api?.total ?? 0} passed · ${(api?.total ?? 0) - (api?.passed ?? 0)} failed`
          : `${api?.passed ?? 0}/${api?.total ?? 0} passed`,
      duration: api?.duration || '—',
      details: api?.details || 'Real HTTP requests executed via Supertest against the live Express server.',
      failureMessage: api?.failureMessage || scorecard?.isolatedDefect?.description || '',
      defectFile: scorecard?.isolatedDefect?.file || '',
      defectLine: scorecard?.isolatedDefect?.line || 1,
      cases: Array.isArray(api?.cases) ? api.cases : [],
    },
    {
      id: 'load',
      title: 'Speed / Load Tests (Autocannon)',
      status: load?.status || 'pending',
      summary:
        load?.status === 'pending'
          ? 'Not run yet'
          : `${scorecard?.latency?.p90 ?? load?.p90 ?? 0} ms p90 · ${(load?.rps ?? 0).toLocaleString()} req/s`,
      duration: load?.duration || '—',
      details: load?.details || 'Real concurrent HTTP load benchmark via Autocannon.',
      latency:
        load?.status !== 'pending'
          ? {
              p90: scorecard?.latency?.p90 ?? load?.p90 ?? 0,
              p95: scorecard?.latency?.p95 ?? load?.p95 ?? 0,
              p99: scorecard?.latency?.p99 ?? load?.p99 ?? 0,
              rps: load?.rps ?? 0,
              requestsTotal: load?.requestsTotal ?? 0,
              connections: load?.connections ?? 25,
            }
          : null,
      cases: Array.isArray(load?.cases) ? load.cases : [],
    },
    {
      id: 'smoke',
      title: 'Browser UI Smoke (Headless Chrome)',
      status: uiSmoke?.status || 'pending',
      summary:
        uiSmoke?.status === 'pending'
          ? 'Not run yet'
          : `${uiSmoke?.passed ?? 0}/${uiSmoke?.total ?? 0} passed`,
      duration: uiSmoke?.duration || '—',
      details: uiSmoke?.details || 'Headless Chromium (--disable-dev-shm-usage) browser smoke checks.',
      cases: Array.isArray(uiSmoke?.cases) ? uiSmoke.cases : [],
    },
  ];

  useEffect(() => {
    if (!selectedTier) {
      const firstFailed = checkItems.find((c) => c.status === 'failed');
      const firstRan = checkItems.find((c) => c.status === 'passed');
      onSelectTier?.(firstFailed ? firstFailed.id : firstRan ? firstRan.id : 'api');
    }
  }, [scorecard?.prNumber, scorecard?.status]);

  const filteredItems = checkItems.filter((item) => {
    if (filter === 'passed') return item.status === 'passed';
    if (filter === 'failed') return item.status === 'failed';
    return true;
  });

  const activeCheck =
    checkItems.find((item) => item.id === selectedTier) ||
    filteredItems[0] ||
    checkItems[0];

  useEffect(() => {
    setCurrentPage(1);
  }, [activeCheck?.id, scorecard?.prNumber]);

  const totalCases = activeCheck?.cases?.length || 0;
  const totalPages = Math.max(1, Math.ceil(totalCases / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const paginatedCases = (activeCheck?.cases || []).slice(
    startIndex,
    startIndex + PAGE_SIZE
  );

  const handleCopyError = () => {
    if (!activeCheck?.failureMessage) return;
    navigator.clipboard.writeText(
      `${activeCheck.defectFile}:${activeCheck.defectLine} - ${activeCheck.failureMessage}`
    );
    setCopiedError(true);
    setTimeout(() => setCopiedError(false), 2000);
  };

  if (!scorecard || !scorecard.tiers) return null;

  if (isPendingRun) {
    return (
      <div className="bg-zinc-900/40 border border-zinc-800 rounded-xl p-8 text-center space-y-4">
        <div className="mx-auto w-11 h-11 rounded-xl bg-zinc-800/80 border border-zinc-700 flex items-center justify-center text-indigo-400">
          <Play size={18} />
        </div>
        <div className="max-w-md mx-auto space-y-1.5">
          <h3 className="text-sm font-semibold text-zinc-100">
            No live test run executed yet
          </h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Click <span className="text-zinc-200 font-medium">Run Checks Now</span> to boot this
            repository and execute real Unit tests, Supertest API checks, and an Autocannon load benchmark.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onRerunPipeline}
            disabled={isRerunning}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center space-x-1.5 transition-colors"
          >
            <RotateCw size={13} className={isRerunning ? 'animate-spin' : ''} />
            <span>{isRerunning ? 'Executing real tests...' : 'Run Checks Now'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateToStage?.('test-spec')}
            className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium rounded-lg transition-colors"
          >
            View Generated Tests
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Real Check Tier List */}
      <div className="lg:col-span-5 bg-zinc-900/50 border border-zinc-800 rounded-xl overflow-hidden flex flex-col self-start">
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">Live Test Results</h2>
          <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
            {[
              { id: 'all', label: 'All' },
              { id: 'failed', label: 'Issues' },
              { id: 'passed', label: 'Passed' },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  filter === pill.id
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-zinc-800/70">
          {filteredItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No checks match this filter.
            </div>
          ) : (
            filteredItems.map((item) => {
              const isSelected = activeCheck?.id === item.id;
              const isFailed = item.status === 'failed';
              const isPending = item.status === 'pending';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTier?.(item.id)}
                  className={`w-full text-left px-4 py-3.5 flex items-center justify-between transition-colors ${
                    isSelected ? 'bg-zinc-800/60' : 'hover:bg-zinc-900/80'
                  }`}
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    {isFailed ? (
                      <AlertCircle size={17} className="text-rose-400 shrink-0" />
                    ) : isPending ? (
                      <Clock size={17} className="text-zinc-500 shrink-0" />
                    ) : (
                      <CheckCircle2 size={17} className="text-emerald-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-zinc-100 truncate">
                        {item.title}
                      </div>
                      <div
                        className={`text-xs mt-0.5 ${
                          isFailed ? 'text-rose-400' : 'text-zinc-400'
                        }`}
                      >
                        {item.summary}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 text-zinc-500 shrink-0 ml-2">
                    <span className="text-xs font-mono">{item.duration}</span>
                    <ChevronRight
                      size={15}
                      className={isSelected ? 'text-zinc-200' : 'text-zinc-600'}
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Real Check Detail Inspector */}
      <div className="lg:col-span-7 bg-zinc-900/50 border border-zinc-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
        {activeCheck && (
          <>
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-zinc-800">
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-base font-semibold text-zinc-100">
                      {activeCheck.title}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        activeCheck.status === 'failed'
                          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                          : activeCheck.status === 'pending'
                          ? 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                          : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                      }`}
                    >
                      {activeCheck.status === 'failed'
                        ? 'Failed'
                        : activeCheck.status === 'pending'
                        ? 'Not Run'
                        : 'Passed'}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1">{activeCheck.details}</p>
                </div>

                <span className="text-xs font-mono text-zinc-400 bg-zinc-950 border border-zinc-800 px-2.5 py-1 rounded-md">
                  {activeCheck.duration === '—' ? 'Not run' : `Ran in ${activeCheck.duration}`}
                </span>
              </div>

              {/* Real Failure Details */}
              {activeCheck.status === 'failed' && activeCheck.failureMessage && (
                <div className="space-y-2.5">
                  <div className="p-3.5 rounded-xl bg-rose-950/20 border border-rose-900/50 space-y-1.5">
                    <div className="text-xs font-semibold text-rose-300">
                      Real failure captured
                    </div>
                    <p className="text-xs text-zinc-200 leading-relaxed font-mono">
                      {activeCheck.failureMessage}
                    </p>
                  </div>

                  {activeCheck.defectFile && (
                    <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center space-x-2 font-mono text-zinc-300">
                        <FileCode2 size={14} className="text-zinc-500" />
                        <span>
                          {activeCheck.defectFile} · Line {activeCheck.defectLine}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyError}
                        className="inline-flex items-center space-x-1.5 text-zinc-400 hover:text-zinc-100 transition-colors"
                      >
                        {copiedError ? (
                          <>
                            <Check size={13} className="text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={13} />
                            <span>Copy error</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Real Autocannon Metrics */}
              {activeCheck.latency && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[11px] text-zinc-500">p90 Latency</div>
                    <div className="text-sm font-semibold text-zinc-100 mt-0.5 font-mono">
                      {activeCheck.latency.p90} ms
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[11px] text-zinc-500">p95/97.5</div>
                    <div className="text-sm font-semibold text-zinc-100 mt-0.5 font-mono">
                      {activeCheck.latency.p95} ms
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[11px] text-zinc-500">p99 Latency</div>
                    <div className="text-sm font-semibold text-zinc-100 mt-0.5 font-mono">
                      {activeCheck.latency.p99} ms
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[11px] text-zinc-500">Throughput</div>
                    <div className="text-sm font-semibold text-indigo-300 mt-0.5 font-mono">
                      {activeCheck.latency.rps.toLocaleString()} req/s
                    </div>
                  </div>
                </div>
              )}

              {/* Individual Real Test Cases List */}
              {totalCases === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-lg">
                  No test cases executed in this tier.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>
                      Showing {startIndex + 1}–{Math.min(startIndex + PAGE_SIZE, totalCases)} of {totalCases} executed checks
                    </span>
                    {totalPages > 1 && (
                      <span className="font-mono">
                        Page {safePage} of {totalPages}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    {paginatedCases.map((testCase) => {
                      const caseFailed = testCase.status === 'failed';
                      return (
                        <div
                          key={testCase.id}
                          className={`flex flex-col gap-1 text-xs px-3.5 py-2.5 rounded-lg border ${
                            caseFailed
                              ? 'bg-rose-950/15 border-rose-900/40 text-rose-200'
                              : 'bg-zinc-950/60 border-zinc-800/80 text-zinc-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center space-x-2.5 min-w-0">
                              {caseFailed ? (
                                <AlertCircle size={14} className="text-rose-400 shrink-0" />
                              ) : (
                                <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                              )}
                              <span className="font-mono text-[11px] text-zinc-500 shrink-0">
                                {testCase.id}
                              </span>
                              <span className="truncate">{testCase.name}</span>
                            </div>
                            <span className="font-mono text-[11px] text-zinc-500 shrink-0">
                              {testCase.duration}
                            </span>
                          </div>
                          {caseFailed && testCase.error && (
                            <div className="pl-6 text-[11px] font-mono text-rose-300/90 break-words">
                              {testCase.error}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {totalPages > 1 && (
                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={safePage === 1}
                        className="px-2.5 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center space-x-1 transition-colors"
                      >
                        <ChevronLeft size={13} />
                        <span>Prev</span>
                      </button>

                      <div className="flex items-center space-x-1">
                        {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                          <button
                            key={pageNum}
                            type="button"
                            onClick={() => setCurrentPage(pageNum)}
                            className={`w-7 h-7 rounded-md text-xs font-mono transition-colors ${
                              pageNum === safePage
                                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                                : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
                            }`}
                          >
                            {pageNum}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={safePage === totalPages}
                        className="px-2.5 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center space-x-1 transition-colors"
                      >
                        <span>Next</span>
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer Controls */}
            <div className="pt-4 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onRerunPipeline}
                disabled={isRerunning}
                className="px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-medium inline-flex items-center space-x-1.5 transition-colors"
              >
                <RotateCw size={13} className={isRerunning ? 'animate-spin' : ''} />
                <span>{isRerunning ? 'Running real tests...' : 'Re-run checks'}</span>
              </button>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => onNavigateToStage?.('ast-graph')}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors"
                >
                  Open Code Map
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateToStage?.('test-spec')}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-950 text-xs font-semibold inline-flex items-center space-x-1.5 transition-colors"
                >
                  <span>View Generated Tests</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

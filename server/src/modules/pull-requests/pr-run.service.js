import { PullRequestRun } from './pr-run.model.js';
import { Repository } from '../repositories/repository.model.js';
import { AstCallGraph } from '../ast-analysis/ast.model.js';
import { TestRunnerService } from '../docker-sandbox/test-runner.service.js';

export class PullRequestService {
  static async getLatestRun(repository, prNumber) {
    const query = repository ? { repository } : {};
    if (prNumber) query.prNumber = Number(prNumber);

    const run = await PullRequestRun.findOne(query).sort({ prNumber: -1, updatedAt: -1 });
    if (run) return run;

    // Zero fake data: return honest pending state based on real scanned AST metadata
    const [repoDoc, astGraph] = await Promise.all([
      repository ? Repository.findOne({ fullName: repository }) : null,
      repository ? AstCallGraph.findOne({ repository }).sort({ updatedAt: -1 }) : null,
    ]);

    return {
      repository: repository || repoDoc?.fullName || '',
      prNumber: Number(prNumber) || 1,
      prTitle: repoDoc
        ? `Ready to verify ${repoDoc.fullName}`
        : 'No pull request run executed yet',
      branch: repoDoc?.defaultBranch || 'main',
      baseBranch: repoDoc?.defaultBranch || 'main',
      commitSha: astGraph?.commitSha || 'HEAD',
      author: repoDoc?.owner || 'developer',
      status: 'queued',
      totalDurationMs: 0,
      webhookLatencyMs: 0,
      tiers: {
        unit: { passed: 0, total: 0, status: 'pending', duration: '—', details: 'Not executed yet.', cases: [] },
        api: { passed: 0, total: 0, status: 'pending', duration: '—', details: 'Not executed yet.', cases: [] },
        uiSmoke: { passed: 0, total: 0, status: 'pending', duration: '—', details: 'Not executed yet.', cases: [] },
        load: { passed: 0, total: 0, status: 'pending', duration: '—', p90: 0, p95: 0, p99: 0, connections: 0, details: 'Not executed yet.', cases: [] },
      },
      blastRadius: {
        routesImpacted: astGraph?.summary?.totalRoutes ?? repoDoc?.summary?.routesCount ?? 0,
        filesTraversed: astGraph?.nodes?.length ?? 0,
        modifiedFiles: [],
        affectedFiles: [],
        skippedFiles: [],
      },
      mutationScore: { score: 0, killed: 0, survived: 0, sampled: 0 },
      latency: { p90: 0, p95: 0, p99: 0 },
      isolatedDefect: null,
    };
  }

  static async listHistoricalRuns(repository) {
    const query = repository ? { repository } : {};
    const runs = await PullRequestRun.find(query).sort({ prNumber: 1 }).limit(20);
    return runs.map((r) => ({
      prNumber: r.prNumber,
      title: r.prTitle,
      commitSha: r.commitSha,
      mutationKillScore: r.mutationScore?.score ?? 0,
      latencyP90: r.latency?.p90 ?? 0,
      latencyP95: r.latency?.p95 ?? 0,
      latencyP99: r.latency?.p99 ?? 0,
      status: r.status,
      totalDurationMs: r.totalDurationMs,
      createdAt: r.createdAt,
    }));
  }

  static async executeLiveRun(data) {
    return await TestRunnerService.executeRealTests(data);
  }

  static async triggerRerun(data) {
    return await TestRunnerService.executeRealTests(data);
  }
}

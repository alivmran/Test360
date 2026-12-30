import mongoose from 'mongoose';

const { Schema } = mongoose;

const PullRequestRunSchema = new Schema(
  {
    repository: { type: String, required: true, index: true },
    prNumber: { type: Number, required: true, index: true },
    prTitle: { type: String, required: true },
    branch: { type: String, required: true },
    baseBranch: { type: String, default: 'main' },
    commitSha: { type: String, required: true, index: true },
    author: { type: String, required: true },
    status: {
      type: String,
      enum: ['queued', 'running', 'passed', 'failed'],
      default: 'queued',
    },
    totalDurationMs: { type: Number, default: 0 },
    webhookLatencyMs: { type: Number, default: 0 },
    tiers: {
      unit: {
        passed: Number,
        total: Number,
        status: String,
        duration: String,
        details: String,
        cases: [Schema.Types.Mixed],
      },
      api: {
        passed: Number,
        total: Number,
        status: String,
        duration: String,
        failureMessage: String,
        details: String,
        cases: [Schema.Types.Mixed],
      },
      uiSmoke: {
        passed: Number,
        total: Number,
        status: String,
        duration: String,
        details: String,
        cases: [Schema.Types.Mixed],
      },
      load: {
        passed: Number,
        total: Number,
        status: String,
        duration: String,
        p90: Number,
        p95: Number,
        p99: Number,
        rps: Number,
        requestsTotal: Number,
        errors: Number,
        timeouts: Number,
        non2xx: Number,
        connections: Number,
        details: String,
        cases: [Schema.Types.Mixed],
      },
    },
    blastRadius: {
      routesImpacted: { type: Number, default: 0 },
      filesTraversed: { type: Number, default: 0 },
      modifiedFiles: [String],
      affectedFiles: [String],
      skippedFiles: [String],
    },
    mutationScore: {
      score: { type: Number, default: 0 },
      killed: { type: Number, default: 0 },
      survived: { type: Number, default: 0 },
      sampled: { type: Number, default: 0 },
    },
    latency: {
      p90: { type: Number, default: 0 },
      p95: { type: Number, default: 0 },
      p99: { type: Number, default: 0 },
    },
    isolatedDefect: {
      file: String,
      line: Number,
      errorType: String,
      description: String,
      stderrSnippet: String,
      originalCode: String,
      repairedCode: String,
      changeSummary: String,
      repairPatch: String,
    },
    isolatedDefects: [Schema.Types.Mixed],
  },
  { timestamps: true }
);

export const PullRequestRun = mongoose.model('PullRequestRun', PullRequestRunSchema);

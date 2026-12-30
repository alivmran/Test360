import { MutationReport } from './mutation.model.js';

export class MutationService {
  static async getReport(repository = '', prNumber = null) {
    const query = repository ? { repository } : {};
    if (prNumber) query.prNumber = Number(prNumber);

    const existing = await MutationReport.findOne(query).sort({ updatedAt: -1 });
    if (existing) {
      return {
        summary: {
          sampled: existing.mutantsSampled ?? 0,
          killed: existing.mutantsKilled ?? 0,
          survived: existing.mutantsSurvived ?? 0,
          killScorePercentage: existing.killScorePercentage ?? 0,
          enforceCap: 20,
        },
        mutants: existing.mutants || [],
        autocannonMetrics: existing.autocannonMetrics || [],
      };
    }

    // Zero fake data: return honest empty state until checks are executed
    return {
      summary: {
        sampled: 0,
        killed: 0,
        survived: 0,
        killScorePercentage: 0,
        enforceCap: 20,
      },
      mutants: [],
      autocannonMetrics: [],
    };
  }
}

import { PullRequestService } from './pr-run.service.js';

export class PullRequestController {
  static async getLatestRun(req, res) {
    let repository = req.query.repository;
    if (!repository && req.params.owner && req.params.repo) {
      repository = `${req.params.owner}/${req.params.repo}`;
    } else if (!repository && req.params.repository) {
      repository = decodeURIComponent(req.params.repository);
    }
    const prNumber = req.params.prNumber
      ? Number(req.params.prNumber)
      : req.query.prNumber
      ? Number(req.query.prNumber)
      : null;

    const run = await PullRequestService.getLatestRun(repository, prNumber);
    res.json({ run });
  }

  static async getHistoricalRuns(req, res) {
    const repository = String(req.query.repository || '');
    const runs = await PullRequestService.listHistoricalRuns(repository);
    res.json({ historicalRuns: runs });
  }

  static async execute(req, res) {
    const { repository, prNumber, commitSha, branch, author } = req.body || {};
    if (!repository) {
      return res.status(400).json({ error: 'repository is required to execute checks.' });
    }

    const result = await PullRequestService.executeLiveRun({
      repository,
      prNumber: Number(prNumber) || 1,
      commitSha: commitSha || 'HEAD',
      branch: branch || 'main',
      author: author || 'developer',
    });

    return res.status(200).json({
      message: 'Real test execution completed.',
      status: result.run.status,
      run: result.run,
      logs: result.logs,
    });
  }

  static async rerun(req, res) {
    const { repository, prNumber, commitSha, branch, author } = req.body || {};
    if (!repository) {
      return res.status(400).json({ error: 'repository is required.' });
    }

    const result = await PullRequestService.triggerRerun({
      repository,
      prNumber: Number(prNumber) || 1,
      commitSha: commitSha || 'HEAD',
      branch: branch || 'main',
      author: author || 'developer',
    });

    return res.status(200).json({
      message: 'Real test execution completed.',
      status: result.run.status,
      run: result.run,
      logs: result.logs,
    });
  }
}

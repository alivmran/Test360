import { DiagnosticsService } from './diagnostics.service.js';

export class DiagnosticsController {
  static async getTriage(req, res) {
    const repository = req.query.repository || '';
    const prNumber = req.query.prNumber ? Number(req.query.prNumber) : null;
    const defect = await DiagnosticsService.getDefectDetails(repository, prNumber);
    res.json({ defect });
  }

  static async approveRepair(req, res) {
    const { repository, prNumber, commitSha, commitMessage, repairedCodePatch } = req.body || {};

    if (!commitMessage) {
      return res.status(400).json({ error: 'Commit message is required for developer governance.' });
    }
    if (!repository) {
      return res.status(400).json({ error: 'repository is required.' });
    }

    const result = await DiagnosticsService.applyOneClickRepair({
      repository,
      prNumber: Number(prNumber) || 1,
      commitSha: commitSha || 'HEAD',
      commitMessage,
      repairedCodePatch,
    });

    res.json({
      message: result.appliedToDisk
        ? `Repair patch written to ${result.patchedFilePath}. Re-run checks to verify the fix.`
        : 'Repair patch recorded for PR branch.',
      newCommitSha: result.commitSha,
      appliedToDisk: result.appliedToDisk,
      patchedFilePath: result.patchedFilePath,
      status: result.status,
    });
  }
}

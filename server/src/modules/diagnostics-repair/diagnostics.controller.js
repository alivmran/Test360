import { DiagnosticsService } from './diagnostics.service.js';

export class DiagnosticsController {
  static async getTriage(req, res) {
    const repository = req.query.repository || '';
    const prNumber = req.query.prNumber ? Number(req.query.prNumber) : null;
    const defects = await DiagnosticsService.getDefectsList(repository, prNumber);
    res.json({ defect: defects[0] || null, defects });
  }

  static async approveRepair(req, res) {
    const { repository, prNumber, filePath, commitSha, commitMessage, repairedCodePatch } = req.body || {};

    if (!commitMessage) {
      return res.status(400).json({ error: 'Commit message is required.' });
    }
    if (!repository) {
      return res.status(400).json({ error: 'repository is required.' });
    }

    const result = await DiagnosticsService.applyOneClickRepair({
      repository,
      prNumber: Number(prNumber) || 1,
      filePath,
      commitSha: commitSha || 'HEAD',
      commitMessage,
      repairedCodePatch,
    });

    res.json({
      message: result.appliedToDisk
        ? `Saved to your local test copy (${result.patchedFilePath}). Re-run checks to verify the fix.`
        : 'Repair patch recorded.',
      newCommitSha: result.commitSha,
      appliedToDisk: result.appliedToDisk,
      patchedFilePath: result.patchedFilePath,
      status: result.status,
    });
  }
}

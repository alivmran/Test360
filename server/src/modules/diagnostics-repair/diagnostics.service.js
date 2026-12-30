import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PullRequestRun } from '../pull-requests/pr-run.model.js';
import { Repository } from '../repositories/repository.model.js';
import { synthesizeDeterministicPatch } from '../docker-sandbox/test-runner.service.js';
import { logger } from '../../shared/utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '../../..');
const WORKSPACES_ROOT = path.join(SERVER_ROOT, '.test360-workspaces');

export class DiagnosticsService {
  static async getDefectDetails(repository = '', prNumber = null) {
    const query = repository ? { repository } : {};
    if (prNumber) query.prNumber = Number(prNumber);

    const run = await PullRequestRun.findOne(query).sort({ prNumber: -1, updatedAt: -1 });
    if (!run || !run.isolatedDefect || !run.isolatedDefect.file) {
      return null;
    }

    const d = run.isolatedDefect;
    let originalCode = d.originalCode || '';
    let repairedCode = d.repairedCode || '';
    let changeSummary = '';

    // Upgrade legacy comment-only or identical patches automatically on read
    const needsFreshPatch =
      originalCode &&
      (!repairedCode ||
        repairedCode === originalCode ||
        repairedCode.startsWith('// Test360 AI Suggested Repair Patch'));

    if (needsFreshPatch) {
      const synth = synthesizeDeterministicPatch(originalCode, d);
      repairedCode = synth.code;
      changeSummary = synth.changeSummary;
    } else if (originalCode) {
      const synth = synthesizeDeterministicPatch(originalCode, d);
      changeSummary = synth.changeSummary;
    }

    return {
      repository: run.repository,
      prNumber: run.prNumber,
      filePath: d.file,
      file: d.file,
      lineNumber: d.line || 1,
      line: d.line || 1,
      errorType: d.errorType || 'Application Runtime Defect',
      plainEnglishExplanation: d.description || '',
      description: d.description || '',
      stderrSnippet: d.stderrSnippet || d.description || '',
      originalCode,
      repairedCode,
      changeSummary,
      status: run.status,
    };
  }

  static async applyOneClickRepair({ repository, prNumber, commitSha, commitMessage, repairedCodePatch }) {
    logger.info(`[Diagnostics] Applying developer-approved repair patch for ${repository} PR #${prNumber}`);

    const run = await PullRequestRun.findOne({ repository, prNumber: Number(prNumber) }).sort({ updatedAt: -1 });
    const repoDoc = await Repository.findOne({ fullName: repository });
    let appliedToDisk = false;
    let patchedFilePath = '';

    // Apply patch to the real workspace file if available (safe path containment check)
    if (run?.isolatedDefect?.file && repairedCodePatch) {
      let workspaceRoot = '';
      if (repoDoc?.localPath && fs.existsSync(repoDoc.localPath)) {
        workspaceRoot = repoDoc.localPath;
      } else if (repository === 'szabist-se/ecommerce-express-api') {
        workspaceRoot = path.join(SERVER_ROOT, 'test-fixtures', 'sample-express-api');
      } else {
        const safeSlug = String(repository).replace(/[^a-zA-Z0-9._-]/g, '__');
        const cloned = path.join(WORKSPACES_ROOT, safeSlug);
        if (fs.existsSync(cloned)) workspaceRoot = cloned;
      }

      if (workspaceRoot) {
        const resolvedRoot = path.resolve(workspaceRoot);
        const targetAbs = path.resolve(workspaceRoot, run.isolatedDefect.file);
        if (targetAbs.startsWith(resolvedRoot) && fs.existsSync(targetAbs)) {
          fs.writeFileSync(targetAbs, repairedCodePatch, 'utf8');
          appliedToDisk = true;
          patchedFilePath = run.isolatedDefect.file;
          logger.info(`[Diagnostics] Wrote approved repair patch to ${targetAbs}`);
        }
      }
    }

    const newCommitSha = `fix_${Date.now().toString(16)}`;
    if (run) {
      await PullRequestRun.findByIdAndUpdate(run._id, {
        $set: {
          'isolatedDefect.repairPatch': repairedCodePatch,
          'isolatedDefect.repairedCode': repairedCodePatch,
          commitSha: newCommitSha,
        },
      });
    }

    return {
      status: appliedToDisk ? 'applied_to_workspace' : 'recorded',
      commitSha: newCommitSha,
      commitMessage,
      appliedToDisk,
      patchedFilePath,
      prNumber: Number(prNumber),
    };
  }
}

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

function resolveWorkspaceRoot(repository, repoDoc) {
  if (repoDoc?.localPath && fs.existsSync(repoDoc.localPath)) return repoDoc.localPath;
  const safeSlug = String(repository || '').replace(/[^a-zA-Z0-9._-]/g, '__');
  const cloned = path.join(WORKSPACES_ROOT, safeSlug);
  return fs.existsSync(cloned) ? cloned : '';
}

function hydrateDefect(d, run) {
  const originalCode = d.originalCode || '';
  const desc = d.description || '';

  // Skip environment/missing-package errors (not a bug inside the file's code)
  if (/Cannot find package|Cannot find module/i.test(desc)) {
    return null;
  }

  const synth = originalCode ? synthesizeDeterministicPatch(originalCode, d) : { code: '', changeSummary: '', problemLines: [], firstProblemLine: 1 };
  let repairedCode = d.repairedCode || '';
  let changeSummary = d.changeSummary || synth.changeSummary || '';
  const problemLines = synth.problemLines || [];

  const needsFreshPatch =
    originalCode &&
    (!repairedCode ||
      repairedCode === originalCode ||
      repairedCode.startsWith('// Test360 AI Suggested Repair Patch'));

  if (needsFreshPatch) {
    repairedCode = synth.code;
  }

  // Only list files that actually have a real concrete code fix (never show identical left/right code!)
  if (!originalCode || !repairedCode || repairedCode === originalCode) {
    return null;
  }

  return {
    repository: run.repository,
    prNumber: run.prNumber,
    filePath: d.file,
    file: d.file,
    lineNumber: synth.firstProblemLine || d.line || 1,
    line: synth.firstProblemLine || d.line || 1,
    problemLines,
    errorType: d.errorType || 'Application Runtime Defect',
    plainEnglishExplanation: desc,
    description: desc,
    stderrSnippet: d.stderrSnippet || desc,
    originalCode,
    repairedCode,
    changeSummary,
    status: run.status,
  };
}

export class DiagnosticsService {
  static async getDefectsList(repository = '', prNumber = null) {
    const query = repository ? { repository } : {};
    if (prNumber) query.prNumber = Number(prNumber);

    const run = await PullRequestRun.findOne(query).sort({ prNumber: -1, updatedAt: -1 });
    if (!run) return [];

    const result = [];
    const seen = new Set();

    // 1. Primary saved isolatedDefects array
    for (const d of run.isolatedDefects || []) {
      if (d?.file && !seen.has(d.file)) {
        const hydrated = hydrateDefect(d, run);
        if (hydrated) {
          seen.add(d.file);
          result.push(hydrated);
        }
      }
    }

    // 2. Fallback to single isolatedDefect
    if (run.isolatedDefect?.file && !seen.has(run.isolatedDefect.file)) {
      const hydrated = hydrateDefect(run.isolatedDefect, run);
      if (hydrated) {
        seen.add(run.isolatedDefect.file);
        result.push(hydrated);
      }
    }

    // 3. Also surface any other failing files from Unit / API test cases on cached workspace
    const repoDoc = await Repository.findOne({ fullName: run.repository });
    const wsRoot = resolveWorkspaceRoot(run.repository, repoDoc);
    if (wsRoot) {
      const extraCandidates = [
        ...(run.tiers?.api?.cases || [])
          .filter((c) => c.status === 'failed' && c.sourceFile)
          .map((c) => ({
            file: c.sourceFile,
            line: 1,
            errorType: c.actualHttp >= 500 || c.actualHttp === 0 ? 'Server Error / Crash' : `HTTP Status Mismatch (${c.actualHttp} vs ${c.expectedHttp})`,
            description: c.error || c.name,
          })),
        ...(run.tiers?.unit?.cases || [])
          .filter((c) => c.status === 'failed' && c.file)
          .map((c) => ({
            file: c.file,
            line: 1,
            errorType: 'Unit Handler Failure',
            description: c.error || c.name,
          })),
      ];

      for (const cand of extraCandidates) {
        if (seen.has(cand.file)) continue;
        const abs = path.resolve(wsRoot, cand.file);
        if (!abs.startsWith(path.resolve(wsRoot)) || !fs.existsSync(abs)) continue;
        const originalCode = fs.readFileSync(abs, 'utf8');
        const hydrated = hydrateDefect({ ...cand, originalCode }, run);
        if (hydrated) {
          seen.add(cand.file);
          result.push(hydrated);
        }
      }
    }

    return result;
  }

  static async getDefectDetails(repository = '', prNumber = null) {
    const list = await this.getDefectsList(repository, prNumber);
    return list[0] || null;
  }

  static async applyOneClickRepair({ repository, prNumber, filePath, commitMessage, repairedCodePatch }) {
    logger.info(`[Diagnostics] Applying developer-approved repair patch for ${repository} PR #${prNumber} (${filePath || 'primary'})`);

    const run = await PullRequestRun.findOne({ repository, prNumber: Number(prNumber) }).sort({ updatedAt: -1 });
    const repoDoc = await Repository.findOne({ fullName: repository });
    const targetRelFile = filePath || run?.isolatedDefect?.file || '';
    let appliedToDisk = false;
    let patchedFilePath = targetRelFile;

    if (targetRelFile && repairedCodePatch) {
      const workspaceRoot = resolveWorkspaceRoot(repository, repoDoc);
      if (workspaceRoot) {
        const resolvedRoot = path.resolve(workspaceRoot);
        const targetAbs = path.resolve(workspaceRoot, targetRelFile);
        if (targetAbs.startsWith(resolvedRoot) && fs.existsSync(targetAbs)) {
          fs.writeFileSync(targetAbs, repairedCodePatch, 'utf8');
          appliedToDisk = true;
          patchedFilePath = targetRelFile;
          logger.info(`[Diagnostics] Wrote approved repair patch to ${targetAbs}`);
        }
      }
    }

    const newCommitSha = `fix_${Date.now().toString(16)}`;
    if (run) {
      const updates = { commitSha: newCommitSha };
      if (!filePath || filePath === run.isolatedDefect?.file) {
        updates['isolatedDefect.repairPatch'] = repairedCodePatch;
        updates['isolatedDefect.repairedCode'] = repairedCodePatch;
      }
      await PullRequestRun.findByIdAndUpdate(run._id, { $set: updates });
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

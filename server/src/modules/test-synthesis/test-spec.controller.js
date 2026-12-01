import { TestSpecService } from './test-spec.service.js';
import { TemplateCompilerService } from './template-compiler.service.js';
import { SlmService } from './slm.service.js';

export class TestSpecController {
  static async getSpecMatrix(req, res) {
    try {
      const prNumber = req.params.prNumber
        ? parseInt(req.params.prNumber, 10)
        : req.query.prNumber
        ? parseInt(req.query.prNumber, 10)
        : null;
      const commitSha = req.params.commitSha || req.query.commitSha || 'a4f91c28f93e921d';
      let repository = req.query.repository;
      if (!repository && req.params.owner && req.params.repo) {
        repository = `${req.params.owner}/${req.params.repo}`;
      }
      const result = await TestSpecService.synthesizeMatrix(prNumber, commitSha, repository);
      const templates = result.templates || TemplateCompilerService.compileTemplates(result.matrix);

      res.json({
        matrix: result.matrix,
        testCases: result.testCases,
        rawJsonMatrix: result.rawJsonMatrix,
        templates,
        slmStatus: result.slmStatus || null,
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }

  static async synthesizeFromAst(req, res) {
    try {
      const { repository, prNumber = 1, useLiveSlm = true } = req.body || {};
      if (!repository) {
        return res.status(400).json({ error: 'repository is required (e.g. owner/repo).' });
      }
      const result = await TestSpecService.synthesizeFromAstGraph(repository, prNumber, {
        skipLiveCall: !useLiveSlm,
      });
      res.status(200).json({
        message: `Synthesized ${result.stats.totalCasesGenerated} test cases across ${result.stats.routesAnalyzed} routes.`,
        ...result,
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }

  static async exportToDisk(req, res) {
    try {
      const { repository, prNumber = null, localPath = null } = req.body || {};
      if (!repository) {
        return res.status(400).json({ error: 'repository is required.' });
      }
      const result = await TestSpecService.exportSuitesToDisk(repository, prNumber, localPath);
      res.status(200).json({
        message: `Exported ${result.files.length} compiled test files to ${result.outputDir}`,
        ...result,
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }

  static async getSlmStatus(_req, res) {
    const status = await SlmService.checkStatus();
    res.status(200).json(status);
  }

  static async validateJson(req, res) {
    const { jsonString } = req.body;
    const result = TestSpecService.validateMatrix(jsonString);

    if (!result.success) {
      return res.status(422).json({
        status: 'invalid',
        error: result.error,
      });
    }

    res.json({
      status: 'valid',
      data: result.data,
    });
  }
}

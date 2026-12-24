import { DockerSandboxService } from './docker-sandbox.service.js';

export class SandboxController {
  static async getTelemetry(req, res) {
    const repository = req.query.repository || '';
    const prNumber = req.query.prNumber ? Number(req.query.prNumber) : null;
    const run = await DockerSandboxService.getSandboxRun(repository, prNumber);

    res.json(run);
  }

  static async streamLogs(req, res) {
    const repository = req.query.repository || '';
    const prNumber = req.query.prNumber ? Number(req.query.prNumber) : null;
    const run = await DockerSandboxService.getSandboxRun(repository, prNumber);
    res.json({ logs: run.logs || [] });
  }
}

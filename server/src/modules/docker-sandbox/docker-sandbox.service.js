import { env } from '../../config/env.js';
import { SandboxRun } from './sandbox.model.js';

export class DockerSandboxService {
  static getHardenedSecurityProfile() {
    return {
      user: `USER ${env.DOCKER_USER} (1000:1000)`,
      capabilities: ['--cap-drop=ALL'],
      memoryLimit: env.DOCKER_MEMORY_LIMIT,
      cpuLimit: env.DOCKER_CPU_LIMIT,
      readOnlyRoot: true,
      networkMode: 'loopback',
    };
  }

  static getDockerLaunchFlags() {
    return [
      `--user=${env.DOCKER_USER}`,
      '--cap-drop=ALL',
      `--memory=${env.DOCKER_MEMORY_LIMIT}`,
      `--cpus=${env.DOCKER_CPU_LIMIT}`,
      '--disable-dev-shm-usage',
      '--read-only',
      '--network=none',
    ];
  }

  static async getSandboxRun(repository, prNumber) {
    const query = repository ? { repository } : {};
    if (prNumber) query.prNumber = Number(prNumber);

    const existing = await SandboxRun.findOne(query).sort({ updatedAt: -1 });
    if (existing) return existing;

    return {
      repository: repository || '',
      prNumber: Number(prNumber) || 1,
      containerId: null,
      exitCode: null,
      securityProfile: this.getHardenedSecurityProfile(),
      dockerLaunchFlags: this.getDockerLaunchFlags(),
      selfHealingSteps: [],
      logs: [],
    };
  }
}

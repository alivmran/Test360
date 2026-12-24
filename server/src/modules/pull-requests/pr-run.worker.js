import { Worker } from 'bullmq';
import { redisConnectionOptions } from '../../config/redis.js';
import { PIPELINE_QUEUE_NAME } from './pr-run.queue.js';
import { TestRunnerService } from '../docker-sandbox/test-runner.service.js';
import { logger } from '../../shared/utils/logger.js';

export const startPipelineWorker = () => {
  try {
    const worker = new Worker(
      PIPELINE_QUEUE_NAME,
      async (job) => {
        const { repository, prNumber, commitSha, branch, author } = job.data;
        logger.info(`Starting real 3-tier execution for ${repository} PR #${prNumber}`);
        await TestRunnerService.executeRealTests({
          repository,
          prNumber: Number(prNumber) || 1,
          commitSha: commitSha || 'HEAD',
          branch: branch || 'main',
          author: author || 'developer',
        });
      },
      {
        connection: redisConnectionOptions,
        concurrency: 1,
      }
    );

    worker.on('error', () => {});
    return worker;
  } catch (err) {
    logger.warn('Redis offline: BullMQ worker deferred to local in-process execution.');
    return null;
  }
};

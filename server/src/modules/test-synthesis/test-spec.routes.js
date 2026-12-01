import { Router } from 'express';
import { TestSpecController } from './test-spec.controller.js';

const router = Router();

router.get('/', TestSpecController.getSpecMatrix);
router.get('/slm-status', TestSpecController.getSlmStatus);
router.post('/synthesize', TestSpecController.synthesizeFromAst);
router.post('/export', TestSpecController.exportToDisk);
router.post('/validate', TestSpecController.validateJson);
router.get('/:owner/:repo/:prNumber', TestSpecController.getSpecMatrix);
router.get('/:owner/:repo', TestSpecController.getSpecMatrix);
router.get('/:prNumber/:commitSha', TestSpecController.getSpecMatrix);

export const testSpecRoutes = router;

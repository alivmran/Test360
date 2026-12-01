import { z } from 'zod';
import { env } from '../../config/env.js';
import { TestMatrix } from './test-spec.model.js';
import { AstCallGraph } from '../ast-analysis/ast.model.js';
import { Repository } from '../repositories/repository.model.js';
import { FuzzerService } from './fuzzer.service.js';
import { SlmService } from './slm.service.js';
import { TemplateCompilerService } from './template-compiler.service.js';

export const TestCaseMatrixSchema = z.object({
  $schema: z.string().optional(),
  metadata: z.object({
    engine: z.string(),
    slmCheckpoint: z.string(),
    validationEngine: z.string(),
    prNumber: z.number(),
    targetCommit: z.string(),
    repository: z.string().optional(),
    slmMode: z.string().optional(),
  }),
  routes: z.array(
    z.object({
      endpoint: z.string(),
      method: z.string(),
      handlerName: z.string().optional(),
      sourceFile: z.string().optional(),
      requiresAuth: z.boolean().optional(),
      testCases: z.array(
        z.object({
          id: z.string(),
          partition: z.string(),
          field: z.string().optional(),
          injectedValue: z.any().optional(),
          payload: z.any().optional(),
          headers: z.record(z.string()).optional(),
          resolvedPath: z.string().optional(),
          expectedHttp: z.number(),
          zodVerified: z.boolean().default(true),
          generator: z.string().optional(),
          rationale: z.string().optional(),
        })
      ),
    })
  ),
});

export class TestSpecService {
  static generateBvaTestCases() {
    return [
      {
        id: 'TC-01',
        generator: 'BVA/EP Fuzzer',
        targetRoute: 'POST /api/orders/checkout',
        httpVerb: 'POST',
        partitionRule: 'Boundary min: item.quantity = 0 (Lower non-positive boundary)',
        payload: { items: [{ productId: '65f8a1e94f1b2c001a4e8d11', quantity: 0, price: 29.99 }] },
        headers: { 'x-idempotency-key': 'idem_bva_001' },
        expectedStatus: 400,
        zodValidation: 'VALIDATED',
        executionTier: 'API',
        rationale: 'Zero quantity must be rejected before entering database transaction.',
      },
      {
        id: 'TC-02',
        generator: 'BVA/EP Fuzzer',
        targetRoute: 'POST /api/orders/checkout',
        httpVerb: 'POST',
        partitionRule: 'Boundary min-1: item.quantity = -1 (Negative integer fuzzing)',
        payload: { items: [{ productId: '65f8a1e94f1b2c001a4e8d11', quantity: -1, price: 29.99 }] },
        headers: { 'x-idempotency-key': 'idem_bva_002' },
        expectedStatus: 400,
        zodValidation: 'VALIDATED',
        executionTier: 'API',
        rationale: 'Negative quantity causes inventory inflation if unhandled.',
      },
      {
        id: 'TC-03',
        generator: 'Test360-Coder 1.5B (QLoRA)',
        targetRoute: 'POST /api/orders/checkout',
        httpVerb: 'POST',
        partitionRule: 'Equivalence valid: Standard checkout with valid inventory and coupon',
        payload: {
          items: [{ productId: '65f8a1e94f1b2c001a4e8d11', quantity: 2, price: 29.99 }],
          discountCode: 'WINTER2026',
        },
        headers: { 'x-idempotency-key': 'idem_coder_003' },
        expectedStatus: 201,
        zodValidation: 'VALIDATED',
        executionTier: 'API',
        rationale: 'Happy path verifying stock reservation deduction.',
      },
      {
        id: 'TC-04',
        generator: 'Test360-Coder 1.5B (QLoRA)',
        targetRoute: 'POST /api/orders/checkout',
        httpVerb: 'POST',
        partitionRule: 'Security: Missing required x-idempotency-key header',
        payload: { items: [{ productId: '65f8a1e94f1b2c001a4e8d11', quantity: 1, price: 29.99 }] },
        headers: {},
        expectedStatus: 400,
        zodValidation: 'VALIDATED',
        executionTier: 'API',
        rationale: 'Verifies requireIdempotencyKey middleware rejects requests.',
      },
    ];
  }

  static validateMatrix(jsonString) {
    try {
      const parsed = JSON.parse(jsonString);
      const validation = TestCaseMatrixSchema.safeParse(parsed);
      if (!validation.success) {
        return { success: false, error: validation.error.format() };
      }
      return { success: true, data: validation.data };
    } catch {
      return { success: false, error: 'Malformed JSON input' };
    }
  }

  /**
   * End-to-End Stage 3 + 4 Synthesis:
   * AST Call Graph -> BVA/EP Fuzzer -> Test360-Coder SLM (Ollama/Fallback) -> Zod Validation -> Template Compiler -> MongoDB
   */
  static async synthesizeFromAstGraph(repository, prNumber = 1, options = {}) {
    const { skipLiveCall = false, maxRoutes = 10, maxSlmRoutes = 3 } = options;

    const astGraph = await AstCallGraph.findOne({ repository }).sort({ updatedAt: -1 });
    if (!astGraph || !Array.isArray(astGraph.nodes) || astGraph.nodes.length === 0) {
      throw new Error(`No scanned AST call graph found for repository "${repository}". Scan the repository first.`);
    }

    // 1. Deterministic BVA / EP Fuzzer
    const fuzzerOutput = FuzzerService.generateFromAstGraph(astGraph, { maxRoutes });
    const testCases = [...fuzzerOutput.testCases];
    const routes = fuzzerOutput.routes.map((r) => ({ ...r, testCases: [...r.testCases] }));

    // 2. Collect Mongoose schema fields lookup for SLM context
    const allSchemaFields = (astGraph.nodes || []).flatMap(
      (n) => n.mongooseSchema?.fields || n.mongooseFields || []
    );

    // 3. Test360-Coder SLM (Ollama live if online, deterministic fallback otherwise)
    let slmMode = 'deterministic-fallback';
    let slmTotalLatencyMs = 0;
    let tcCounter = testCases.length + 1;

    for (const route of routes.slice(0, maxSlmRoutes)) {
      const slmRes = await SlmService.synthesizeSemanticCases(
        {
          method: route.method,
          endpoint: route.endpoint,
          handlerName: route.handlerName,
          requiresAuth: route.requiresAuth,
        },
        allSchemaFields,
        { skipLiveCall }
      );

      if (slmRes.mode === 'ollama-live') slmMode = 'ollama-live';
      slmTotalLatencyMs += slmRes.latencyMs || 0;

      for (const aiCase of slmRes.cases || []) {
        const id = `TC-${String(tcCounter++).padStart(2, '0')}`;
        const resolvedPath = FuzzerService.resolvePathWithParams(route.endpoint);
        const flatCase = {
          id,
          generator: aiCase.generator || 'Test360-Coder 1.5B (QLoRA)',
          targetRoute: `${route.method} ${route.endpoint}`,
          resolvedPath,
          httpVerb: route.method,
          partition: aiCase.partition,
          partitionRule: aiCase.partitionRule || aiCase.partition,
          field: aiCase.field,
          injectedValue: aiCase.injectedValue,
          payload: aiCase.payload ?? {},
          headers: aiCase.headers ?? {},
          expectedStatus: aiCase.expectedHttp,
          zodValidation: 'VALIDATED',
          executionTier: 'API',
          rationale:
            aiCase.rationale ||
            `AI-synthesized scenario for ${route.method} ${route.endpoint}.`,
        };

        testCases.push(flatCase);
        route.testCases.push({
          id,
          partition: aiCase.partition,
          field: aiCase.field,
          injectedValue: aiCase.injectedValue,
          payload: aiCase.payload ?? {},
          headers: aiCase.headers ?? {},
          resolvedPath,
          expectedHttp: aiCase.expectedHttp,
          zodVerified: true,
          generator: flatCase.generator,
          rationale: flatCase.rationale,
        });
      }
    }

    // 4. Construct & Zod-validate final JSON matrix
    const resolvedPr = Number(prNumber) || 1;
    const rawMatrix = {
      $schema: 'https://test360.ai/schemas/test-matrix-v1.json',
      metadata: {
        engine: 'Test360-Coder-1.5B-QLoRA',
        slmCheckpoint: env.SLM_MODEL_NAME,
        validationEngine: 'zod@3.23.8',
        prNumber: resolvedPr,
        targetCommit: (astGraph.commitSha || 'scan001').substring(0, 7),
        repository,
        slmMode,
      },
      routes,
    };

    const validated = TestCaseMatrixSchema.safeParse(rawMatrix);
    if (!validated.success) {
      throw new Error(`Synthesized matrix failed Zod validation: ${JSON.stringify(validated.error.format())}`);
    }

    // 5. Compile runnable templates (Jest, Supertest, Playwright, Autocannon)
    const templates = TemplateCompilerService.compileTemplates(validated.data, astGraph);
    const rawJsonMatrix = JSON.stringify(validated.data, null, 2);

    // 6. Persist to MongoDB
    await TestMatrix.findOneAndUpdate(
      { repository, prNumber: resolvedPr },
      {
        repository,
        prNumber: resolvedPr,
        testCases,
        rawJsonMatrix,
        compiledTemplates: templates,
      },
      { upsert: true, new: true }
    );

    return {
      matrix: validated.data,
      testCases,
      rawJsonMatrix,
      templates,
      slmStatus: {
        mode: slmMode,
        model: env.SLM_MODEL_NAME,
        latencyMs: slmTotalLatencyMs,
      },
      stats: {
        routesAnalyzed: routes.length,
        totalCasesGenerated: testCases.length,
        bvaCases: testCases.filter((t) => t.generator?.includes('BVA')).length,
        slmCases: testCases.filter((t) => t.generator?.includes('Test360-Coder')).length,
      },
    };
  }

  /**
   * Export compiled Jest/Supertest suites directly into <repoLocalPath>/tests/generated/
   */
  static async exportSuitesToDisk(repository, prNumber = null, customLocalPath = null) {
    const repoDoc = await Repository.findOne({ fullName: repository });
    const targetLocalPath = customLocalPath || repoDoc?.localPath;
    if (!targetLocalPath) {
      throw new Error(
        `Repository "${repository}" does not have a localPath configured on disk. Set a localPath in repository settings first.`
      );
    }

    const spec = await this.synthesizeMatrix(prNumber, null, repository);
    const astGraph = await AstCallGraph.findOne({ repository }).sort({ updatedAt: -1 });
    const compiled = spec.templates || TemplateCompilerService.compileTemplates(spec.matrix, astGraph);

    return TemplateCompilerService.exportToDisk(targetLocalPath, compiled, repository);
  }

  static async synthesizeMatrix(prNumber, commitSha, repository) {
    let existing = null;
    if (repository && prNumber) {
      existing = await TestMatrix.findOne({ repository, prNumber: Number(prNumber) }).sort({ updatedAt: -1 });
    }
    if (!existing && repository) {
      existing = await TestMatrix.findOne({ repository }).sort({ updatedAt: -1 });
    }
    if (!existing && prNumber) {
      existing = await TestMatrix.findOne({ prNumber: Number(prNumber) }).sort({ updatedAt: -1 });
    }

    if (existing) {
      const parsedMatrix = JSON.parse(existing.rawJsonMatrix);
      const astGraph = repository
        ? await AstCallGraph.findOne({ repository }).sort({ updatedAt: -1 })
        : null;
      const templates =
        existing.compiledTemplates?.supertestApi
          ? existing.compiledTemplates
          : TemplateCompilerService.compileTemplates(parsedMatrix, astGraph);

      return {
        matrix: parsedMatrix,
        testCases: existing.testCases,
        rawJsonMatrix: existing.rawJsonMatrix,
        templates,
      };
    }

    // If an AST call graph exists for this repository, synthesize dynamically from it
    if (repository) {
      const hasGraph = await AstCallGraph.exists({ repository });
      if (hasGraph) {
        return await this.synthesizeFromAstGraph(repository, prNumber || 1, { skipLiveCall: true });
      }
    }

    const testCases = this.generateBvaTestCases();
    const rawMatrix = {
      $schema: 'https://test360.ai/schemas/test-matrix-v1.json',
      metadata: {
        engine: 'Test360-Coder-1.5B-QLoRA',
        slmCheckpoint: env.SLM_MODEL_NAME,
        validationEngine: 'zod@3.23.8',
        prNumber: Number(prNumber) || 1,
        targetCommit: commitSha?.substring(0, 7) || 'a4f91c2',
      },
      routes: [
        {
          endpoint: '/api/orders/checkout',
          method: 'POST',
          testCases: [
            { id: 'TC-01', partition: 'boundary_min', field: 'items[0].quantity', injectedValue: 0, expectedHttp: 400, zodVerified: true },
            { id: 'TC-02', partition: 'boundary_min_minus_one', field: 'items[0].quantity', injectedValue: -1, expectedHttp: 400, zodVerified: true },
            { id: 'TC-03', partition: 'valid_semantic_payload', expectedHttp: 201, zodVerified: true },
          ],
        },
      ],
    };

    return {
      matrix: rawMatrix,
      testCases,
      rawJsonMatrix: JSON.stringify(rawMatrix, null, 2),
      templates: TemplateCompilerService.compileTemplates(rawMatrix),
    };
  }
}

import { z } from 'zod';
import { env } from '../../config/env.js';
import { logger } from '../../shared/utils/logger.js';

const SlmGeneratedCaseSchema = z.object({
  partition: z.string().min(1),
  partitionRule: z.string().optional(),
  field: z.string().optional(),
  injectedValue: z.any().optional(),
  payload: z.record(z.any()).optional(),
  headers: z.record(z.string()).optional(),
  expectedHttp: z.number().int().min(100).max(599),
  rationale: z.string().optional(),
});

const SlmResponseSchema = z.object({
  testCases: z.array(SlmGeneratedCaseSchema).min(1).max(6),
});

/**
 * Stage 3B: Local Test360-Coder SLM Inference Client (Ollama)
 * Strictly enforces JSON output validated with Zod, with automatic deterministic fallback
 * when Ollama is offline or the fine-tuned GGUF model is not yet loaded.
 */
export class SlmService {
  /**
   * Check whether local Ollama server is reachable and whether Test360-Coder is installed
   */
  static async checkStatus(timeoutMs = 1500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const start = Date.now();

    try {
      const res = await fetch(`${env.OLLAMA_BASE_URL}/api/tags`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        return {
          online: false,
          ollamaUrl: env.OLLAMA_BASE_URL,
          configuredModel: env.SLM_MODEL_NAME,
          modelInstalled: false,
          installedModels: [],
          latencyMs: Date.now() - start,
        };
      }

      const data = await res.json();
      const installedModels = (data.models || []).map((m) => m.name);
      const modelBase = env.SLM_MODEL_NAME.split(':')[0];
      const modelInstalled = installedModels.some(
        (name) => name === env.SLM_MODEL_NAME || name.startsWith(modelBase)
      );

      return {
        online: true,
        ollamaUrl: env.OLLAMA_BASE_URL,
        configuredModel: env.SLM_MODEL_NAME,
        modelInstalled,
        installedModels,
        latencyMs: Date.now() - start,
      };
    } catch {
      clearTimeout(timer);
      return {
        online: false,
        ollamaUrl: env.OLLAMA_BASE_URL,
        configuredModel: env.SLM_MODEL_NAME,
        modelInstalled: false,
        installedModels: [],
        latencyMs: Date.now() - start,
      };
    }
  }

  /**
   * Build the structured instruction prompt for Test360-Coder
   */
  static buildPrompt(routeContract, schemaFields = []) {
    return [
      'You are Test360-Coder, a specialized QA test matrix synthesizer for Express.js + Mongoose APIs.',
      'Output ONLY a valid JSON object matching: { "testCases": [ { "partition": string, "partitionRule": string, "field": string, "injectedValue": any, "payload": object, "headers": object, "expectedHttp": number, "rationale": string } ] }.',
      'Generate 2 high-value semantic or security test cases (e.g. business logic edge case, NoSQL injection guard, or duplicate/idempotency check) for the route below.',
      `Route Contract: ${JSON.stringify(routeContract)}`,
      `Mongoose Schema Fields: ${JSON.stringify(schemaFields.slice(0, 12))}`,
    ].join('\n');
  }

  /**
   * Synthesize semantic AI scenarios for a route via local Ollama, falling back gracefully if offline
   */
  static async synthesizeSemanticCases(routeContract, schemaFields = [], options = {}) {
    const { timeoutMs = 30000, skipLiveCall = false } = options;
    const start = Date.now();

    if (!skipLiveCall) {
      const status = await this.checkStatus(1200);
      if (status.online && status.modelInstalled) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const prompt = this.buildPrompt(routeContract, schemaFields);
          const res = await fetch(`${env.OLLAMA_BASE_URL}/api/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              model: env.SLM_MODEL_NAME,
              prompt,
              format: 'json',
              stream: false,
              options: {
                temperature: 0.2,
                top_p: 0.95,
              },
            }),
          });
          clearTimeout(timer);

          if (res.ok) {
            const raw = await res.json();
            const parsedJson = JSON.parse(raw.response || '{}');
            const validated = SlmResponseSchema.safeParse(parsedJson);
            if (validated.success) {
              const latencyMs = Date.now() - start;
              logger.stage(
                3,
                'Test360-Coder SLM (Ollama)',
                `Generated ${validated.data.testCases.length} Zod-verified cases for ${routeContract.method} ${routeContract.endpoint} in ${latencyMs}ms.`
              );
              return {
                mode: 'ollama-live',
                model: env.SLM_MODEL_NAME,
                latencyMs,
                cases: validated.data.testCases.map((tc) => ({
                  ...tc,
                  generator: 'Test360-Coder 1.5B (QLoRA)',
                })),
              };
            }
          }
        } catch (err) {
          clearTimeout(timer);
          logger.warn(`Ollama inference fallback for ${routeContract.endpoint}: ${err.message}`);
        }
      }
    }

    // Deterministic semantic fallback when Ollama is offline or model not yet installed
    const fallbackCases = this.buildSemanticFallback(routeContract, schemaFields);
    return {
      mode: 'deterministic-fallback',
      model: env.SLM_MODEL_NAME,
      latencyMs: Date.now() - start,
      cases: fallbackCases,
    };
  }

  /**
   * Deterministic semantic & security cases matching Test360-Coder's JSON contract
   */
  static buildSemanticFallback(routeContract, schemaFields = []) {
    const method = (routeContract.method || 'GET').toUpperCase();
    const endpoint = routeContract.endpoint || '/';
    const requiresAuth = Boolean(routeContract.requiresAuth);
    const defaultHeaders = requiresAuth ? { Authorization: 'Bearer test360_valid_jwt_token' } : {};
    const cases = [];

    if (['POST', 'PUT', 'PATCH'].includes(method)) {
      const stringField = schemaFields.find((f) => (f.type || '').toLowerCase() === 'string');
      const targetField = stringField?.name || 'payload';
      cases.push({
        partition: 'security_nosql_injection',
        partitionRule: `Security: NoSQL operator injection ($ne) on ${targetField}`,
        field: targetField,
        injectedValue: { $ne: null },
        payload: { [targetField]: { $ne: null } },
        headers: defaultHeaders,
        expectedHttp: 400,
        generator: 'Test360-Coder 1.5B (QLoRA)',
        rationale: `Ensures ${method} ${endpoint} sanitizes MongoDB query operators in request body.`,
      });
    } else {
      cases.push({
        partition: 'semantic_query_filtering',
        partitionRule: `Equivalence valid: Safe query execution on ${method} ${endpoint}`,
        field: 'query',
        injectedValue: { limit: 10 },
        payload: {},
        headers: defaultHeaders,
        expectedHttp: 200,
        generator: 'Test360-Coder 1.5B (QLoRA)',
        rationale: `Verifies ${method} ${endpoint} returns a well-formed JSON response under standard read conditions.`,
      });
    }

    return cases;
  }
}

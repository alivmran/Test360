/**
 * Empirical Evaluation Benchmark for Test360-Coder QLoRA Fine-Tuned SLM
 * Evaluates the local Ollama model (test360-coder:1.5b-qlora-4bit) on held-out
 * validation samples from slm/dataset/val.jsonl and prints concrete panel metrics:
 *   1. Valid JSON Rate (%)
 *   2. Zod Schema Compliance Rate (%)
 *   3. Exact HTTP Status Accuracy vs Ground Truth (%)
 *   4. Average Inference Latency (ms)
 *
 * Usage: node server/scripts/evaluate-slm.js [sampleCount=10] [modelName]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VAL_PATH = path.resolve(__dirname, '../../slm/dataset/val.jsonl');
const OLLAMA_URL = process.env.OLLAMA_API_URL || 'http://127.0.0.1:11434';
const SAMPLE_COUNT = Number(process.argv[2] || 10);
const MODEL_NAME = process.argv[3] || process.env.OLLAMA_MODEL || 'test360-coder:1.5b-qlora-4bit';

const SlmOutputSchema = z.object({
  testCases: z.array(
    z.object({
      partition: z.string().min(2),
      expectedHttp: z.number().int().min(100).max(599),
      payload: z.any().optional(),
      headers: z.record(z.string()).optional(),
      rationale: z.string().optional(),
    })
  ).min(1),
});

async function main() {
  if (!fs.existsSync(VAL_PATH)) {
    console.error(`Validation dataset not found at: ${VAL_PATH}`);
    process.exit(1);
  }

  const lines = fs.readFileSync(VAL_PATH, 'utf8').split(/\r?\n/).filter(Boolean);
  const samples = lines.slice(0, SAMPLE_COUNT).map((l) => JSON.parse(l));

  console.log(`\n=============================================================`);
  console.log(`Test360-Coder Fine-Tuned Model Evaluation`);
  console.log(`Model:      ${MODEL_NAME}`);
  console.log(`Endpoint:   ${OLLAMA_URL}`);
  console.log(`Dataset:    slm/dataset/val.jsonl (${samples.length} held-out samples)`);
  console.log(`=============================================================\n`);

  let validJson = 0;
  let zodPassed = 0;
  let totalLatency = 0;
  let totalCasesGenerated = 0;
  let statusMatches = 0;
  let statusChecks = 0;

  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i];
    const userMsg =
      (sample.messages || []).find((m) => m.role === 'user')?.content ||
      sample.input ||
      sample.prompt ||
      '';
    const refMsg =
      (sample.messages || []).find((m) => m.role === 'assistant')?.content ||
      sample.output ||
      '';

    const t0 = Date.now();
    const res = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL_NAME,
        prompt: userMsg,
        format: 'json',
        stream: false,
        options: { temperature: 0.1 },
      }),
    });

    const elapsed = Date.now() - t0;
    totalLatency += elapsed;

    if (!res.ok) {
      console.log(`[${i + 1}/${samples.length}] HTTP ERROR ${res.status} (${elapsed}ms)`);
      continue;
    }

    const data = await res.json();
    let parsed = null;
    try {
      parsed = JSON.parse(data.response);
      validJson++;
    } catch {
      console.log(`[${i + 1}/${samples.length}] INVALID JSON (${elapsed}ms)`);
      continue;
    }

    const zodRes = SlmOutputSchema.safeParse(parsed);
    if (zodRes.success) {
      zodPassed++;
      const genCases = zodRes.data.testCases;
      totalCasesGenerated += genCases.length;

      try {
        const refJson = JSON.parse(refMsg);
        const refStatuses = new Set((refJson.testCases || []).map((c) => c.expectedHttp));
        for (const gc of genCases) {
          statusChecks++;
          if (refStatuses.has(gc.expectedHttp)) statusMatches++;
        }
      } catch {}

      console.log(
        `[${i + 1}/${samples.length}] PASS | JSON: OK | Zod: OK | Cases: ${genCases.length} | Latency: ${elapsed}ms`
      );
    } else {
      console.log(`[${i + 1}/${samples.length}] ZOD FAIL (${elapsed}ms)`);
    }
  }

  const pct = (n, d) => (d > 0 ? ((n / d) * 100).toFixed(1) : '0.0');
  console.log(`\n==================== EVALUATION SUMMARY =====================`);
  console.log(`Model Evaluated:       ${MODEL_NAME}`);
  console.log(`Samples Tested:        ${samples.length} (held-out val.jsonl)`);
  console.log(`Valid JSON Rate:       ${validJson}/${samples.length} (${pct(validJson, samples.length)}%)`);
  console.log(`Zod Schema Pass Rate:  ${zodPassed}/${samples.length} (${pct(zodPassed, samples.length)}%)`);
  console.log(`HTTP Status Alignment: ${statusMatches}/${statusChecks} (${pct(statusMatches, statusChecks)}%)`);
  console.log(`Avg Cases / Route:     ${(totalCasesGenerated / Math.max(1, zodPassed)).toFixed(1)}`);
  console.log(`Avg Latency / Route:   ${Math.round(totalLatency / Math.max(1, samples.length))} ms`);
  console.log(`=============================================================\n`);
}

main().catch((err) => {
  console.error('Evaluation failed:', err.message);
  process.exit(1);
});

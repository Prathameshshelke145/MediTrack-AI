import { z } from 'zod';
import { GeminiError, parseGeminiJson, requestGemini } from '../ai/gemini.js';

const explanationSchema = z.object({
  overview: z.string().min(1).max(650),
  findings: z.array(z.object({
    testIndex: z.number().int().nonnegative(),
    explanation: z.string().min(1).max(280),
  })).min(1).max(3),
});

const { $schema, ...responseJsonSchema } = z.toJSONSchema(explanationSchema);

export async function summarizeDemoReport(report, config) {
  const prompt = [
    'Explain this synthetic lab report in plain language. Keep the overview to two short sentences.',
    'For each finding, use its zero-based testIndex. Explain only what the test measures and how its result compares with the printed range.',
    'Do not diagnose, recommend treatment, assume symptoms, or infer a cause. Do not add thresholds or cite other sources.',
    JSON.stringify(report.tests.map((test, testIndex) => ({ ...test, testIndex }))),
  ].join('\n');

  const payload = await requestGemini(config, { prompt, responseJsonSchema });
  return readDemoExplanation(payload, report, config.model);
}

export function readDemoExplanation(payload, report, model) {
  try {
    const { overview, findings } = explanationSchema.parse(parseGeminiJson(payload));
    const cited = new Set(findings.map(({ testIndex }) => testIndex));
    if (cited.size !== findings.length || findings.some(({ testIndex }) => !report.tests[testIndex])) {
      throw new Error('Invalid citations.');
    }

    return {
      overview,
      model,
      findings: findings.map(({ testIndex, explanation }) => {
        const { name, page } = report.tests[testIndex];
        return { name, page, explanation };
      }),
    };
  } catch {
    throw new GeminiError('GEMINI_INVALID_RESPONSE', 'Gemini did not return a complete, cited explanation. Try again.');
  }
}

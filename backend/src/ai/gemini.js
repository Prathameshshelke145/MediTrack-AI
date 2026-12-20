export class GeminiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export async function requestGemini({ apiKey, model }, { prompt, responseJsonSchema, systemInstruction }) {
  if (!apiKey || !model) {
    throw new GeminiError('GEMINI_NOT_CONFIGURED', 'Gemini is not configured on the server.');
  }

  let response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 2000, temperature: 0.2, responseMimeType: 'application/json', responseJsonSchema },
        }),
      },
    );
  } catch {
    throw new GeminiError('GEMINI_UNAVAILABLE', 'Could not reach Gemini. Try again in a moment.');
  }

  if (response.status === 429) {
    throw new GeminiError('GEMINI_QUOTA', 'Gemini is at its request limit. Try again later.');
  }
  if (!response.ok) {
    throw new GeminiError('GEMINI_UNAVAILABLE', 'Gemini could not generate an explanation. Check the backend model and key.');
  }
  return response.json().catch(() => null);
}

export function parseGeminiJson(payload) {
  const candidate = payload?.candidates?.[0];
  if (candidate?.finishReason !== 'STOP') throw new Error('Incomplete response.');
  return JSON.parse(candidate.content.parts.filter((part) => !part.thought).map((part) => part.text).join(''));
}

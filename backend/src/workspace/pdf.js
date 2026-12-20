import { Worker } from 'node:worker_threads';

export async function extractPdf(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const bytes = new Uint8Array(Buffer.concat(chunks));

  const worker = new Worker(new URL('./pdf-worker.js', import.meta.url), {
    execArgv: [],
    env: {},
    workerData: bytes,
    transferList: [bytes.buffer],
    resourceLimits: { maxOldGenerationSizeMb: 160 },
  });

  try {
    return await new Promise((resolve) => {
      const timeout = setTimeout(() => resolve({ error: 'PDF_TIMED_OUT' }), 15000);
      function finish(result) {
        clearTimeout(timeout);
        resolve(result);
      }
      worker.once('message', finish);
      worker.once('error', () => finish({ error: 'PDF_UNREADABLE' }));
      worker.once('exit', () => finish({ error: 'PDF_UNREADABLE' }));
    });
  } finally {
    await worker.terminate();
  }
}

import { parentPort, workerData } from 'node:worker_threads';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';

async function extractPages(bytes) {
  const task = getDocument({
    data: bytes,
    disableFontFace: true,
    useSystemFonts: false,
    useWasm: false,
    stopAtErrors: true,
    verbosity: VerbosityLevel.ERRORS,
  });

  try {
    const pdf = await task.promise;
    if (pdf.numPages > 20) return { error: 'PDF_TOO_MANY_PAGES' };

    const pages = [];
    let characters = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.map((item) => (item.str ?? '') + (item.hasEOL ? '\n' : ' ')).join('')
        .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
      characters += text.length;
      if (characters > 40000) return { error: 'PDF_TOO_MUCH_TEXT' };
      pages.push({ number, text });
      page.cleanup();
    }

    return characters ? { pages } : { error: 'PDF_NO_TEXT' };
  } catch (error) {
    return { error: error.name === 'PasswordException' ? 'PDF_PASSWORD_REQUIRED' : 'PDF_UNREADABLE' };
  } finally {
    await task.destroy();
  }
}

parentPort.postMessage(await extractPages(workerData));

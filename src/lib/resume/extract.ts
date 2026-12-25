import { tidy } from '../jobs/text';
import { logError } from '@/lib/log';

export const MAX_RESUME_BYTES = 10 * 1024 * 1024;
const MIN_LETTERS = 150;
/** A small Word file can unpack to gigabytes, so we stop counting here. A real resume stays far below. */
const MAX_UNPACKED = 12 * 1024 * 1024;
const MAX_PAGES = 15;

const NO_TEXT = 'We could not read any text in this file. If it is a scan or a photo, please upload a PDF or Word file where you can select the text.';
const BROKEN = 'We could not open this file. Please check that it opens on your device and has no password, then upload it again.';

class TooLarge extends Error {
  constructor() {
    super('This file is too long for a resume. Please upload one with fewer pages or smaller pictures.');
  }
}

/** Unpacks the file piece by piece without keeping it, with the same reader mammoth uses. */
async function checkUnpackedSize(bytes: Uint8Array): Promise<void> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(bytes);
  const files = Object.values(zip.files).filter((f) => !f.dir);
  if (files.length > 2000) throw new TooLarge();
  let total = 0;
  for (const f of files) {
    await new Promise<void>((done, fail) => {
      const stream = f.nodeStream();
      stream.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total <= MAX_UNPACKED) return;
        stream.pause();
        fail(new TooLarge());
      });
      stream.on('error', fail);
      stream.on('end', () => done());
    });
  }
}

/** Reads the text of a resume. Errors carry a message that can be shown to the customer as it is. */
export async function extractResumeText(bytes: Uint8Array, filename: string): Promise<string> {
  if (!bytes.length) throw new Error('This file is empty. Please upload your resume again.');
  if (bytes.length > MAX_RESUME_BYTES) throw new Error('This file is larger than 10 MB. Please upload a smaller one.');
  // The first bytes decide, not the name: people rename files
  const head = String.fromCharCode(...bytes.subarray(0, 1024));
  const isPdf = head.includes('%PDF-');
  const isZip = head.startsWith('PK\u0003\u0004');
  if (!isPdf && !isZip) {
    if (/\.doc$/i.test(filename) || head.startsWith('\u00d0\u00cf\u0011\u00e0')) throw new Error('This is an old Word file (.doc). Please save it as .docx or PDF and upload it again.');
    throw new Error('Please upload your resume as a PDF or Word (.docx) file.');
  }
  let text: string;
  try {
    if (isPdf) {
      const { extractText, getDocumentProxy } = await import('unpdf');
      // A copy, because the PDF reader takes over the memory it is given
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      if (pdf.numPages > MAX_PAGES) throw new TooLarge();
      text = (await extractText(pdf, { mergePages: false })).text.join('\n\n');
    } else {
      await checkUnpackedSize(bytes);
      const mammoth = (await import('mammoth')).default;
      text = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
    }
  } catch (e) {
    if (e instanceof TooLarge) throw e;
    logError('resume', 'could not read file', e);
    throw new Error(BROKEN);
  }
  text = tidy(text);
  if ((text.match(/\p{L}/gu) ?? []).length < MIN_LETTERS) throw new Error(NO_TEXT);
  return text.slice(0, 40_000);
}

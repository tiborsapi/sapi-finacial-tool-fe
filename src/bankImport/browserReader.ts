/**
 * pdf.js wiring for the browser. The worker file is bundled with the app and
 * served from the same origin, so reading a statement contacts no other server.
 * Loaded lazily: the import page only pulls pdf.js in when a file is chosen.
 */
import type { ReadOptions, Statement } from './readStatement';
import type { PdfJsLike } from './pdfLines';

export type StatementReader = (data: Uint8Array, options: ReadOptions) => Promise<Statement>;

export const readStatementInBrowser: StatementReader = async (data, options) => {
  const [pdfjs, worker, { readStatement }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.js?url'),
    import('./readStatement'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return readStatement(pdfjs as unknown as PdfJsLike, data, options);
};

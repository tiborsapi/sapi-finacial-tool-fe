/**
 * Writes the made-up BT statement PDFs used by the tests.
 * Run: npm run fixtures   (needs Node 22.6+ for TypeScript type stripping)
 * Every name, number and amount is invented; never put a real statement here.
 */
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { ALL_FILES, FIXTURE_PASSWORD, MONTHLY, toPages, type StatementFile } from '../src/bankImport/fixtures/statements.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '../src/bankImport/fixtures/pdf');
const FIXED_DATE = new Date('2026-04-02T10:00:00Z');

function write(file: StatementFile, name: string, password?: string): Promise<void> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    autoFirstPage: false,
    info: { Title: `Made-up test statement ${name}`, CreationDate: FIXED_DATE, ModDate: FIXED_DATE },
    ...(password ? { userPassword: password, ownerPassword: `${password}-owner`, pdfVersion: '1.7' as const } : {}),
  });
  const done = new Promise<void>((resolve, reject) => {
    const stream = createWriteStream(path.join(outDir, `${name}.pdf`));
    stream.on('finish', () => resolve());
    stream.on('error', reject);
    doc.pipe(stream);
  });
  doc.font('Helvetica').fontSize(8);
  for (const page of toPages(file)) {
    doc.addPage();
    page.forEach((cells, k) => {
      const top = 40 + k * 12;
      for (const cell of cells) {
        const x = cell.align === 'right' ? cell.x - doc.widthOfString(cell.text) : cell.x;
        doc.text(cell.text, x, top, { lineBreak: false });
      }
    });
  }
  doc.end();
  return done;
}

await mkdir(outDir, { recursive: true });
for (const file of ALL_FILES) await write(file, file.name);
await write(MONTHLY, `${MONTHLY.name}-password`, FIXTURE_PASSWORD);
console.log(`Wrote ${ALL_FILES.length + 1} made-up statements to ${outDir}`);

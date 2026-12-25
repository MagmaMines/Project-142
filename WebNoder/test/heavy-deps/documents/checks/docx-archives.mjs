import assert from 'node:assert';
import fs from 'node:fs';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell } from 'docx';
import JSZip from 'jszip';
import { ZipArchive } from 'archiver';
import * as tar from 'tar';
import AdmZip from 'adm-zip';
import unzipper from 'unzipper';
const docx = new Document({ sections: [{ children: [
  new Paragraph({ text: 'Quarterly report', heading: HeadingLevel.HEADING_1 }),
  new Paragraph({ children: [new TextRun({ text: 'Bold ', bold: true }), new TextRun('and plain.')] }),
  new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('A1')] }), new TableCell({ children: [new Paragraph('B1')] })] })] }),
] }] });
const docxBuf = await Packer.toBuffer(docx);
const docZip = await JSZip.loadAsync(docxBuf);
const xml = await docZip.file('word/document.xml').async('string');
assert.ok(xml.includes('Quarterly report') && xml.includes('B1'));
// archiver (streams, zlib) -> unzipper (streams) and adm-zip (sync)
fs.mkdirSync('payload/sub', { recursive: true });
fs.writeFileSync('payload/a.txt', 'alpha'); fs.writeFileSync('payload/sub/b.json', JSON.stringify({ b: 2 }));
fs.writeFileSync('payload/big.bin', Buffer.alloc(300000, 7));
await new Promise((resolve, reject) => {
  const out = fs.createWriteStream('bundle.zip'); const zip = new ZipArchive({ zlib: { level: 9 } });
  out.on('close', resolve); zip.on('error', reject); zip.pipe(out); zip.directory('payload/', 'payload'); zip.append('inline', { name: 'note.txt' }); zip.finalize();
});
const adm = new AdmZip('bundle.zip');
assert.deepEqual(adm.getEntries().map(e => e.entryName).filter(n => !n.endsWith('/')).sort(), ['note.txt', 'payload/a.txt', 'payload/big.bin', 'payload/sub/b.json']);
assert.equal(adm.readAsText('payload/sub/b.json'), '{"b":2}');
const dir = await unzipper.Open.file('bundle.zip');
const big = dir.files.find(f => f.path === 'payload/big.bin');
assert.equal((await big.buffer()).length, 300000);
fs.mkdirSync('extracted', { recursive: true });
await fs.createReadStream('bundle.zip').pipe(unzipper.Extract({ path: 'extracted' })).promise();
assert.equal(fs.readFileSync('extracted/payload/a.txt', 'utf8'), 'alpha');
// tar: gzip create + list + extract
await tar.c({ gzip: true, file: 'bundle.tgz', cwd: 'payload' }, ['a.txt', 'sub']);
const listed = []; await tar.t({ file: 'bundle.tgz', onReadEntry: e => listed.push(e.path) });
assert.deepEqual(listed.sort(), ['a.txt', 'sub/', 'sub/b.json']);
fs.mkdirSync('untar', { recursive: true }); await tar.x({ file: 'bundle.tgz', cwd: 'untar' });
assert.equal(JSON.parse(fs.readFileSync('untar/sub/b.json', 'utf8')).b, 2);
// JSZip generate with DEFLATE then reload
const jz = new JSZip(); jz.file('x/y.txt', 'z'.repeat(10000));
const gen = await jz.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
assert.ok(gen.length < 1000);
assert.equal((await (await JSZip.loadAsync(gen)).file('x/y.txt').async('string')).length, 10000);
console.log('PASS docx-archives');

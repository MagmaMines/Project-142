import assert from 'node:assert';
import fs from 'node:fs';
import { Jimp, intToRGBA } from 'jimp';
import QRCode from 'qrcode';
// Pure-JS image processing: create, draw, resize, blur, encode PNG/JPEG, decode.
const img = new Jimp({ width: 64, height: 48, color: 0xff0000ff });
for (let x = 0; x < 32; x++) for (let y = 0; y < 48; y++) img.setPixelColor(0x0000ffff, x, y);
img.resize({ w: 32, h: 24 }).blur(1);
const png = await img.getBuffer('image/png');
assert.deepEqual([...png.subarray(1, 4)].map(c => String.fromCharCode(c)).join(''), 'PNG');
fs.writeFileSync('out.png', png);
const reread = await Jimp.read('out.png');
assert.equal(reread.bitmap.width, 32); assert.equal(reread.bitmap.height, 24);
const right = intToRGBA(reread.getPixelColor(30, 10)); const left = intToRGBA(reread.getPixelColor(2, 10));
assert.ok(right.r > 200 && right.b < 60, JSON.stringify(right)); assert.ok(left.b > 200 && left.r < 60, JSON.stringify(left));
const jpeg = await reread.getBuffer('image/jpeg', { quality: 80 });
assert.equal(jpeg[0], 0xff); assert.equal(jpeg[1], 0xd8);
assert.equal((await Jimp.read(jpeg)).bitmap.width, 32);
// QR codes: SVG string, data URL, PNG file.
const svg = await QRCode.toString('https://example.com/order/42', { type: 'svg', errorCorrectionLevel: 'H' });
assert.match(svg, /^<svg/);
const url = await QRCode.toDataURL('hello');
assert.match(url, /^data:image\/png;base64,/);
await QRCode.toFile('qr.png', 'file output');
assert.equal((await Jimp.read('qr.png')).bitmap.width > 20, true);
console.log('PASS images-qr');

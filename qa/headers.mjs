import assert from 'node:assert/strict';
import { crc32, deflateSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { readHeader, orientedSize, pixelLimit } from '../src/core/headers.ts';
import { describeIssue } from '../src/core/errors.ts';

const header = (w,h) => {
  const blob = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000000000000000000049444154000000000000000049454e4400000000','hex');
  blob.writeUInt32BE(w,16);
  blob.writeUInt32BE(h,20);
  return new Blob([blob]);
};
assert.equal(pixelLimit, 12_000_000);
assert.deepEqual(await readHeader(header(4000,3000),'image/png'), {width:4000,height:3000,orientation:1});
assert.deepEqual(await readHeader(header(6000,4000),'image/png'), {width:6000,height:4000,orientation:1});

function chunk(kind, data = Buffer.alloc(0)) {
  const body = Buffer.concat([Buffer.from(kind), data]);
  const result = Buffer.alloc(body.length + 8);
  result.writeUInt32BE(data.length);
  body.copy(result, 4);
  result.writeUInt32BE(crc32(body), result.length - 4);
  return result;
}
const sample = await readFile(new URL('fixtures/alpha.png', import.meta.url));
const ihdr = sample.subarray(0, 33);
const pixels = Buffer.alloc(48 * (1 + 72 * 4));
let random = 981;
for (let i = 0; i < pixels.length; i++) {
  random = (Math.imul(random,1664525) + 1013904223) >>> 0;
  pixels[i] = i % 289 ? random >>> 24 : 0;
}
const encoded = deflateSync(pixels);
const many = Array.from({length:3501}, (_, i) =>
  chunk('IDAT', encoded.subarray(Math.floor(i*encoded.length/3501), Math.floor((i+1)*encoded.length/3501))));
const iend = chunk('IEND');
assert.equal((await readHeader(new Blob([ihdr,...many,iend]), 'image/png')).width, 72);
const invalid = chunks => assert.rejects(readHeader(new Blob([ihdr,...chunks]), 'image/png'), {code:'invalid-header'});
const length = chunk('IDAT', Buffer.from([1]));
length.writeUInt32BE(0x80000000);
await invalid([length, iend]);
await invalid([chunk('IDAT', Buffer.from([1])).subarray(0, 8),]);
await invalid([iend, many[0]]);
await invalid([many[0], chunk('tEXt', Buffer.from('a\0b')), many[1], iend]);
await invalid([...Array(17000).fill(chunk('IDAT')), iend]);
const jpeg = await readFile(new URL('fixtures/exif-6.jpg', import.meta.url));
const meta = Buffer.alloc(60004);
meta.writeUInt16BE(0xffe2);
meta.writeUInt16BE(meta.length-2,2);
assert.equal((await readHeader(new Blob([jpeg.subarray(0,2), ...Array(11).fill(meta), jpeg.subarray(2)]),'image/jpeg')).orientation,6);
await assert.rejects(() => readHeader(header(8000,6000),'image/png'), {code:'image-too-large', dimensions:{width:8000,height:6000}});
await assert.rejects(() => readHeader(header(100000,1),'image/png'), {code:'image-too-large', dimensions:{width:100000,height:1}});
await assert.rejects(() => readHeader(header(0,1),'image/png'), {code:'invalid-header'});
assert.match(describeIssue({code:'image-too-large',dimensions:{width:8000,height:6000}}, 'ru'), /8000 × 6000 px.*24 Мп.*8192 px/);
assert.match(describeIssue({code:'image-too-large',dimensions:{width:8000,height:6000}}, 'en'), /8000 × 6000 px.*24 MP.*8192 px/);
const heicSample = await readFile(new URL('fixtures/sample.heic', import.meta.url));
const heifSample = await readFile(new URL('fixtures/sample.heif', import.meta.url));
const heicExif6 = await readFile(new URL('fixtures/exif-6.heic', import.meta.url));
assert.deepEqual(await readHeader(new Blob([heicSample]), 'image/heic'), { width: 160, height: 100, orientation: 1 });
assert.deepEqual(await readHeader(new Blob([heifSample]), 'image/heif'), { width: 80, height: 60, orientation: 1 });
assert.deepEqual(orientedSize(await readHeader(new Blob([heicExif6]), 'image/heic')), { width: 40, height: 60 });
await assert.rejects(
  () => readHeader(new Blob([Buffer.from('00000018667479706d736631000000006d7366316d696631', 'hex')]), 'image/heif'),
  { code: 'animated-image' },
);
await assert.rejects(
  () => readHeader(new Blob([Buffer.from('00000018667479706d696631000000006d69663168656963', 'hex')]), 'image/heic'),
  { code: 'invalid-header' },
);

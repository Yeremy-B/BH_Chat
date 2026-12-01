import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';

// Los SVG traen width="100%" height="100%"; se fija un tamaño base para que el rasterizado sea fiable
const targets = [
  { src: 'public/icon.svg',          out: 'public/icon-192.png',          size: 192 },
  { src: 'public/icon.svg',          out: 'public/icon-512.png',          size: 512 },
  { src: 'public/icon-maskable.svg', out: 'public/icon-maskable-192.png', size: 192 },
  { src: 'public/icon-maskable.svg', out: 'public/icon-maskable-512.png', size: 512 },
  { src: 'public/icon-maskable.svg', out: 'public/apple-touch-icon.png',  size: 180 }
];

function wrapPngAsIco(pngBuffer, size) {
  const header = Buffer.alloc(22);
  // ICONDIR (6 bytes): reserved=0, type=1 (ICO), count=1
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  // ICONDIRENTRY (16 bytes)
  header.writeUInt8(size >= 256 ? 0 : size, 6);
  header.writeUInt8(size >= 256 ? 0 : size, 7);
  header.writeUInt8(0, 8);
  header.writeUInt8(0, 9);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(pngBuffer.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, pngBuffer]);
}

for (const { src, out, size } of targets) {
  const svg = (await readFile(src, 'utf8')).replace('width="100%" height="100%"', 'width="512" height="512"');
  await sharp(Buffer.from(svg), { density: 384 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(out);
  console.log(`✓ ${out} (${size}x${size})`);
}

// Generar favicon.ico real de 32x32 desde public/icon.svg
const iconSvg = (await readFile('public/icon.svg', 'utf8')).replace('width="100%" height="100%"', 'width="512" height="512"');
const faviconPng = await sharp(Buffer.from(iconSvg), { density: 384 })
  .resize(32, 32)
  .png({ compressionLevel: 9 })
  .toBuffer();
const faviconIco = wrapPngAsIco(faviconPng, 32);
await writeFile('public/favicon.ico', faviconIco);
console.log(`✓ public/favicon.ico (32x32, ${faviconIco.length} bytes)`);

// Genera los iconos y pantallas de inicio de la app Android a partir de los SVG de public/.
// Uso: npm run android:assets  (requiere haber ejecutado `npx cap add android`)
import sharp from 'sharp';
import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const RES = 'android/app/src/main/res';
const BRAND = '#2F6B63';
const SPLASH_BG = '#EFF1EC';

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const iconSvg = await readFile('public/icon.svg', 'utf8');
const maskableSvg = await readFile('public/icon-maskable.svg', 'utf8');

// Primer plano del icono adaptativo: el glifo sin el fondo (el fondo es un color aparte)
const foregroundSvg = maskableSvg.replace(/<rect width="512" height="512" fill="#2F6B63"\/>/, '');
// Icono redondo: el maskable recortado en círculo
const roundSvg = maskableSvg.replace(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%"><defs><clipPath id="c"><circle cx="256" cy="256" r="256"/></clipPath></defs><g clip-path="url(#c)">'
).replace(/<\/svg>\s*$/, '</g></svg>');

function render(svg, size) {
  const sized = svg.replace('width="100%" height="100%"', `width="${size}" height="${size}"`);
  return sharp(Buffer.from(sized)).resize(size, size).png().toBuffer();
}

if (!existsSync(RES)) {
  console.error(`No existe ${RES}. Ejecuta primero: npx cap add android`);
  process.exit(1);
}

for (const [name, scale] of Object.entries(densities)) {
  const dir = path.join(RES, `mipmap-${name}`);
  const legacy = Math.round(48 * scale);
  const adaptive = Math.round(108 * scale);
  await writeFile(path.join(dir, 'ic_launcher.png'), await render(iconSvg, legacy));
  await writeFile(path.join(dir, 'ic_launcher_round.png'), await render(roundSvg, legacy));
  await writeFile(path.join(dir, 'ic_launcher_foreground.png'), await render(foregroundSvg, adaptive));
}

await writeFile(
  path.join(RES, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BRAND}</color>\n</resources>\n`
);

// Pantallas de inicio: fondo de la app con el icono centrado, respetando el tamaño de cada archivo
const splashDirs = (await readdir(RES)).filter((d) => d.startsWith('drawable'));
for (const d of splashDirs) {
  const file = path.join(RES, d, 'splash.png');
  if (!existsSync(file) || !(await stat(file)).isFile()) continue;
  const { width, height } = await sharp(file).metadata();
  const logo = Math.round(Math.min(width, height) * 0.3);
  await sharp({ create: { width, height, channels: 3, background: SPLASH_BG } })
    .composite([{ input: await render(iconSvg, logo), gravity: 'center' }])
    .png()
    .toFile(file + '.tmp');
  await writeFile(file, await readFile(file + '.tmp'));
  await (await import('node:fs/promises')).unlink(file + '.tmp');
}

console.log('Iconos y pantallas de inicio de Android generados.');

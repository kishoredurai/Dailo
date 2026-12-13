// Renders the app icons from the logo mark: `npm run icons` (inside Docker: `make icons`).
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

// lucide "zap", the glyph in <LogoMark />.
const ZAP =
  "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z";

/** A square icon: indigo-to-violet tile with the bolt at `glyph` of its width. */
function tile({ radius, glyph, background = true }) {
  const scale = (512 * glyph) / 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6366f1"/>
      <stop offset="1" stop-color="#7c3aed"/>
    </linearGradient>
  </defs>
  ${background ? `<rect width="512" height="512" rx="${512 * radius}" fill="url(#bg)"/>` : ""}
  <g transform="translate(256 256) scale(${scale}) translate(-12 -12)">
    <path d="${ZAP}" fill="#fff" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`;
}

const rounded = tile({ radius: 0.225, glyph: 0.55 });
// Maskable icons are cropped to a circle of 80% diameter, so the tile is full bleed and the bolt smaller.
const maskable = tile({ radius: 0, glyph: 0.46 });
// iOS rounds the corners itself and shows transparency as black.
const apple = tile({ radius: 0, glyph: 0.55 });
// Android tints the notification badge itself and only reads its alpha channel.
const badge = tile({ radius: 0, glyph: 0.8, background: false });

const png = (svg, size) => sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();

/** An .ico whose images are stored as PNG, which all current browsers read. */
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, index) => {
    const entry = 6 + index * 16;
    header.writeUInt8(size >= 256 ? 0 : size, entry);
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    header.writeUInt8(0, entry + 2);
    header.writeUInt8(0, entry + 3);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.data)]);
}

await mkdir("public/icons", { recursive: true });

const outputs = {
  "public/icons/icon-192.png": png(rounded, 192),
  "public/icons/icon-512.png": png(rounded, 512),
  "public/icons/maskable-512.png": png(maskable, 512),
  "public/icons/badge-96.png": png(badge, 96),
  "src/app/apple-icon.png": png(apple, 180),
  "src/app/icon.svg": Promise.resolve(Buffer.from(rounded)),
  "src/app/favicon.ico": Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(rounded, size) }))).then(ico),
};

for (const [path, data] of Object.entries(outputs)) {
  await writeFile(path, await data);
  console.log(`wrote ${path}`);
}

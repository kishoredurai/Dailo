// Renders the app icons from the logo mark: `npm run icons` (inside Docker: `make icons`).
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { logoSvgContent } from "../src/components/logo-art.ts";

/**
 * A square icon with the mark centered at `mark` of its width, on a white tile whose corners are
 * rounded to `radius` of its width, or on nothing when `tile` is false.
 */
function icon({ mark, radius = 0, tile = true, flat }) {
  const inset = (100 - 100 * mark) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 100 100">${
    tile ? `<rect width="100" height="100" rx="${100 * radius}" fill="#fff"/>` : ""
  }<g transform="translate(${inset} ${inset}) scale(${mark})">${logoSvgContent({ flat })}</g></svg>`;
}

// Browser tabs are small, so the favicon is the bare mark at nearly full size.
const bare = icon({ mark: 0.94, tile: false });
const rounded = icon({ mark: 0.64, radius: 0.225 });
// Maskable icons are cropped to a circle of 80% diameter, which the D's square corners must stay inside.
const maskable = icon({ mark: 0.54 });
// iOS rounds the corners itself and shows transparency as black.
const apple = icon({ mark: 0.64 });
// Android tints the notification badge itself and only reads its alpha channel.
const badge = icon({ mark: 0.84, tile: false, flat: "#fff" });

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
  "src/app/icon.svg": Promise.resolve(Buffer.from(bare)),
  "src/app/favicon.ico": Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(bare, size) }))).then(ico),
};

for (const [path, data] of Object.entries(outputs)) {
  await writeFile(path, await data);
  console.log(`wrote ${path}`);
}

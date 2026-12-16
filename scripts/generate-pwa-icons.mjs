import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIcon(size, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  };

  const fillRect = (x0, y0, w, h, color) => {
    const [r, g, b] = color;
    const ix0 = Math.round(x0);
    const iy0 = Math.round(y0);
    const ix1 = Math.round(x0 + w);
    const iy1 = Math.round(y0 + h);
    for (let y = iy0; y < iy1; y++) {
      for (let x = ix0; x < ix1; x++) {
        setPx(x, y, r, g, b, 255);
      }
    }
  };

  // Solid black full-bleed background
  fillRect(0, 0, size, size, [0, 0, 0]);

  // Safe zone scaling: maskable uses 0.68 inner area (16% padding each side), standard uses 0.78
  const scale = maskable ? 0.66 : 0.78;
  const pad = ((1 - scale) / 2) * size;
  const box = size * scale;
  const stroke = Math.max(2, Math.round(box * 0.065));

  // Outer white calendar frame
  fillRect(pad, pad + box * 0.12, box, stroke, [255, 255, 255]);
  fillRect(pad, pad + box - stroke, box, stroke, [255, 255, 255]);
  fillRect(pad, pad + box * 0.12, stroke, box * 0.88, [255, 255, 255]);
  fillRect(pad + box - stroke, pad + box * 0.12, stroke, box * 0.88, [255, 255, 255]);

  // Top calendar rings
  fillRect(pad + box * 0.24, pad, stroke, box * 0.22, [255, 255, 255]);
  fillRect(pad + box * 0.76 - stroke, pad, stroke, box * 0.22, [255, 255, 255]);

  // Header divider bar
  fillRect(pad, pad + box * 0.34, box, stroke, [255, 255, 255]);

  // 3x2 color-coded duty assignment cells inside frame
  const cellW = box * 0.16;
  const cellH = box * 0.16;
  const cols = [pad + box * 0.17, pad + box * 0.42, pad + box * 0.67];
  const rows = [pad + box * 0.47, pad + box * 0.71];

  const colors = [
    [224, 242, 254], // M Light Blue
    [255, 237, 213], // E Orange
    [243, 232, 255], // N Purple
    [220, 252, 231], // CL Green
    [254, 243, 199], // EL Amber
    [255, 255, 255], // White
  ];

  let idx = 0;
  for (const ry of rows) {
    for (const cx of cols) {
      fillRect(cx, ry, cellW, cellH, colors[idx++]);
    }
  }

  return encodePNG(size, size, buf);
}

const publicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });

fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), renderIcon(180, false));
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));

console.log('Generated PWA PNG icons in public/.');

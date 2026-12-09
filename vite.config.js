import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function makePng(size, opaqueBackground = false) {
  const O = [6, 95, 70, 255];     // #065f46 bordo
  const M = [16, 185, 129, 255];  // #10b981 verde medio
  const G = [52, 211, 153, 255];  // #34d399 verde chiaro
  const L = [110, 231, 183, 255]; // #6ee7b7 riflesso
  const P = [6, 78, 59, 255];     // #064e3b zampina
  const Y = [254, 243, 199, 255]; // #fef3c7 centro zampa
  const bg = opaqueBackground ? O : [0, 0, 0, 0];

  const pixels = Array.from({ length: 16 }, () => Array(16).fill(bg));
  const fillRect = (x, y, w, h, color) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (y + dy < 16 && x + dx < 16) {
          pixels[y + dy][x + dx] = color;
        }
      }
    }
  };

  fillRect(2, 0, 12, 16, O);
  fillRect(0, 2, 16, 12, O);
  fillRect(1, 1, 14, 14, M);
  fillRect(2, 2, 12, 12, G);
  fillRect(2, 2, 12, 2, L);

  fillRect(3, 5, 2, 2, P);
  fillRect(6, 4, 2, 2, P);
  fillRect(9, 4, 2, 2, P);
  fillRect(11, 6, 2, 2, P);

  fillRect(5, 8, 6, 4, P);
  fillRect(4, 9, 8, 2, P);
  fillRect(6, 9, 4, 2, Y);

  const rowBytes = 1 + size * 4;
  const raw = Buffer.alloc(size * rowBytes);
  const scale = size / 16;

  for (let y = 0; y < size; y++) {
    const gy = Math.min(15, Math.floor(y / scale));
    const rowOffset = y * rowBytes;
    raw[rowOffset] = 0;
    for (let x = 0; x < size; x++) {
      const gx = Math.min(15, Math.floor(x / scale));
      const rgba = pixels[gy][gx];
      const pxOffset = rowOffset + 1 + x * 4;
      raw[pxOffset] = rgba[0];
      raw[pxOffset + 1] = rgba[1];
      raw[pxOffset + 2] = rgba[2];
      raw[pxOffset + 3] = rgba[3];
    }
  }

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c;
  }
  const crc32 = (buf) => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function generatePwaIconsPlugin() {
  return {
    name: 'generate-pwa-icons',
    closeBundle() {
      const outDir = path.resolve('dist');
      if (!fs.existsSync(outDir)) return;
      fs.writeFileSync(path.join(outDir, 'icon-192.png'), makePng(192, false));
      fs.writeFileSync(path.join(outDir, 'icon-512.png'), makePng(512, false));
      fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), makePng(180, true));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), generatePwaIconsPlugin()],
  base: './',
});import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function makePng(size) {
  const grid = [
    '..DDDDDDDDDDDD..',
    '.DGGGGGGGGGGGGD.',
    'DDGLLLLLLLLLLGDD',
    'DDGLLLLLLLLLLGDD',
    'DDGGGGGGGGGGGGDD',
    'DDGGEEGGGGEEGGDD',
    'DDGGEEGGGGEEGGDD',
    'DDGGGGGGGGGGGGDD',
    'DDGGGGGGGGGGEEGD',
    'DDGGGGGGGGGGEEGD',
    'DDGGGEEEEEEGGGDD',
    'DDGGEEYYYYEEGGDD',
    'DDGGEEYYYYEEGGDD',
    'DDGGGEEEEEEGGGDD',
    '.DGGGGGGGGGGGGD.',
    '..DDDDDDDDDDDD..',
  ];
  const palette = {
    '.': [0, 0, 0, 0],
    'D': [6, 78, 59, 255],
    'G': [16, 185, 129, 255],
    'L': [110, 231, 183, 255],
    'E': [2, 44, 34, 255],
    'Y': [254, 243, 199, 255],
  };

  const rowBytes = 1 + size * 4;
  const raw = Buffer.alloc(size * rowBytes);
  const scale = size / 16;

  for (let y = 0; y < size; y++) {
    const gy = Math.floor(y / scale);
    const rowOffset = y * rowBytes;
    raw[rowOffset] = 0;
    for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / scale);
      const rgba = palette[grid[gy][gx]];
      const pxOffset = rowOffset + 1 + x * 4;
      raw[pxOffset] = rgba[0];
      raw[pxOffset + 1] = rgba[1];
      raw[pxOffset + 2] = rgba[2];
      raw[pxOffset + 3] = rgba[3];
    }
  }

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[n] = c;
  }
  const crc32 = (buf) => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function generatePwaIconsPlugin() {
  return {
    name: 'generate-pwa-icons',
    closeBundle() {
      const outDir = path.resolve('dist');
      if (!fs.existsSync(outDir)) return;
      fs.writeFileSync(path.join(outDir, 'icon-192.png'), makePng(192));
      fs.writeFileSync(path.join(outDir, 'icon-512.png'), makePng(512));
    },
  };
}

export default defineConfig({
  plugins: [react(), generatePwaIconsPlugin()],
  base: './',
});

/**
 * Zero-Dependency Offline ISO/IEC 18004 QR Code Generator (Byte mode, ECC Level L/M)
 * Used for offline tabletop QR Seed Sharing, Live Phone-to-Phone Match Pairing, and Army Roster QR codes.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SCTMG_QR = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const out = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ out[0];
      out.copyWithin(0, 1);
      out[ecLen - 1] = 0;
      for (let j = 0; j < ecLen; j++) {
        out[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return out;
  }

  // Version specs for ECC Level L (ISO/IEC 18004 Byte mode capacities up to Version 20 = 858 bytes)
  const VER_L = [
    null,
    { total: 26, ecPerBlock: 7, blocks: [[1, 19]] },
    { total: 44, ecPerBlock: 10, blocks: [[1, 34]] },
    { total: 70, ecPerBlock: 15, blocks: [[1, 55]] },
    { total: 100, ecPerBlock: 20, blocks: [[1, 80]] },
    { total: 134, ecPerBlock: 26, blocks: [[1, 108]] },
    { total: 172, ecPerBlock: 18, blocks: [[2, 68]] },
    { total: 196, ecPerBlock: 20, blocks: [[2, 78]] },
    { total: 242, ecPerBlock: 24, blocks: [[2, 97]] },
    { total: 292, ecPerBlock: 30, blocks: [[2, 116]] },
    { total: 346, ecPerBlock: 18, blocks: [[2, 68], [2, 69]] },
    { total: 404, ecPerBlock: 20, blocks: [[4, 81]] },
    { total: 466, ecPerBlock: 24, blocks: [[2, 92], [2, 93]] },
    { total: 532, ecPerBlock: 26, blocks: [[4, 107]] },
    { total: 581, ecPerBlock: 30, blocks: [[3, 115], [1, 116]] },
    { total: 655, ecPerBlock: 22, blocks: [[5, 87], [1, 88]] },
    { total: 733, ecPerBlock: 24, blocks: [[5, 98], [1, 99]] },
    { total: 815, ecPerBlock: 28, blocks: [[1, 107], [5, 108]] },
    { total: 901, ecPerBlock: 30, blocks: [[5, 120], [1, 121]] },
    { total: 991, ecPerBlock: 28, blocks: [[3, 113], [4, 114]] },
    { total: 1085, ecPerBlock: 28, blocks: [[3, 107], [5, 108]] },
  ];

  const MAX_BYTES = 858;

  const ALIGN_POS = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
    [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
    [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
  ];

  function exceedsCapacity(str) {
    return toUtf8Bytes(str).length > MAX_BYTES;
  }

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(String(str)));
    const out = [];
    for (let i = 0; i < str.length; i++) out.push(str.charCodeAt(i) & 0xff);
    return out;
  }

  function pickVersion(byteLen) {
    for (let v = 1; v < VER_L.length; v++) {
      const cap = VER_L[v].blocks.reduce((a, [cnt, dc]) => a + cnt * dc, 0);
      const overhead = v < 10 ? 2 : 3;
      if (byteLen + overhead <= cap) return v;
    }
    return VER_L.length - 1;
  }

  function buildCodewords(bytes, version) {
    const spec = VER_L[version];
    const dataCap = spec.blocks.reduce((a, [cnt, dc]) => a + cnt * dc, 0);
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(Math.min(bytes.length, dataCap - (version < 10 ? 2 : 3)), version < 10 ? 8 : 16);
    const maxBytes = Math.min(bytes.length, dataCap - (version < 10 ? 2 : 3));
    for (let i = 0; i < maxBytes; i++) pushBits(bytes[i], 8);
    for (let i = 0; i < 4 && bits.length < dataCap * 8; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataBytes.push(b);
    }
    let padToggle = 0;
    while (dataBytes.length < dataCap) {
      dataBytes.push(padToggle++ % 2 === 0 ? 0xec : 0x11);
    }

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [cnt, dc] of spec.blocks) {
      for (let i = 0; i < cnt; i++) {
        const slice = dataBytes.slice(offset, offset + dc);
        offset += dc;
        dataBlocks.push(slice);
        ecBlocks.push(Array.from(rsEncode(slice, spec.ecPerBlock)));
      }
    }

    const result = [];
    const maxDc = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDc; i++) {
      for (const blk of dataBlocks) if (i < blk.length) result.push(blk[i]);
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (const blk of ecBlocks) if (i < blk.length) result.push(blk[i]);
    }
    return result;
  }

  function makeMatrix(text) {
    const bytes = toUtf8Bytes(text);
    const ver = pickVersion(bytes.length);
    const size = 17 + ver * 4;
    const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setMod = (r, c, v, fn) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      mat[r][c] = v ? 1 : 0;
      if (fn) isFunc[r][c] = 1;
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r, c, dark, true);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setMod(6, i, i % 2 === 0, true);
      setMod(i, 6, i % 2 === 0, true);
    }

    // Alignment patterns
    const pos = ALIGN_POS[ver] || [];
    for (const r of pos) {
      for (const c of pos) {
        if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 9) || (r >= size - 9 && c <= 8)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setMod(r + dr, c + dc, dark, true);
          }
        }
      }
    }

    // Reserve format areas + dark module
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        isFunc[8][i] = 1;
        isFunc[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      isFunc[8][size - 1 - i] = 1;
      isFunc[size - 1 - i][8] = 1;
    }
    setMod(size - 8, 8, true, true);

    // Version info for ver >= 7
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const bits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = (bits >>> i) & 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setMod(a, b, bit, true);
        setMod(b, a, bit, true);
      }
    }

    // Place data bits (mask 0: (r + c) % 2 === 0)
    const codewords = buildCodewords(bytes, ver);
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      const upward = ((size - 1 - col) % 4) === 0;
      for (let step = 0; step < size; step++) {
        const r = upward ? (size - 1 - step) : step;
        for (let dc = 0; dc < 2; dc++) {
          const c = col - dc;
          if (isFunc[r][c]) continue;
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          if ((r + c) % 2 === 0) bit ^= 1;
          mat[r][c] = bit;
        }
      }
    }

    // Write format info (ECC L = 01, Mask 0 = 000 -> 5-bit data 01000 -> BCH 0x77C4)
    const fmt = 0x77c4;
    for (let i = 0; i <= 5; i++) setMod(8, i, (fmt >>> (14 - i)) & 1, true);
    setMod(8, 7, (fmt >>> 8) & 1, true);
    setMod(8, 8, (fmt >>> 7) & 1, true);
    setMod(7, 8, (fmt >>> 6) & 1, true);
    for (let i = 0; i < 6; i++) setMod(5 - i, 8, (fmt >>> (5 - i)) & 1, true);
    for (let i = 0; i < 8; i++) setMod(8, size - 1 - i, (fmt >>> i) & 1, true);
    for (let i = 0; i < 7; i++) setMod(size - 1 - i, 8, (fmt >>> (14 - i)) & 1, true);

    return { version: ver, size, matrix: mat, truncated: bytes.length > MAX_BYTES };
  }

  function renderSvg(text, pxSize) {
    const qr = makeMatrix(text);
    const quiet = 4;
    const dim = qr.size + quiet * 2;
    const sz = pxSize || 200;
    const rects = [];
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.matrix[r][c] === 1) {
          rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`);
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${sz}" height="${sz}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><g fill="#0b1120">${rects.join('')}</g></svg>`;
  }

  return { MAX_BYTES, exceedsCapacity, makeMatrix, renderSvg };
}));

/**
 * Pure TypeScript ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction M, Versions 1-10).
 * Hỗ trợ mã hóa trực tiếp URL PolygonScan (~99 ký tự) thành mã QR SVG sắc nét không cần thư viện ngoài.
 */

interface VersionSpec {
  version: number;
  size: number;
  ecPerBlock: number;
  blocks: ReadonlyArray<readonly [count: number, dataCodewords: number]>;
  alignment: readonly number[];
}

const VERSIONS_M: readonly VersionSpec[] = [
  { version: 1, size: 21, ecPerBlock: 10, blocks: [[1, 16]], alignment: [] },
  { version: 2, size: 25, ecPerBlock: 16, blocks: [[1, 28]], alignment: [6, 18] },
  { version: 3, size: 29, ecPerBlock: 26, blocks: [[1, 44]], alignment: [6, 22] },
  { version: 4, size: 33, ecPerBlock: 18, blocks: [[2, 32]], alignment: [6, 26] },
  { version: 5, size: 37, ecPerBlock: 24, blocks: [[2, 43]], alignment: [6, 30] },
  { version: 6, size: 41, ecPerBlock: 16, blocks: [[4, 27]], alignment: [6, 34] },
  { version: 7, size: 45, ecPerBlock: 18, blocks: [[4, 31]], alignment: [6, 22, 38] },
  { version: 8, size: 49, ecPerBlock: 22, blocks: [[2, 38], [2, 39]], alignment: [6, 24, 42] },
  { version: 9, size: 53, ecPerBlock: 22, blocks: [[3, 36], [2, 37]], alignment: [6, 26, 46] },
  { version: 10, size: 57, ecPerBlock: 26, blocks: [[4, 43], [1, 44]], alignment: [6, 28, 50] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const work = new Uint8Array(data.length + ecCount);
  work.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const factor = work[i];
    if (factor === 0) continue;
    for (let j = 0; j < gen.length; j++) {
      work[i + j] ^= gfMul(gen[j], factor);
    }
  }
  return work.slice(data.length);
}

function pushBits(target: number[], value: number, bitCount: number) {
  for (let i = bitCount - 1; i >= 0; i--) {
    target.push((value >>> i) & 1);
  }
}

function selectVersion(byteLength: number): VersionSpec {
  for (const spec of VERSIONS_M) {
    const totalData = spec.blocks.reduce((sum, [count, size]) => sum + count * size, 0);
    const countBits = spec.version >= 10 ? 16 : 8;
    const capacityBits = totalData * 8;
    const neededBits = 4 + countBits + byteLength * 8;
    if (neededBits <= capacityBits) return spec;
  }
  throw new Error("Nội dung vượt quá dung lượng QR tối đa (213 bytes).");
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const totalData = spec.blocks.reduce((sum, [count, size]) => sum + count * size, 0);
  const bits: number[] = [];
  const countBits = spec.version >= 10 ? 16 : 8;

  pushBits(bits, 0b0100, 4); // Byte mode
  pushBits(bits, bytes.length, countBits);
  for (const byte of bytes) pushBits(bits, byte, 8);

  const terminatorLen = Math.min(4, totalData * 8 - bits.length);
  pushBits(bits, 0, terminatorLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
    codewords[i] = val;
  }
  const pads = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < totalData; i++, p++) {
    codewords[i] = pads[p % 2];
  }
  return codewords;
}

function interleaveBlocks(data: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const [count, size] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const slice = data.slice(offset, offset + size);
      dataBlocks.push(slice);
      ecBlocks.push(rsComputeEc(slice, spec.ecPerBlock));
      offset += size;
    }
  }
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  const result: number[] = [];
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) if (i < block.length) result.push(block[i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const block of ecBlocks) result.push(block[i]);
  }
  return new Uint8Array(result);
}

function bchFormatInfo(mask: number): number {
  const data = (0b00 << 3) | mask; // EC Level M = 00
  let rem = data << 10;
  for (let bit = 14; bit >= 10; bit--) {
    if ((rem >>> bit) & 1) rem ^= 0x537 << (bit - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersionInfo(version: number): number {
  let rem = version << 12;
  for (let bit = 17; bit >= 12; bit--) {
    if ((rem >>> bit) & 1) rem ^= 0x1f25 << (bit - 12);
  }
  return (version << 12) | rem;
}

function buildFunctionGrid(spec: VersionSpec) {
  const { size } = spec;
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFixed = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r][c] = dark;
    reserved[r][c] = true;
  };

  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const onInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFixed(top + dr, left + dc, inBox && (onOuter || onInner));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }
  setFixed(4 * spec.version + 9, 8, true);

  // Reserve format info strips
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    if (i < 7) reserved[size - 1 - i][8] = true;
  }

  // Alignment patterns
  const centers = spec.alignment;
  for (const r0 of centers) {
    for (const c0 of centers) {
      const overlapsFinder =
        (r0 < 9 && c0 < 9) || (r0 < 9 && c0 > size - 10) || (r0 > size - 10 && c0 < 9);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFixed(r0 + dr, c0 + dc, dark);
        }
      }
    }
  }

  // Version info (V7+)
  if (spec.version >= 7) {
    const bits = bchVersionInfo(spec.version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFixed(a, b, dark);
      setFixed(b, a, dark);
    }
  }

  return { grid, reserved };
}

function applyDataAndMask(
  baseGrid: boolean[][],
  reserved: boolean[][],
  stream: Uint8Array,
  maskId: number,
): boolean[][] {
  const size = baseGrid.length;
  const out = baseGrid.map((row) => [...row]);
  const totalBits = stream.length * 8;
  let bitIdx = 0;
  let goingUp = true;

  const maskBit = (r: number, c: number) => {
    switch (maskId) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = goingUp ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (reserved[r][c]) continue;
        const raw = bitIdx < totalBits ? ((stream[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1) === 1 : false;
        bitIdx++;
        out[r][c] = raw !== maskBit(r, c);
      }
    }
    goingUp = !goingUp;
  }

  const fmt = bchFormatInfo(maskId);
  for (let i = 0; i < 15; i++) {
    const dark = ((fmt >>> i) & 1) === 1;
    if (i < 6) out[i][8] = dark;
    else if (i < 8) out[i + 1][8] = dark;
    else out[8][14 - i] = dark;

    if (i < 8) out[8][size - 1 - i] = dark;
    else out[size - 15 + i][8] = dark;
  }
  return out;
}

function scoreMask(m: boolean[][]): number {
  const n = m.length;
  let penalty = 0;

  // N1: 5+ consecutive same-color modules in row or column
  for (let i = 0; i < n; i++) {
    let runRow = 1;
    let runCol = 1;
    for (let j = 1; j < n; j++) {
      if (m[i][j] === m[i][j - 1]) runRow++;
      else {
        if (runRow >= 5) penalty += 3 + (runRow - 5);
        runRow = 1;
      }
      if (m[j][i] === m[j - 1][i]) runCol++;
      else {
        if (runCol >= 5) penalty += 3 + (runCol - 5);
        runCol = 1;
      }
    }
    if (runRow >= 5) penalty += 3 + (runRow - 5);
    if (runCol >= 5) penalty += 3 + (runCol - 5);
  }

  // N2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) penalty += 3;
    }
  }

  // N4: dark ratio deviation from 50%
  let dark = 0;
  for (const row of m) for (const cell of row) if (cell) dark++;
  const pct = (dark * 100) / (n * n);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export interface QrMatrix {
  version: number;
  size: number;
  modules: boolean[][];
}

/** Mã hóa chuỗi UTF-8 thành ma trận QR chuẩn ISO/IEC 18004 (EC Level M). */
export function encodeQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const spec = selectVersion(bytes.length);
  const dataCodewords = encodeDataCodewords(bytes, spec);
  const interleaved = interleaveBlocks(dataCodewords, spec);
  const { grid, reserved } = buildFunctionGrid(spec);

  let bestMask = grid;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyDataAndMask(grid, reserved, interleaved, mask);
    const score = scoreMask(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMask = candidate;
    }
  }

  return { version: spec.version, size: spec.size, modules: bestMask };
}

/** Tạo SVG path string cho các ô đen của ma trận QR (dùng chung viewBox). */
export function buildQrSvgPath(matrix: QrMatrix, quietZone = 2): { viewBoxSize: number; path: string } {
  const viewBoxSize = matrix.size + quietZone * 2;
  const parts: string[] = [];
  for (let r = 0; r < matrix.size; r++) {
    for (let c = 0; c < matrix.size; c++) {
      if (matrix.modules[r][c]) {
        parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
      }
    }
  }
  return { viewBoxSize, path: parts.join("") };
}

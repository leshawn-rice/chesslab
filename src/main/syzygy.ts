// SPDX-FileCopyrightText: 2013-2018 Ronald de Man, 2015 basil00, 2016-2025 Jon Dart
// SPDX-License-Identifier: MIT
//
// Reads Syzygy endgame tablebases. A translation of the parts of Fathom that ChessLab needs, for up to 5 pieces:
// src/tbprobe.c of https://github.com/jdart1/Fathom. The license text is in LICENSES/MIT.txt.
import type { BareBoard } from './bare-board.ts'

const TB_PIECES = 5
const MAGIC = { wdl: 0x5d23e871, dtz: 0xa50c66d7 }
export type TableType = keyof typeof MAGIC
const PIECE_CHARS = ' PNBRQK'

const TRIANGLE = [
  6, 0, 1, 2, 2, 1, 0, 6, 0, 7, 3, 4, 4, 3, 7, 0,
  1, 3, 8, 5, 5, 8, 3, 1, 2, 4, 5, 9, 9, 5, 4, 2,
  2, 4, 5, 9, 9, 5, 4, 2, 1, 3, 8, 5, 5, 8, 3, 1,
  0, 7, 3, 4, 4, 3, 7, 0, 6, 0, 1, 2, 2, 1, 0, 6
]
const LOWER = [
  28, 0, 1, 2, 3, 4, 5, 6, 0, 29, 7, 8, 9, 10, 11, 12,
  1, 7, 30, 13, 14, 15, 16, 17, 2, 8, 13, 31, 18, 19, 20, 21,
  3, 9, 14, 18, 32, 22, 23, 24, 4, 10, 15, 19, 22, 33, 25, 26,
  5, 11, 16, 20, 23, 25, 34, 27, 6, 12, 17, 21, 24, 26, 27, 35
]
const DIAG = [
  0, 0, 0, 0, 0, 0, 0, 8, 0, 1, 0, 0, 0, 0, 9, 0,
  0, 0, 2, 0, 0, 10, 0, 0, 0, 0, 0, 3, 11, 0, 0, 0,
  0, 0, 0, 12, 4, 0, 0, 0, 0, 0, 13, 0, 0, 5, 0, 0,
  0, 14, 0, 0, 0, 0, 6, 0, 15, 0, 0, 0, 0, 0, 0, 7
]
const FLAP = [
  0, 0, 0, 0, 0, 0, 0, 0, 0, 6, 12, 18, 18, 12, 6, 0,
  1, 7, 13, 19, 19, 13, 7, 1, 2, 8, 14, 20, 20, 14, 8, 2,
  3, 9, 15, 21, 21, 15, 9, 3, 4, 10, 16, 22, 22, 16, 10, 4,
  5, 11, 17, 23, 23, 17, 11, 5, 0, 0, 0, 0, 0, 0, 0, 0
]
const PAWN_TWIST = [
  0, 0, 0, 0, 0, 0, 0, 0, 47, 35, 23, 11, 10, 22, 34, 46,
  45, 33, 21, 9, 8, 20, 32, 44, 43, 31, 19, 7, 6, 18, 30, 42,
  41, 29, 17, 5, 4, 16, 28, 40, 39, 27, 15, 3, 2, 14, 26, 38,
  37, 25, 13, 1, 0, 12, 24, 36, 0, 0, 0, 0, 0, 0, 0, 0
]
const KK_IDX = [
  -1, -1, -1, 0, 1, 2, 3, 4, -1, -1, -1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
  26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57,
  58, -1, -1, -1, 59, 60, 61, 62, 63, -1, -1, -1, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83,
  84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115,
  116, 117, -1, -1, -1, 118, 119, 120, 121, 122, -1, -1, -1, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141,
  142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172, 173,
  174, -1, -1, -1, 175, 176, 177, 178, 179, -1, -1, -1, 180, 181, 182, 183, 184, -1, -1, -1, 185, 186, 187, 188, 189, 190, 191, 192, 193, 194, 195, 196,
  197, 198, 199, 200, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228,
  229, 230, -1, -1, -1, 231, 232, 233, 234, 235, -1, -1, -1, 236, 237, 238, 239, 240, -1, -1, -1, 241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251,
  252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 262, 263, 264, 265, 266, 267, 268, 269, 270, 271, 272, 273, 274, 275, 276, 277, 278, 279, 280, 281, 282, 283,
  284, 285, 286, 287, 288, 289, 290, 291, 292, 293, -1, -1, -1, 294, 295, 296, 297, 298, -1, -1, -1, 299, 300, 301, 302, 303, -1, -1, -1, 304, 305, 306,
  307, 308, 309, 310, 311, 312, 313, 314, 315, 316, 317, 318, 319, 320, 321, 322, 323, 324, 325, 326, 327, 328, 329, 330, 331, 332, 333, 334, 335, 336, 337, 338,
  -1, -1, 339, 340, 341, 342, 343, 344, -1, -1, 345, 346, 347, 348, 349, 350, -1, -1, 441, 351, 352, 353, 354, 355, -1, -1, -1, 442, 356, 357, 358, 359,
  -1, -1, -1, -1, 443, 360, 361, 362, -1, -1, -1, -1, -1, 444, 363, 364, -1, -1, -1, -1, -1, -1, 445, 365, -1, -1, -1, -1, -1, -1, -1, 446,
  -1, -1, -1, 366, 367, 368, 369, 370, -1, -1, -1, 371, 372, 373, 374, 375, -1, -1, -1, 376, 377, 378, 379, 380, -1, -1, -1, 447, 381, 382, 383, 384,
  -1, -1, -1, -1, 448, 385, 386, 387, -1, -1, -1, -1, -1, 449, 388, 389, -1, -1, -1, -1, -1, -1, 450, 390, -1, -1, -1, -1, -1, -1, -1, 451,
  452, 391, 392, 393, 394, 395, 396, 397, -1, -1, -1, -1, 398, 399, 400, 401, -1, -1, -1, -1, 402, 403, 404, 405, -1, -1, -1, -1, 406, 407, 408, 409,
  -1, -1, -1, -1, 453, 410, 411, 412, -1, -1, -1, -1, -1, 454, 413, 414, -1, -1, -1, -1, -1, -1, 455, 415, -1, -1, -1, -1, -1, -1, -1, 456,
  457, 416, 417, 418, 419, 420, 421, 422, -1, 458, 423, 424, 425, 426, 427, 428, -1, -1, -1, -1, -1, 429, 430, 431, -1, -1, -1, -1, -1, 432, 433, 434,
  -1, -1, -1, -1, -1, 435, 436, 437, -1, -1, -1, -1, -1, 459, 438, 439, -1, -1, -1, -1, -1, -1, 460, 440, -1, -1, -1, -1, -1, -1, -1, 461
]
const offDiag = (s: number) => Math.sign((s >> 3) - (s & 7))
const flipDiag = (s: number) => ((s & 7) << 3) | (s >> 3)
const FILE_TO_FILE = [0, 1, 2, 3, 3, 2, 1, 0]
const WDL_TO_MAP = [1, 3, 0, 2, 0]
const PA_FLAGS = [8, 0, 0, 0, 4]
const WDL_TO_DTZ = [-1, -101, 0, 101, 1]

/** BINOMIAL[k][n]: ways to choose k of n. */
const BINOMIAL: number[][] = []
const PAWN_IDX: number[][] = [], PAWN_FACTOR_FILE: number[][] = []
for (let i = 0; i < 6; i++) {
  BINOMIAL.push(Array.from({ length: 64 }, (_, j) => {
    let f = 1, l = 1
    for (let k = 0; k < i; k++) { f *= j - k; l *= k + 1 }
    return f / l
  }))
  PAWN_IDX.push([]); PAWN_FACTOR_FILE.push([])
  let s = 0
  for (let j = 0; j < 24; j++) {
    PAWN_IDX[i][j] = s
    s += BINOMIAL[i][PAWN_TWIST[(1 + (j % 6)) * 8 + Math.floor(j / 6)]]
    if ((j + 1) % 6 === 0) { PAWN_FACTOR_FILE[i][Math.floor(j / 6)] = s; s = 0 }
  }
}

interface PairsData {
  indexTable: number; sizeTable: number; data: number; offset: number; symPat: number
  symLen: Uint8Array; blockSize: number; idxBits: number; minLen: number; constValue: number; base: bigint[]
}
interface EncInfo { precomp: PairsData | null; factor: number[]; pieces: number[]; norm: number[]; flags: number; mapIdx: number[] }

/** Number of placements of k like pieces on n squares. */
function subfactor(k: number, n: number): number {
  let f = n, l = 1
  for (let i = 1; i < k; i++) { f *= n - i; l *= i + 1 }
  return f / l
}

/** One tablebase file. */
class TableFile {
  private readonly num: number
  private readonly hasPawns: boolean
  private readonly symmetric: boolean
  private readonly kkEnc: boolean
  private readonly pawns: [number, number]
  /** By leading pawn file, then by side to move. */
  private readonly ei: EncInfo[][] = []
  private map = 0
  /** Where reading has got to while the file is opened. */
  private at = 5

  private readonly d: Buffer
  private readonly name: string
  private readonly type: TableType
  constructor(d: Buffer, name: string, type: TableType) {
    this.d = d; this.name = name; this.type = type
    if (d.length % 64 !== 16 || d.readUInt32LE(0) !== MAGIC[type]) throw new Error(`${name} is not a complete tablebase file.`)
    const pcs = new Array<number>(16).fill(0)
    name.split('v').forEach((part, color) => { for (const c of part) pcs[PIECE_CHARS.indexOf(c) + 8 * color]++ })
    this.num = name.length - 1
    this.symmetric = name.split('v')[0] === name.split('v')[1]
    this.hasPawns = pcs[1] + pcs[9] > 0
    this.kkEnc = pcs.filter((n) => n === 1).length === 2
    this.pawns = pcs[9] && (!pcs[1] || pcs[1] > pcs[9]) ? [pcs[9], pcs[1]] : [pcs[1], pcs[9]]
    this.initTable()
  }

  private initTable(): void {
    const { d } = this, dtz = this.type === 'dtz'
    const split = !dtz && (d[4] & 1) === 1
    const num = this.hasPawns ? 4 : 1
    const sizes: number[][] = []
    for (let t = 0; t < num; t++) {
      const sides = split ? [0, 4] : [0]
      const infos = sides.map((shift) => this.initEncInfo(shift, t))
      this.ei.push(infos.map((x) => x.ei))
      sizes.push(infos.map((x) => x.size))
      this.at += this.num + 1 + +(this.pawns[1] > 0)
    }
    this.at += this.at & 1
    const list: { p: PairsData; size: [number, number, number] }[] = []
    for (let t = 0; t < num; t++) this.ei[t].forEach((ei, s) => {
      const made = this.setupPairs(sizes[t][s])
      ei.precomp = made.p
      ei.flags = made.flags
      list.push(made)
    })
    if (dtz) {
      this.map = this.at
      for (const [ei] of this.ei) {
        if (!(ei.flags & 2)) continue
        if (!(ei.flags & 16)) for (let i = 0; i < 4; i++) { ei.mapIdx[i] = this.at + 1 - this.map; this.at += 1 + d[this.at] }
        else {
          this.at += this.at & 1
          for (let i = 0; i < 4; i++) { ei.mapIdx[i] = (this.at - this.map) / 2 + 1; this.at += 2 + 2 * d.readUInt16LE(this.at) }
        }
      }
      this.at += this.at & 1
    }
    for (const { p, size } of list) { p.indexTable = this.at; this.at += size[0] }
    for (const { p, size } of list) { p.sizeTable = this.at; this.at += size[1] }
    for (const { p, size } of list) { this.at = (this.at + 0x3f) & ~0x3f; p.data = this.at; this.at += size[2] }
  }

  private initEncInfo(shift: number, t: number): { ei: EncInfo; size: number } {
    const tb = this.at, { d, num } = this, morePawns = this.pawns[1] > 0
    const nibble = (i: number) => (d[tb + i] >> shift) & 0x0f
    const pieces = Array.from({ length: num }, (_, i) => nibble(i + 1 + +morePawns))
    const norm = new Array<number>(num).fill(0), factor = new Array<number>(TB_PIECES).fill(0)
    const order = nibble(0), order2 = morePawns ? nibble(1) : 0x0f
    let k = (norm[0] = this.hasPawns ? this.pawns[0] : this.kkEnc ? 2 : 3)
    if (morePawns) { norm[k] = this.pawns[1]; k += norm[k] }
    for (let i = k; i < num; i += norm[i]) for (let j = i; j < num && pieces[j] === pieces[i]; j++) norm[i]++
    let n = 64 - k, f = 1
    for (let i = 0; k < num || i === order || i === order2; i++) {
      if (i === order) {
        factor[0] = f
        f *= this.hasPawns ? PAWN_FACTOR_FILE[norm[0] - 1][t] : this.kkEnc ? 462 : 31332
      } else if (i === order2) {
        factor[norm[0]] = f
        f *= subfactor(norm[norm[0]], 48 - norm[0])
      } else {
        factor[k] = f
        f *= subfactor(norm[k], n)
        n -= norm[k]
        k += norm[k]
      }
    }
    return { ei: { precomp: null, factor, pieces, norm, flags: 0, mapIdx: [] }, size: f }
  }

  /** The two symbols that a symbol stands for. */
  private halves(symPat: number, s: number): [number, number] {
    const w = symPat + 3 * s, { d } = this
    return [((d[w + 1] & 0xf) << 8) | d[w], (d[w + 2] << 4) | (d[w + 1] >> 4)]
  }

  private setupPairs(tbSize: number): { p: PairsData; size: [number, number, number]; flags: number } {
    const { d } = this, data = this.at, flags = d[data]
    const p: PairsData = { indexTable: 0, sizeTable: 0, data: 0, offset: 0, symPat: 0, symLen: new Uint8Array(0), blockSize: 0, idxBits: 0, minLen: 0, constValue: 0, base: [] }
    if (flags & 0x80) {
      p.constValue = this.type === 'wdl' ? d[data + 1] : 0
      this.at += 2
      return { p, size: [0, 0, 0], flags }
    }
    p.blockSize = d[data + 1]
    p.idxBits = d[data + 2]
    const realNumBlocks = d.readUInt32LE(data + 4), numBlocks = realNumBlocks + d[data + 3]
    p.minLen = d[data + 9]
    const h = d[data + 8] - p.minLen + 1, numSyms = d.readUInt16LE(data + 10 + 2 * h)
    p.symPat = data + 12 + 2 * h
    this.at = p.symPat + 3 * numSyms + (numSyms & 1)
    p.symLen = new Uint8Array(numSyms)
    const known = new Uint8Array(numSyms)
    const calcSymLen = (s: number) => {
      const [s1, s2] = this.halves(p.symPat, s)
      if (s2 !== 0x0fff) {
        if (!known[s1]) calcSymLen(s1)
        if (!known[s2]) calcSymLen(s2)
        p.symLen[s] = p.symLen[s1] + p.symLen[s2] + 1
      }
      known[s] = 1
    }
    for (let s = 0; s < numSyms; s++) if (!known[s]) calcSymLen(s)
    const offset = (i: number) => d.readUInt16LE(data + 10 + 2 * i)
    const base = new Array<number>(h).fill(0)
    for (let i = h - 2; i >= 0; i--) base[i] = (base[i + 1] + offset(i) - offset(i + 1)) >> 1
    p.base = base.map((b, i) => BigInt(b) << BigInt(64 - p.minLen - i))
    p.offset = data + 10
    return { p, size: [6 * Math.ceil(tbSize / (1 << p.idxBits)), 2 * numBlocks, realNumBlocks * (1 << p.blockSize)], flags }
  }

  /** Sorts the squares from k to t, and numbers that set among the squares still free. */
  private numberGroup(p: number[], k: number, t: number, skipped: number): number {
    const group = p.slice(k, t).sort((a, b) => a - b)
    let s = 0
    group.forEach((sq, i) => {
      p[k + i] = sq
      let skips = skipped
      for (let j = 0; j < k; j++) if (sq > p[j]) skips++
      s += BINOMIAL[i + 1][sq - skips]
    })
    return s
  }

  private encode(p: number[], ei: EncInfo): number {
    const n = this.num
    let idx: number, k: number
    if (p[0] & 0x04) for (let i = 0; i < n; i++) p[i] ^= 0x07
    if (!this.hasPawns) {
      if (p[0] & 0x20) for (let i = 0; i < n; i++) p[i] ^= 0x38
      for (let i = 0; i < n; i++) {
        if (!offDiag(p[i])) continue
        if (offDiag(p[i]) > 0 && i < (this.kkEnc ? 2 : 3)) for (let j = 0; j < n; j++) p[j] = flipDiag(p[j])
        break
      }
      if (this.kkEnc) { idx = KK_IDX[TRIANGLE[p[0]] * 64 + p[1]]; k = 2 }
      else {
        const s1 = +(p[1] > p[0]), s2 = +(p[2] > p[0]) + +(p[2] > p[1])
        if (offDiag(p[0])) idx = TRIANGLE[p[0]] * 63 * 62 + (p[1] - s1) * 62 + (p[2] - s2)
        else if (offDiag(p[1])) idx = 6 * 63 * 62 + DIAG[p[0]] * 28 * 62 + LOWER[p[1]] * 62 + p[2] - s2
        else if (offDiag(p[2])) idx = 6 * 63 * 62 + 4 * 28 * 62 + DIAG[p[0]] * 7 * 28 + (DIAG[p[1]] - s1) * 28 + LOWER[p[2]]
        else idx = 6 * 63 * 62 + 4 * 28 * 62 + 4 * 7 * 28 + DIAG[p[0]] * 7 * 6 + (DIAG[p[1]] - s1) * 6 + (DIAG[p[2]] - s2)
        k = 3
      }
      idx *= ei.factor[0]
    } else {
      k = this.pawns[0]
      p.slice(1, k).sort((a, b) => PAWN_TWIST[b] - PAWN_TWIST[a]).forEach((s, i) => { p[i + 1] = s })
      idx = PAWN_IDX[k - 1][FLAP[p[0]]]
      for (let i = 1; i < k; i++) idx += BINOMIAL[k - i][PAWN_TWIST[p[i]]]
      idx *= ei.factor[0]
      if (this.pawns[1]) {
        const t = k + this.pawns[1]
        idx += this.numberGroup(p, k, t, 8) * ei.factor[k]
        k = t
      }
    }
    while (k < n) {
      const t = k + ei.norm[k]
      idx += this.numberGroup(p, k, t, 0) * ei.factor[k]
      k = t
    }
    return idx
  }

  /** Where the value of a position stands in the file, or -1 when the whole part has one value. */
  private decompress(p: PairsData, idx: number): number {
    const { d } = this
    if (!p.idxBits) return -1
    const span = 1 << p.idxBits, main = p.indexTable + 6 * Math.floor(idx / span)
    let block = d.readUInt32LE(main), lit = (idx % span) - span / 2 + d.readUInt16LE(main + 4)
    const sizeOf = (b: number) => d.readUInt16LE(p.sizeTable + 2 * b)
    while (lit < 0) lit += sizeOf(--block) + 1
    while (lit > sizeOf(block)) lit -= sizeOf(block++) + 1
    let ptr = p.data + block * (1 << p.blockSize)
    let code = d.readBigUInt64BE(ptr), bitCnt = 0, sym: number
    ptr += 8
    for (;;) {
      let l = 0
      while (code < p.base[l]) l++
      const len = l + p.minLen
      sym = d.readUInt16LE(p.offset + 2 * l) + Number((code - p.base[l]) >> BigInt(64 - len))
      if (lit < p.symLen[sym] + 1) break
      lit -= p.symLen[sym] + 1
      code = BigInt.asUintN(64, code << BigInt(len))
      bitCnt += len
      if (bitCnt >= 32) {
        bitCnt -= 32
        code |= BigInt(d.readUInt32BE(ptr)) << BigInt(bitCnt)
        ptr += 4
      }
    }
    while (p.symLen[sym]) {
      const [s1, s2] = this.halves(p.symPat, sym)
      if (lit < p.symLen[s1] + 1) sym = s1
      else { lit -= p.symLen[s1] + 1; sym = s2 }
    }
    return p.symPat + 3 * sym
  }

  /** The stored value, or null when the file holds only the other side to move. `wdl` is needed to read a DTZ file. */
  probe(pos: BareBoard, wdl: number): number | null {
    const { d } = this, white = pos.turn === 0
    const flip = this.symmetric ? !white : signature(pos, 0) !== this.name
    const bside = this.symmetric ? 0 : +(white === flip)
    const mirror = flip && this.hasPawns ? 0x38 : 0
    const fill = (pieces: number[], p: number[]) => { for (const s of pos.squares(pieces[p.length] ^ (flip ? 8 : 0))) p.push(s ^ mirror) }
    const p: number[] = []
    let t = 0
    if (this.hasPawns) {
      fill(this.ei[0][0].pieces, p)
      for (let i = 1; i < this.pawns[0]; i++) if (FLAP[p[0]] > FLAP[p[i]]) [p[0], p[i]] = [p[i], p[0]]
      t = FILE_TO_FILE[p[0] & 7]
    }
    const dtz = this.type === 'dtz', ei = this.ei[t][dtz ? 0 : bside]
    if (dtz && (ei.flags & 1) !== bside && !this.symmetric) return null
    while (p.length < this.num) fill(ei.pieces, p)
    const w = this.decompress(ei.precomp!, this.encode(p, ei))
    if (!dtz) return (w < 0 ? ei.precomp!.constValue : d[w]) - 2
    let v = w < 0 ? 0 : d[w] + ((d[w + 1] & 0x0f) << 8)
    if (ei.flags & 2) {
      const i = ei.mapIdx[WDL_TO_MAP[wdl + 2]] + v
      v = ei.flags & 16 ? d.readUInt16LE(this.map + 2 * i) : d[this.map + i]
    }
    return !(ei.flags & PA_FLAGS[wdl + 2]) || wdl & 1 ? v * 2 : v
  }
}

/** The pieces of a position as a file name, such as KRPvKR, with one color first. */
function signature(pos: BareBoard, first: 0 | 8): string {
  return [first, first ^ 8].map((color) => [6, 5, 4, 3, 2, 1].map((t) => PIECE_CHARS[t].repeat(pos.squares(t + color).length)).join('')).join('v')
}

/** The file that would answer is not there. */
export class MissingTable extends Error {}

/** Answers questions about positions, given a way to read files such as "KRvKP.rtbw". */
export class Syzygy {
  private readonly open = new Map<string, TableFile>()
  private readonly read: (file: string) => Buffer | null
  constructor(read: (file: string) => Buffer | null) { this.read = read }

  private table(pos: BareBoard, type: TableType): TableFile {
    for (const name of [signature(pos, 0), signature(pos, 8)]) {
      const file = `${name}.${type === 'wdl' ? 'rtbw' : 'rtbz'}`
      let t = this.open.get(file)
      if (!t) {
        const data = this.read(file)
        if (!data) continue
        t = new TableFile(data, name, type)
      }
      // Files can be large, so only the ones used last stay in memory.
      this.open.delete(file)
      this.open.set(file, t)
      if (this.open.size > 24) this.open.delete(this.open.keys().next().value!)
      return t
    }
    throw new MissingTable(signature(pos, 0))
  }
  private wdlTable = (pos: BareBoard) => (pos.count === 2 ? 0 : this.table(pos, 'wdl').probe(pos, 0)!)

  /** Not for positions with an en passant capture. */
  private probeAb(pos: BareBoard, alpha: number, beta: number): number {
    for (const m of pos.moves()) {
      if (!m.captures) continue
      const v = -this.probeAb(pos.play(m), -beta, -alpha)
      if (v > alpha) { if (v >= beta) return v; alpha = v }
    }
    return Math.max(alpha, this.wdlTable(pos))
  }

  /** The result, and whether a capture that wins, or en passant as the only best move, settles it. */
  private probeBoth(pos: BareBoard): { wdl: number; settled: boolean } {
    let bestCap = -3, bestEp = -3
    for (const m of pos.moves()) {
      if (!m.captures) continue
      const v = -this.probeAb(pos.play(m), -2, -bestCap)
      if (v <= bestCap) continue
      if (v === 2) return { wdl: 2, settled: true }
      if (!m.ep) bestCap = v
      else if (v > bestEp) bestEp = v
    }
    const v = this.wdlTable(pos)
    if (bestEp > bestCap) {
      if (bestEp > v) return { wdl: bestEp, settled: true }
      bestCap = bestEp
    }
    if (bestCap >= v) return { wdl: bestCap, settled: bestCap > 0 }
    // Without the en passant capture this would be stalemate, so the capture has to be played.
    if (bestEp > -3 && v === 0 && pos.moves().every((m) => m.ep) && !pos.check(pos.turn)) return { wdl: bestEp, settled: true }
    return { wdl: v, settled: false }
  }

  /** 2 is a win for the side to move, 1 a win that the 50-move rule turns into a draw, 0 a draw, -1 and -2 the same for losses. */
  wdl(pos: BareBoard): number { return this.probeBoth(pos).wdl + 0 }

  /** Half-moves until a capture or pawn move with best play: positive when winning, over 100 when the 50-move rule saves the loser. Can be off by one. */
  dtz(pos: BareBoard): number {
    const { wdl, settled } = this.probeBoth(pos)
    if (wdl === 0) return 0
    if (settled) return WDL_TO_DTZ[wdl + 2]
    if (wdl > 0) for (const m of pos.moves()) if (m.pawn && !m.captures && -this.wdl(pos.play(m)) === wdl) return WDL_TO_DTZ[wdl + 2]
    const dtz = pos.count === 2 ? null : this.table(pos, 'dtz').probe(pos, wdl)
    if (dtz !== null) return WDL_TO_DTZ[wdl + 2] + (wdl > 0 ? dtz : -dtz)
    // The file has only the other side to move, so look one move ahead.
    let best = wdl > 0 ? Infinity : WDL_TO_DTZ[wdl + 2]
    for (const m of pos.moves()) {
      if (m.captures || m.pawn) continue
      const next = pos.play(m), v = -this.dtz(next)
      if (v === 1 && next.isMate()) best = 1
      else if (wdl > 0) { if (v > 0 && v + 1 < best) best = v + 1 }
      else if (v - 1 < best) best = v - 1
    }
    return best
  }
}

/*
 * 分享链接照妖镜 · MD5（只处理短 ASCII 串）
 * - md5Words / md5Hex / hexToWords / wordsToHex：普通哈希
 * - scanRange：固定位数数字串的穷举扫描（B 站 vd_source 本机反查用，原地递增，不分配字符串）
 * 零依赖，纯 Node。
 */
'use strict';

  const S = new Int32Array([
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ]);

  const K = new Int32Array(64);
  for (let i = 0; i < 64; i += 1) {
    K[i] = (Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296)) | 0;
  }

  const HEX = '0123456789abcdef';

  // 通用的单块 MD5：输入 ASCII，长度 <= 55；raw = true 时把每个字符的数值当字节
  // （B 站地址栏链接的非标准 MD5：uid 123 -> 字节 0x01 0x02 0x03）
  const gBuf = new Uint8Array(64);
  const gWords = new Int32Array(16);

  function md5Words(str, out, raw) {
    const len = str.length;
    gBuf.fill(0, 0, 64);
    if (raw) {
      for (let i = 0; i < len; i += 1) gBuf[i] = str.charCodeAt(i) - 48;
    } else {
      for (let i = 0; i < len; i += 1) gBuf[i] = str.charCodeAt(i);
    }
    gBuf[len] = 0x80;
    const bits = len * 8;
    gBuf[56] = bits & 0xff;
    gBuf[57] = (bits >>> 8) & 0xff;
    gBuf[58] = (bits >>> 16) & 0xff;
    gBuf[59] = (bits >>> 24) & 0xff;
    for (let i = 0; i < 16; i += 1) {
      gWords[i] = gBuf[i * 4] | (gBuf[i * 4 + 1] << 8) | (gBuf[i * 4 + 2] << 16) | (gBuf[i * 4 + 3] << 24);
    }
    return compress(gWords, out);
  }

  // 把 16 个 word 压成 4 个状态字，结果写进 out
  function compress(words, out) {
    let a0 = 0x67452301 | 0;
    let b0 = 0xefcdab89 | 0;
    let c0 = 0x98badcfe | 0;
    let d0 = 0x10325476 | 0;

    for (let i = 0; i < 64; i += 1) {
      let f;
      let g;
      if (i < 16) { f = (b0 & c0) | (~b0 & d0); g = i; }
      else if (i < 32) { f = (d0 & b0) | (~d0 & c0); g = (5 * i + 1) & 15; }
      else if (i < 48) { f = b0 ^ c0 ^ d0; g = (3 * i + 5) & 15; }
      else { f = c0 ^ (b0 | ~d0); g = (7 * i) & 15; }
      const tmp = d0;
      d0 = c0;
      c0 = b0;
      const x = (a0 + f + K[i] + words[g]) | 0;
      const sh = S[i];
      b0 = (b0 + ((x << sh) | (x >>> (32 - sh)))) | 0;
      a0 = tmp;
    }

    out[0] = (a0 + 0x67452301) | 0;
    out[1] = (b0 + 0xefcdab89) | 0;
    out[2] = (c0 + 0x98badcfe) | 0;
    out[3] = (d0 + 0x10325476) | 0;
    return out;
  }

  function wordsToHex(w0, w1, w2, w3) {
    let out = '';
    const list = [w0, w1, w2, w3];
    for (let k = 0; k < 4; k += 1) {
      const v = list[k];
      for (let j = 0; j < 4; j += 1) {
        const byte = (v >>> (j * 8)) & 0xff;
        out += HEX[byte >> 4] + HEX[byte & 15];
      }
    }
    return out;
  }

  function md5Hex(str, raw) {
    const out = new Int32Array(4);
    md5Words(String(str), out, raw);
    return wordsToHex(out[0], out[1], out[2], out[3]);
  }

  // 32 位 hex -> 4 个 int32（小端），用于和 md5Words 的结果直接比较，省掉转字符串
  function hexToWords(hex) {
    const h = String(hex || '').toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(h)) return null;
    const out = new Int32Array(4);
    for (let i = 0; i < 4; i += 1) {
      let v = 0;
      for (let j = 0; j < 4; j += 1) {
        const hi = parseInt(h.charAt(i * 8 + j * 2), 16);
        const lo = parseInt(h.charAt(i * 8 + j * 2 + 1), 16);
        v |= ((hi << 4) | lo) << (j * 8);
      }
      out[i] = v | 0;
    }
    return out;
  }

  /*
   * 固定位数的数字串扫描器：digits 数组原地递增，块的静态部分只初始化一次，
   * 每轮只改数字对应的字节，省掉 String(i) 和整块填充的开销。
   */
  const scanners = {};

  function makeScanner(len) {
    const buf = new Uint8Array(64);
    const words = new Int32Array(16);
    const digits = new Uint8Array(len);
    const out = new Int32Array(4);

    buf.fill(0, 0, 64);
    buf[len] = 0x80;
    const bits = len * 8;
    buf[56] = bits & 0xff;
    buf[57] = (bits >>> 8) & 0xff;
    buf[58] = (bits >>> 16) & 0xff;
    buf[59] = (bits >>> 24) & 0xff;

    // 从 start 扫到 end（位数必须都等于 len），命中返回 uid，否则返回 -1
    function scan(start, end, t0, t1, t2, t3, raw) {
      const offset = raw ? -48 : 0;
      let v = start;
      for (let i = len - 1; i >= 0; i -= 1) {
        digits[i] = 48 + (v % 10);
        v = Math.floor(v / 10);
      }
      for (let i = 0; i < len; i += 1) buf[i] = digits[i] + offset;

      for (let n = start; n <= end; n += 1) {
        for (let i = 0; i < 16; i += 1) {
          words[i] = buf[i * 4] | (buf[i * 4 + 1] << 8) | (buf[i * 4 + 2] << 16) | (buf[i * 4 + 3] << 24);
        }
        compress(words, out);
        if (out[0] === t0 && out[1] === t1 && out[2] === t2 && out[3] === t3) return n;

        let p = len - 1;
        while (p >= 0 && digits[p] === 57) {
          digits[p] = 48;
          p -= 1;
        }
        if (p < 0) break;
        digits[p] += 1;
        for (let q = p; q < len; q += 1) buf[q] = digits[q] + offset;
      }
      return -1;
    }

    return { scan: scan };
  }

  // 在 [start, end] 里穷举数字，命中返回 uid，否则 -1；跨位数时自动拆段
  function scanRange(start, end, target, raw) {
    const t0 = target[0];
    const t1 = target[1];
    const t2 = target[2];
    const t3 = target[3];
    let cur = start;
    while (cur <= end) {
      const len = String(cur).length;
      const limit = Math.min(end, Math.pow(10, len) - 1);
      if (!scanners[len]) scanners[len] = makeScanner(len);
      const hit = scanners[len].scan(cur, limit, t0, t1, t2, t3, Boolean(raw));
      if (hit !== -1) return hit;
      cur = limit + 1;
    }
    return -1;
  }

module.exports = {
  md5Words: md5Words,
  md5Hex: md5Hex,
  hexToWords: hexToWords,
  wordsToHex: wordsToHex,
  scanRange: scanRange
};

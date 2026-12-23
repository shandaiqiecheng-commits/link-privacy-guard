'use strict';

/*
 * 网易云音乐 uct2 / uct 本机解密
 *
 * 算法与密钥来自 tu95/FindYou 的 lib/platforms/netease/decode.ts + constants.ts：
 *   - 老版 uct：AES-256-ECB / PKCS7，密钥 LEGACY_UCT_KEY（32 字节 UTF-8），明文是分享者 UID
 *   - 新版 uct2 有两种形态：
 *       * 移动端（无 Salted__ 前缀）：AES-256-ECB / PKCS7，密钥 UCT2_KEY，明文是分享者 UID
 *       * PC 端（Salted__ 前缀，OpenSSL salted 格式）：Salted__ + 8 字节 salt + 密文，
 *         用 EVP_BytesToKey(MD5) 由 UCT2_KEY + salt 派生 32 字节 key，再 AES-256-ECB / PKCS7 解密
 *
 * 注意：URL query 里裸 + 会被解成空格，因此先要把空格还原成 + 再按 Base64 解码。
 * 全部在本机完成，不联网、不查表；解不出（乱文 / 改版）一律返回 null，不硬猜。
 */
const crypto = require('node:crypto');

const LEGACY_UCT_KEY = 'y6oV5go8h5Vg31dSetYA3V1dZ2JGG3WF';
const UCT2_KEY = 'JwDUI7QfKebyIhZwcWAJu1172eV2CgCD';
const SALTED_PREFIX = 'Salted__';

// URL query 解码后 + 可能变成空格，同时兼容 URL-safe Base64
function normalizeBase64(value) {
  return String(value || '').trim()
    .replace(/\s+/g, '+')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
}

function toBuffer(value) {
  const clean = normalizeBase64(value);
  if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
  const buf = Buffer.from(clean, 'base64');
  return buf.length >= 16 ? buf : null;
}

function aesEcbDecrypt(buf, key) {
  if (buf.length % 16 !== 0) return null;
  try {
    const d = crypto.createDecipheriv('aes-256-ecb', key, null);
    d.setAutoPadding(true);
    const text = Buffer.concat([d.update(buf), d.final()]).toString('utf8').trim();
    return /^\d{3,20}$/.test(text) ? text : null;
  } catch (e) {
    return null;
  }
}

// OpenSSL EVP_BytesToKey（MD5，1 次迭代），与 CryptoJS 的实现一致
function evpBytesToKey(password, salt, keyLength, ivLength) {
  const total = keyLength + ivLength;
  const blocks = [];
  let prev = Buffer.alloc(0);
  let size = 0;
  while (size < total) {
    prev = crypto.createHash('md5').update(Buffer.concat([prev, password, salt])).digest();
    blocks.push(prev);
    size += prev.length;
  }
  const joined = Buffer.concat(blocks);
  return {
    key: joined.subarray(0, keyLength),
    iv: joined.subarray(keyLength, keyLength + ivLength)
  };
}

// 老版 uct：直接 AES-256-ECB 解密
function decodeUct(value) {
  const buf = toBuffer(value);
  return buf ? aesEcbDecrypt(buf, Buffer.from(LEGACY_UCT_KEY, 'utf8')) : null;
}

// 新版 uct2：区分移动端与 PC 端（Salted__ 前缀）
function decodeUct2(value) {
  const buf = toBuffer(value);
  if (!buf) return null;
  if (buf.subarray(0, SALTED_PREFIX.length).toString('latin1') === SALTED_PREFIX) {
    const salt = buf.subarray(8, 16);
    const ciphertext = buf.subarray(16);
    if (!ciphertext.length || ciphertext.length % 16 !== 0) return null;
    const { key } = evpBytesToKey(Buffer.from(UCT2_KEY, 'utf8'), salt, 32, 16);
    return aesEcbDecrypt(ciphertext, key);
  }
  return aesEcbDecrypt(buf, Buffer.from(UCT2_KEY, 'utf8'));
}

// 仅供测试：加密生成样本
function encodeUct2(uid) {
  const c = crypto.createCipheriv('aes-256-ecb', Buffer.from(UCT2_KEY, 'utf8'), null);
  return Buffer.concat([c.update(String(uid), 'utf8'), c.final()]).toString('base64');
}

function encodeUct(uid) {
  const c = crypto.createCipheriv('aes-256-ecb', Buffer.from(LEGACY_UCT_KEY, 'utf8'), null);
  return Buffer.concat([c.update(String(uid), 'utf8'), c.final()]).toString('base64');
}

function encodePcUct2(uid, salt) {
  const s = salt || Buffer.from('12345678', 'utf8');
  const { key } = evpBytesToKey(Buffer.from(UCT2_KEY, 'utf8'), s, 32, 16);
  const c = crypto.createCipheriv('aes-256-ecb', key, null);
  const body = Buffer.concat([c.update(String(uid), 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from(SALTED_PREFIX, 'latin1'), s, body]).toString('base64');
}

module.exports = {
  decodeUct: decodeUct,
  decodeUct2: decodeUct2,
  encodeUct: encodeUct,
  encodeUct2: encodeUct2,
  encodePcUct2: encodePcUct2,
  LEGACY_UCT_KEY: LEGACY_UCT_KEY,
  UCT2_KEY: UCT2_KEY
};

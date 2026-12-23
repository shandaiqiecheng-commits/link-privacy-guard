'use strict';

/*
 * 微博 s_trans 解密
 *
 * 从微博官方 APK (com.sina.weibo 16.12.2) 反编译得到：
 *   com/sina/weibo/extlibui/share/d/a  (AESUtil)
 *   com/sina/weibo/extlibui/share/d/b  (ShareClientUtils)
 *
 * s_trans 格式：<base64(AES密文)>_<mid>[_s]
 *   AES-256-CBC / PKCS5Padding，密钥为下面的固定串经 Base64 解码后的 32 字节，
 *   IV 为 16 个 0 字节。明文就是分享者的数字 UID。
 *
 * 生成端 ShareClientUtils.c()：AESUtil.a(uid) -> Base64 -> URLEncoder.encode
 * 所以 query 里的密文经过一次 URL 编码，engine.splitQuery 已经解过这一层。
 */
const crypto = require('node:crypto');

const KEY_B64 = 'UGIFEVCHiAWWZFqG+uVpDDWKHjS9qJTBYBhk7ZMWQEI=';
const KEY = Buffer.from(KEY_B64, 'base64');
const IV = Buffer.alloc(16);

function aesDecryptSegment(segment) {
  // 容忍 URL 编码残留（例如 %2F、%3D）
  let seg = String(segment || '').trim();
  if (seg.includes('%')) {
    try { seg = decodeURIComponent(seg); } catch (e) { /* 保留原样 */ }
  }
  if (!/^[A-Za-z0-9+/=_-]+$/.test(seg) || seg.length < 16) return null;
  const raw = Buffer.from(seg.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (raw.length !== 16 && raw.length !== 32) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-cbc', KEY, IV);
    decipher.setAutoPadding(true);
    const plain = Buffer.concat([decipher.update(raw), decipher.final()]).toString('utf8');
    return /^\d{3,16}$/.test(plain) ? plain : null;
  } catch (e) {
    return null;
  }
}

/*
 * 解码 s_trans，返回分享者 UID 字符串；解不出来返回 null。
 * 兼容三种形态：
 *   1) <base64密文>_<mid>[_s]  （新版，AES 加密）
 *   2) <纯数字uid>_<mid>       （旧版明文）
 *   3) 纯 <base64密文>
 */
function decodeSTrans(value) {
  const str = String(value || '').trim();
  if (!str) return null;
  const parts = str.split('_');
  const first = parts[0];

  // 旧版明文：第一段就是数字 UID
  if (/^\d{3,16}$/.test(first)) return first;

  // 新版 AES：解密第一段
  return aesDecryptSegment(first);
}

// 仅供测试 / 生成示例：把 UID 加密成 s_trans 的第一段（Base64）
function encodeSTrans(uid) {
  const cipher = crypto.createCipheriv('aes-256-cbc', KEY, IV);
  const out = Buffer.concat([cipher.update(String(uid), 'utf8'), cipher.final()]);
  return out.toString('base64');
}

module.exports = {
  KEY_B64: KEY_B64,
  decodeSTrans: decodeSTrans,
  aesDecryptSegment: aesDecryptSegment,
  encodeSTrans: encodeSTrans
};

'use strict';

/*
 * Telegram 旧版邀请链接离线解码（纯本机、零网络）
 *
 * 算法来自 soxoj/ShareTrace 的 modules/telegram.py：
 *   t.me/joinchat/<hash> 或 t.me/+<hash> 的 hash 是 Base64 URL_SAFE 编码的载荷。
 *   旧版 16 字节载荷 = 创建者 user_id(4 字节小端 u32) + chat_id(8 字节) + random(4 字节)，
 *   前 4 字节直接就是邀请创建者的数字 user_id。
 *   新版 12 字节 token 不编码创建者 ID（opaque），此时返回 null，不硬解。
 */
const INVITE_RE = /^\/(?:joinchat\/|\+)([A-Za-z0-9_-]+)/i;

function decodeInvite(url) {
  let u;
  try { u = new URL(String(url || '')); } catch (e) { return null; }
  if (!/^(www\.)?t\.me$/i.test(u.hostname)) return null;
  const m = u.pathname.match(INVITE_RE);
  if (!m) return null;

  let hash = m[1].replace(/-/g, '+').replace(/_/g, '/');
  const pad = (4 - (hash.length % 4)) % 4;
  hash += '='.repeat(pad);
  let buf;
  try { buf = Buffer.from(hash, 'base64'); } catch (e) { return null; }

  // 新版 opaque token 通常 12 字节，旧版 16 字节；不足 16 字节不硬解
  if (buf.length < 16) return null;
  const creatorId = buf.readUInt32LE(0);
  if (!creatorId) return null;
  return String(creatorId);
}

module.exports = { decodeInvite: decodeInvite };

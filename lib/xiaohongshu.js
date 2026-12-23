'use strict';

/*
 * 小红书 xhslink.com / xhslink.cn 短链展开
 *
 * 短链本身不含身份信息；分享者账号（shareRedId / appuid）藏在 302 跳转的
 * Location 里，需要联网请求一次小红书官方短链域名，只取第一跳，不跟随重定向。
 * 参考 tu95/FindYou 的 app/api/resolve/route.ts：用 curl UA + redirect: manual。
 * 不经过任何第三方服务器；被风控降级到裸首页时如实返回 error，不硬猜。
 */
const https = require('node:https');
const http = require('node:http');

// 小红书短链服务对 curl UA 最稳定，浏览器 UA 容易被风控降级到首页
const UA_LIST = ['curl/8.10.1'];
const SHORT_HOST = /^(www\.)?xhslink\.(com|cn)$/i;
const HOME_HOST = /^(www\.)?xiaohongshu\.com$/i;

function isShortUrl(url) {
  try {
    return SHORT_HOST.test(new URL(url).hostname);
  } catch (e) {
    return false;
  }
}

// 只请求第一跳，不跟随重定向
function requestNoFollow(url, headers, timeoutMs) {
  return new Promise(function (resolve, reject) {
    let u;
    try { u = new URL(url); } catch (e) { reject(e); return; }
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, {
      method: 'GET',
      headers: Object.assign({
        'User-Agent': UA_LIST[0],
        'Accept': '*/*'
      }, headers || {}),
      timeout: timeoutMs || 12000
    }, function (res) {
      res.resume(); // 丢弃 body，不跟随重定向
      resolve({ status: res.statusCode, location: res.headers.location || '' });
    });
    req.on('timeout', function () { req.destroy(new Error('请求超时')); });
    req.on('error', reject);
    req.end();
  });
}

// 把可能相对的 Location 补成绝对地址
function absoluteLocation(location, baseUrl) {
  if (!location) return '';
  try {
    return new URL(location, baseUrl || 'https://www.xiaohongshu.com').toString();
  } catch (e) {
    return '';
  }
}

// 风控降级或短链失效时会跳到裸首页 https://www.xiaohongshu.com，没有路径也没有参数
function isFallbackHome(absUrl) {
  if (!absUrl) return true;
  try {
    const u = new URL(absUrl);
    if (!HOME_HOST.test(u.hostname)) return false;
    return u.pathname.split('/').filter(Boolean).length === 0 && !u.search;
  } catch (e) {
    return true;
  }
}

/*
 * 从展开后的长链里抹掉分享者参数，其余原样保留（含 xsec_token 等必要访问凭证）。
 * 用字符串级替换而不是 URL 重序列化——URLSearchParams 会把 xsec_token 里的 =
 * 重编码成 %3D，复制出去的链接会变样。
 */
function extractCleanLink(location, baseUrl) {
  const abs = absoluteLocation(location, baseUrl);
  if (!abs || isFallbackHome(abs)) return null;
  return abs.replace(/[?&](shareRedId|appuid)=[^&]*/g, function (match) {
    return match.charAt(0) === '?' ? '?' : '';
  }).replace(/\?&/g, '?').replace(/[?&]$/, '');
}

/*
 * 展开短链，返回 { expandedUrl, cleanUrl }；失败返回 { error: '...' }
 * expandedUrl 交给 core/engine.js 的 inspect() 复用现有 shareRedId / appuid 解码器。
 */
async function expandShortUrl(url, options) {
  const opts = options || {};
  const uas = opts.userAgents || UA_LIST;
  const request = opts.request || requestNoFollow;
  let lastLocation = '';
  let lastError = null;

  for (let i = 0; i < uas.length; i += 1) {
    try {
      const res = await request(url, { 'User-Agent': uas[i] }, opts.timeout);
      lastLocation = res.location;
      const abs = absoluteLocation(res.location, url);
      if (abs && !isFallbackHome(abs)) {
        return { expandedUrl: abs, cleanUrl: extractCleanLink(abs, url) };
      }
    } catch (e) {
      lastError = e.message;
    }
  }

  if (lastError && !lastLocation) return { error: '联网请求小红书失败：' + lastError };
  return {
    error: '小红书短链展开后落到首页（可能已失效或被风控），无法确认是否暴露账号。'
      + (lastLocation ? ' 跳转目标：' + lastLocation.slice(0, 120) : '')
  };
}

module.exports = {
  isShortUrl: isShortUrl,
  requestNoFollow: requestNoFollow,
  absoluteLocation: absoluteLocation,
  isFallbackHome: isFallbackHome,
  extractCleanLink: extractCleanLink,
  expandShortUrl: expandShortUrl,
  UA_LIST: UA_LIST
};

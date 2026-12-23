'use strict';

/*
 * 哔哩哔哩 b23.tv / bili2233.cn 短链展开
 *
 * 手机端分享会得到 b23.tv/xxxxxxx 短链，短链本身不含身份信息；真正的参数
 * （vd_source = UID 的 MD5、mid = 加密的分享者 UID、buvid 设备指纹等）藏在
 * 第一跳 302 的 Location 里。所以需联网请求一次 B 站官方短链域名，只取第一跳，
 * 不跟随重定向、不经过第三方服务器。
 *
 * 展开后的长链交给核心引擎，vd_source 可复用本机穷举反查 B 站主页；
 * 干净链接只保留视频 BV 号与 p / t 等功能参数，丢掉全部身份与追踪参数。
 */
const https = require('node:https');
const http = require('node:http');

const UA_LIST = [
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  'curl/8.10.1'
];
const SHORT_HOST = /^(www\.)?(b23\.tv|bili2233\.cn)$/i;

function isShortUrl(url) {
  try {
    return SHORT_HOST.test(new URL(url).hostname);
  } catch (e) {
    return false;
  }
}

function requestNoFollow(url, headers, timeoutMs) {
  return new Promise(function (resolve, reject) {
    let u;
    try { u = new URL(url); } catch (e) { reject(e); return; }
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, {
      method: 'GET',
      headers: Object.assign({
        'User-Agent': UA_LIST[0],
        'Accept-Language': 'zh-CN,zh;q=0.9'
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

function absoluteLocation(location, baseUrl) {
  if (!location) return '';
  try {
    return new URL(location, baseUrl || 'https://www.bilibili.com').toString();
  } catch (e) {
    return '';
  }
}

/*
 * 从展开后的长链提取「纯内容」链接：保留 /video/BV... 或 /video/av... 路径，
 * 以及 p（分 P）、t（时间点）功能参数，其余身份 / 追踪参数全丢。
 */
function extractCleanLink(location, baseUrl) {
  const abs = absoluteLocation(location, baseUrl);
  if (!abs) return null;
  let u;
  try { u = new URL(abs); } catch (e) { return null; }
  let m = u.pathname.match(/^\/(video\/(?:BV[0-9A-Za-z]{10}|av\d+)|bangumi\/play\/ep\d+|live\/\d+)/);
  if (!m && /^live\.bilibili\.com$/i.test(u.hostname)) {
    m = u.pathname.match(/^\/(\d+)/);
    if (m) m[1] = 'live/' + m[1];
  }
  if (!m) return null;
  const kept = [];
  ['p', 't'].forEach(function (key) {
    const val = u.searchParams.get(key);
    if (val && /^[\w.-]+$/.test(val)) kept.push(key + '=' + val);
  });
  return 'https://www.bilibili.com/' + m[1] + (kept.length ? '?' + kept.join('&') : '');
}

/*
 * 展开短链，返回 { expandedUrl, cleanUrl }；失败返回 { error: '...' }
 * 注意：B 站过期 / 风控短链会返回 200 + {"code":-404}（无 Location），
 * 此时如实返回失效提示，不硬猜。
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
      if (abs && extractCleanLink(abs, url)) {
        return { expandedUrl: abs, cleanUrl: extractCleanLink(abs, url) };
      }
    } catch (e) {
      lastError = e.message;
    }
  }

  if (lastError && !lastLocation) return { error: '联网请求 B 站短链失败：' + lastError };
  return {
    error: 'B 站短链没能展开（可能已过期或被风控），无法确认是否暴露账号。'
      + (lastLocation ? ' 跳转目标：' + lastLocation.slice(0, 120) : '')
  };
}

module.exports = {
  isShortUrl: isShortUrl,
  requestNoFollow: requestNoFollow,
  absoluteLocation: absoluteLocation,
  extractCleanLink: extractCleanLink,
  expandShortUrl: expandShortUrl,
  UA_LIST: UA_LIST
};

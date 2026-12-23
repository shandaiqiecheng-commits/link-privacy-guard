'use strict';

/*
 * 抖音短链展开
 *
 * v.douyin.com/xxxx 是短链，链接本身不含任何身份信息；分享者账号藏在
 * 302 跳转的 Location 里的 activity_info（URL 编码 JSON）中：
 *   activity_info = {"social_share_user_id":"分享者数字UID", ... ,"social_author_id":"作者UID"}
 * 所以必须联网请求一次抖音官方短链服务（不跟随重定向，只取第一跳 Location）。
 * 不经过任何第三方服务器；拿不到时如实返回 null，不硬猜。
 */
const https = require('node:https');
const http = require('node:http');

const UA_LIST = [
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
];

const SHORT_HOST = /^(www\.)?v\.douyin\.com$/i;
const SEC_UID_RE = /^MS4wLjABAAAA[A-Za-z0-9_-]{10,}$/;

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

// 从 302 Location 里解析分享者 UID（优先 activity_info.social_share_user_id）
function parseLocation(location) {
  if (!location) return null;
  let u;
  try { u = new URL(location); } catch (e) { return null; }

  const out = { expandedUrl: location, uid: null, secUid: null };

  const activity = u.searchParams.get('activity_info');
  if (activity) {
    let obj = null;
    try { obj = JSON.parse(activity); } catch (e) {
      try { obj = JSON.parse(decodeURIComponent(activity)); } catch (e2) { /* 忽略 */ }
    }
    if (obj && typeof obj === 'object') {
      out.uid = obj.social_share_user_id || obj.share_user_id || obj.social_author_id || null;
    }
  }

  if (!out.uid) {
    out.uid = u.searchParams.get('share_user_id') || u.searchParams.get('sec_sharer_id') || null;
  }

  const sec = u.searchParams.get('sec_uid');
  if (sec && SEC_UID_RE.test(sec)) out.secUid = sec;
  else {
    const m = u.pathname.match(/^\/user\/(MS4wLjABAAAA[A-Za-z0-9_-]{10,})/);
    if (m) out.secUid = m[1];
  }

  return (out.uid || out.secUid) ? out : null;
}

/*
 * 从展开后的 Location 提取「纯内容」链接：只保留视频 ID 或主页 sec_uid，
 * 丢掉 activity_info / share_user_id / u_code / did 等一切分享者身份与追踪参数。
 * 别人打开这条链接只会看到内容，不会带出是谁分享的。
 */
function extractCleanLink(location) {
  if (!location) return null;
  let u;
  try { u = new URL(location); } catch (e) { return null; }

  // 视频：/share/video/<19位ID> 或 /video/<19位ID>
  let m = u.pathname.match(/\/(?:share\/)?video\/(\d{15,25})/);
  if (m) return 'https://www.douyin.com/video/' + m[1] + '/';

  // 用户主页：/share/user/<sec_uid> 或 /user/<sec_uid>
  m = u.pathname.match(/\/(?:share\/)?user\/(MS4wLjABAAAA[A-Za-z0-9_-]{10,})/);
  if (m) return 'https://www.douyin.com/user/' + m[1];

  // 兜底：mid 参数（部分老链接把视频 ID 放在 mid 里）
  const mid = u.searchParams.get('mid');
  if (mid && /^\d{15,25}$/.test(mid)) return 'https://www.douyin.com/video/' + mid + '/';

  return null;
}

/*
 * 展开短链，返回 { uid, secUid, expandedUrl, cleanUrl }；失败返回 { error: '...' }
 * 注意：activity_info.social_share_user_id 才是「分享者」；
 *       Location 里的 sec_uid 可能是被分享视频的作者 / 被访问的主页，不一定等于分享者，
 *       所以只有当 secUid 存在且 uid 不存在时才退而用 secUid 拼主页。
 */
async function expandShortUrl(url, options) {
  const opts = options || {};
  const uas = opts.userAgents || UA_LIST;
  let lastLocation = '';
  let lastError = null;

  for (let i = 0; i < uas.length; i += 1) {
    try {
      const res = await requestNoFollow(url, { 'User-Agent': uas[i] }, opts.timeout);
      lastLocation = res.location;
      const parsed = parseLocation(res.location);
      if (parsed) {
        parsed.cleanUrl = extractCleanLink(res.location);
        return parsed;
      }
    } catch (e) {
      lastError = e.message;
    }
  }

  if (lastError && !lastLocation) return { error: '联网请求抖音失败：' + lastError };
  return {
    error: '抖音短链展开后没拿到分享者信息（可能被风控降级到首页，或这条是老版/私信分享）。'
      + (lastLocation ? ' 跳转目标：' + lastLocation.slice(0, 120) : ''),
    cleanUrl: extractCleanLink(lastLocation)
  };
}

module.exports = {
  isShortUrl: isShortUrl,
  requestNoFollow: requestNoFollow,
  parseLocation: parseLocation,
  extractCleanLink: extractCleanLink,
  expandShortUrl: expandShortUrl,
  UA_LIST: UA_LIST
};

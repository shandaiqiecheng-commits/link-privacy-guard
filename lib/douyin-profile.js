'use strict';

/*
 * 抖音数字 UID → sec_uid / 昵称 反查
 *
 * 参考 tu95/FindYou 的 lib/platforms/douyin/api.ts + constants.ts：
 *   1) POST https://ttwid.bytedance.com/ttwid/union/register/ 拿 ttwid cookie
 *   2) GET  https://www.douyin.com/aweme/v1/web/user/profile/other/?<浏览器环境参数>&user_id=<数字UID>
 * 返回 user.sec_uid / user.nickname，拼出 https://www.douyin.com/user/<sec_uid>。
 *
 * 全部只请求抖音官方域名，不经过第三方；风控或用户注销时返回 null，不硬猜。
 */
const https = require('node:https');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';

const BASE_HEADERS = {
  'User-Agent': UA,
  Referer: 'https://www.douyin.com/',
  Origin: 'https://www.douyin.com',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'zh-CN,zh;q=0.9'
};

const BROWSER_PARAMS = {
  device_platform: 'webapp',
  aid: '6383',
  channel: 'channel_pc_web',
  pc_client_type: '1',
  pc_libra_divert: 'Windows',
  update_version_code: '170400',
  support_h265: '1',
  support_dash: '0',
  version_code: '290100',
  version_name: '29.1.0',
  cookie_enabled: 'true',
  screen_width: '1920',
  screen_height: '1080',
  browser_language: 'zh-CN',
  browser_platform: 'Win32',
  browser_name: 'Edge',
  browser_version: '131.0.0.0',
  browser_online: 'true',
  engine_name: 'Blink',
  engine_version: '131.0.0.0',
  os_name: 'Windows',
  os_version: '10',
  cpu_core_num: '12',
  device_memory: '8',
  platform: 'PC',
  downlink: '10',
  effective_type: '4g',
  round_trip_time: '50',
  max_cursor: '0',
  locate_query: 'false',
  show_live_replay_strategy: '1',
  need_time_list: '1',
  time_list_query: '0',
  whale_cut_token: '',
  cut_version: '1',
  count: '18',
  publish_video_strategy_type: '2',
  from_user_page: '1'
};

function request(url, options) {
  const opts = options || {};
  return new Promise(function (resolve, reject) {
    const u = new URL(url);
    const headers = Object.assign({}, BASE_HEADERS, opts.headers || {});
    const body = opts.body ? JSON.stringify(opts.body) : null;
    if (body) headers['Content-Type'] = 'application/json';
    const req = https.request(u, {
      method: opts.method || 'GET',
      headers: headers,
      timeout: opts.timeout || 12000
    }, function (res) {
      const chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8')
        });
      });
    });
    req.on('timeout', function () { req.destroy(new Error('请求超时')); });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

// 通过官方注册接口拿 ttwid cookie
async function getTtwid() {
  try {
    const reg = await request('https://ttwid.bytedance.com/ttwid/union/register/', {
      method: 'POST',
      body: {
        region: 'cn',
        aid: 1768,
        needFid: false,
        service: 'www.douyin.com',
        migrate_info: { ticket: '', source: 'node' },
        cbUrlProtocol: 'https',
        union: true
      }
    });
    const data = JSON.parse(reg.body);
    const cb = data.redirect_url;
    if (!cb) return null;
    const cbRes = await request(cb, {});
    const cookies = cbRes.headers['set-cookie'] || [];
    for (let i = 0; i < cookies.length; i += 1) {
      const m = cookies[i].match(/^ttwid=([^;]+)/);
      if (m) return m[1];
    }
  } catch (e) { /* 忽略，下面继续尝试 */ }
  return null;
}

// 数字 UID → { uid, secUid, nickname, profileUrl }
async function resolveByUid(uid, options) {
  const opts = options || {};
  const ttwid = opts.ttwid != null ? opts.ttwid : await getTtwid();
  const params = Object.assign({}, BROWSER_PARAMS, { user_id: String(uid) });
  const url = 'https://www.douyin.com/aweme/v1/web/user/profile/other/?'
    + new URLSearchParams(params).toString();
  const headers = ttwid ? { Cookie: 'ttwid=' + ttwid } : {};
  let res;
  try {
    res = await request(url, { headers: headers, timeout: opts.timeout });
  } catch (e) {
    return null;
  }
  if (res.status !== 200) return null;
  let data;
  try { data = JSON.parse(res.body); } catch (e) { return null; }
  if (data.status_code !== 0 || !data.user) return null;

  const user = data.user;
  const secUid = user.sec_uid || null;
  const nickname = user.nickname || null;
  if (!secUid) return null;
  return {
    uid: String(uid),
    secUid: secUid,
    nickname: nickname,
    profileUrl: 'https://www.douyin.com/user/' + secUid
  };
}

module.exports = {
  getTtwid: getTtwid,
  resolveByUid: resolveByUid,
  UA: UA
};

/*
 * 分享链接照妖镜 · 核心引擎
 * 零依赖。所有解码计算都在本地完成，不发任何网络请求。
 *
 * 用法：
 *   const result = inspect('https://...', RULES)
 *   result.identity   -> { param, uid, profileUrl, note } | null   已解出的分享者账号
 *   result.suspects   -> [{ param, value, note }]                  疑似身份参数（解不出来）
 *   result.removed    -> [{ param, role, note }]                   被删掉的参数
 *   result.kept       -> [{ param, role, note }]                   保留的参数
 *   result.cleanUrl   -> 擦干净的链接
 */
'use strict';

const URL_RE = /https?:\/\/[^\s<>"'`）】》，。！？、；：]+/i;
  const TRAILING_JUNK = /[.,;:!?)\]}'"。，；：！？）】》]+$/;

  // 任何网站上都常见的广告 / 追踪参数，不需要平台规则也能删
  const GENERIC_TRACKING = [
    /^utm_/i,
    /^fbclid$/i,
    /^gclid$/i,
    /^msclkid$/i,
    /^yclid$/i,
    /^mc_cid$/i,
    /^mc_eid$/i,
    /^igshid$/i,
    /^igsh$/i,
    /^mkt_tok$/i,
    /^_hsenc$/i,
    /^_hsmi$/i,
    /^spm$/i,
    /^scm$/i
  ];

  const ROLE_LABELS = {
    identity: '身份',
    tracking: '追踪',
    content: '定位内容',
    functional: '功能',
    required: '访问凭证',
    unknown: '未识别'
  };

  // 需要 Node crypto 的解码器（如微博 AES）由宿主注册，核心保持零依赖
  const EXTERNAL_DECODERS = {};

  function registerDecoder(name, fn) {
    EXTERNAL_DECODERS[name] = fn;
  }

  function extractUrl(text) {
    if (!text) return null;
    const match = String(text).match(URL_RE);
    if (!match) return null;
    const cleaned = match[0].replace(TRAILING_JUNK, '');
    return cleaned || null;
  }

  function bareHost(host) {
    return String(host || '').toLowerCase().replace(/^(www|m|mobile)\./, '');
  }

  function hostMatches(hostname, hosts) {
    const host = bareHost(hostname);
    return (hosts || []).some(function (candidate) {
      const c = bareHost(candidate);
      return host === c || host.endsWith('.' + c);
    });
  }

  function findRule(url, rules) {
    const platforms = (rules && rules.platforms) || [];
    for (let i = 0; i < platforms.length; i += 1) {
      if (hostMatches(url.hostname, platforms[i].hosts)) return platforms[i];
    }
    return null;
  }

  // 直接按原始字符串切 query，保留未被删除参数的原始编码，避免 URLSearchParams 重新编码
  function splitQuery(search) {
    const raw = String(search || '').replace(/^\?/, '');
    if (!raw) return [];
    const out = [];
    raw.split('&').forEach(function (piece) {
      if (!piece) return;
      const eq = piece.indexOf('=');
      const rawKey = eq === -1 ? piece : piece.slice(0, eq);
      const rawValue = eq === -1 ? '' : piece.slice(eq + 1);
      let key = rawKey;
      let value = rawValue;
      try { key = decodeURIComponent(rawKey.replace(/\+/g, ' ')); } catch (e) { /* 保留原样 */ }
      try { value = decodeURIComponent(rawValue.replace(/\+/g, ' ')); } catch (e) { /* 保留原样 */ }
      out.push({ raw: piece, key: key, value: value });
    });
    return out;
  }

  function decodeBase64(input) {
    let s = String(input || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    if (!s || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) throw new Error('not base64');
    s += '='.repeat((4 - (s.length % 4)) % 4);
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, function (ch) { return ch.charCodeAt(0); });
    return new TextDecoder('utf-8').decode(bytes);
  }

  function pickField(obj, fields) {
    if (!obj || typeof obj !== 'object') return null;
    for (let i = 0; i < fields.length; i += 1) {
      const value = obj[fields[i]];
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        return String(value).trim();
      }
    }
    return null;
  }

  function tryJson(text, fields) {
    try { return pickField(JSON.parse(text), fields); } catch (e) { return null; }
  }

  /*
   * 解码器：只做「编码还原」，不做任何解密。
   * 需要密钥的对称加密（AES 等）不在这里，对应参数会被标成「疑似」。
   */
  const DECODERS = {
    plain: function (value) {
      const v = String(value || '').trim();
      return /^[0-9A-Za-z_-]{3,64}$/.test(v) ? v : null;
    },

    // 小红书 shareRedId：Base64 解码后逐字符减去密钥数字，再转小写，结果是 24 位 hex 用户 ID
    'rot-base64': function (value, spec) {
      try {
        const raw = decodeBase64(value);
        if (raw.length !== spec.key.length) return null;
        let uid = '';
        for (let i = 0; i < raw.length; i += 1) {
          uid += String.fromCharCode(raw.charCodeAt(i) - Number(spec.key[i]));
        }
        uid = uid.toLowerCase();
        return /^[0-9a-f]{24}$/.test(uid) ? uid : null;
      } catch (e) {
        return null;
      }
    },

    // 值是 Base64 编码的 JSON（也兼容直接是 JSON 的情况），从指定字段里取 uid
    'base64-json': function (value, spec) {
      const fields = spec.fields || ['uid'];
      try {
        const text = decodeBase64(value);
        const hit = tryJson(text, fields);
        if (hit) return hit;
      } catch (e) { /* 不是 Base64，继续试原文 */ }
      return tryJson(String(value || ''), fields);
    },

    // 值是 URL 编码的 JSON，例如抖音的 activity_info
    'url-json': function (value, spec) {
      const fields = spec.fields || ['uid'];
      let text = String(value || '');
      try { text = decodeURIComponent(text); } catch (e) { /* 保留原样 */ }
      return tryJson(text, fields);
    },

    // 值是（可能被 URL 编码的）URL，从其 query 里取指定字段，例如喜马拉雅 jt
    'url-query': function (value, spec) {
      const fields = spec.fields || ['uid'];
      let text = String(value || '').trim();
      try { text = decodeURIComponent(text); } catch (e) { /* 保留原样 */ }
      let u;
      try { u = new URL(text); } catch (e) { return null; }
      const obj = {};
      u.searchParams.forEach(function (v, k) { obj[k] = v; });
      return pickField(obj, fields);
    }
  };

  function inspect(input, rules) {
    const text = String(input == null ? '' : input);
    const originalUrl = extractUrl(text);
    const result = {
      input: text,
      originalUrl: originalUrl,
      platform: null,
      shortLink: false,
      identity: null,
      suspects: [],
      removed: [],
      kept: [],
      cleanUrl: null,
      notes: [],
      error: null
    };

    if (!originalUrl) {
      result.error = 'no-url';
      return result;
    }

    let url;
    try {
      url = new URL(originalUrl);
    } catch (e) {
      result.error = 'bad-url';
      return result;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      result.error = 'bad-url';
      return result;
    }

    const rule = findRule(url, rules);
    result.platform = rule ? { id: rule.id, name: rule.name } : null;
    result.shortLink = Boolean(rule && hostMatches(url.hostname, rule.shortLinkHosts || []));

    const params = splitQuery(url.search);
    const keptRaw = [];
    const decodedUids = [];

    params.forEach(function (p) {
      const spec = rule && rule.params ? rule.params[p.key] : null;
      let role = spec ? spec.role : null;
      let note = spec ? (spec.note || '') : '';
      let generic = false;

      if (!spec && GENERIC_TRACKING.some(function (re) { return re.test(p.key); })) {
        role = 'tracking';
        generic = true;
        note = '通用追踪参数';
      }

      if (role === 'identity') {
        let uid = null;
        if (spec.decoder && DECODERS[spec.decoder]) {
          uid = DECODERS[spec.decoder](p.value, spec);
        } else if (spec.decoder && EXTERNAL_DECODERS[spec.decoder]) {
          uid = EXTERNAL_DECODERS[spec.decoder](p.value, spec);
        }
        if (uid) {
          decodedUids.push({
            param: p.key,
            uid: uid,
            decoder: spec.decoder,
            priority: spec.priority || 0,
            note: spec.note || ''
          });
        } else {
          result.suspects.push({
            param: p.key,
            value: p.value,
            note: spec.note || '随分享者变化的参数，可能指向分享者账号'
          });
        }
        result.removed.push({ param: p.key, value: p.value, role: 'identity', note: note });
        return;
      }

      if (role === 'tracking') {
        result.removed.push({ param: p.key, value: p.value, role: 'tracking', note: note });
        return;
      }

      keptRaw.push(p.raw);
      result.kept.push({ param: p.key, value: p.value, role: role || 'unknown', note: note });
    });

    const base = url.origin + url.pathname;
    const query = keptRaw.length ? '?' + keptRaw.join('&') : '';
    result.cleanUrl = base + query + url.hash;

    // 优先级最高的身份参数胜出（相同优先级取 URL 中先出现的）
    if (decodedUids.length) {
      let best = decodedUids[0];
      for (let i = 1; i < decodedUids.length; i += 1) {
        if (decodedUids[i].priority > best.priority) best = decodedUids[i];
      }
      result.identity = {
        param: best.param,
        uid: best.uid,
        decoder: best.decoder,
        profileUrl: rule.profile ? rule.profile.replace('{uid}', encodeURIComponent(best.uid)) : null,
        profileNote: rule.profileNote || '',
        note: best.note
      };
    }

    // 多个参数解出不同账号时提醒一下
    const distinct = decodedUids.map(function (d) { return d.uid; })
      .filter(function (uid, i, arr) { return arr.indexOf(uid) === i; });
    if (distinct.length > 1) {
      result.notes.push({ type: 'mismatch', text: '注意：几个身份参数解出来的账号不一致，已优先展示最能定位主页的一个，请自己确认。' });
    }

    if (result.shortLink) {
      result.notes.push({
        type: 'short-link',
        text: '这是短链：真正的参数藏在跳转后的长链里。本工具不联网、打不开短链，请先在浏览器里打开它，再把地址栏里的长链接粘回来。'
      });
    }
    if (!rule) {
      result.notes.push({
        type: 'no-rule',
        text: '这个平台还没收录进字典，只做了通用清理（utm_* 这类广告参数）。'
      });
    }

    return result;
  }

  // 仅供测试与生成示例：小红书 shareRedId 编码
  function encodeShareRedId(uid, key) {
    const upper = String(uid).toUpperCase();
    let shifted = '';
    for (let i = 0; i < upper.length; i += 1) {
      shifted += String.fromCharCode(upper.charCodeAt(i) + Number(key[i]));
    }
    return btoa(shifted).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

module.exports = {
  inspect: inspect,
  extractUrl: extractUrl,
  splitQuery: splitQuery,
  encodeShareRedId: encodeShareRedId,
  decodeBase64: decodeBase64,
  DECODERS: DECODERS,
  registerDecoder: registerDecoder,
  GENERIC_TRACKING: GENERIC_TRACKING,
  ROLE_LABELS: ROLE_LABELS
};

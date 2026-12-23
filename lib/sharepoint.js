'use strict';

/*
 * Microsoft SharePoint / OneDrive 个人分享链接离线解码（纯本机、零网络）
 *
 * 算法来自 soxoj/ShareTrace 的 modules/microsoft.py：
 *   https://<tenant>-my.sharepoint.com/:f:/g/personal/<user>_<domain>_<tld>/<hash>
 *   路径里的 personal/<encoded> 把用户名和域名用下划线拼在一起，按域名规则
 *   拆开即可还原出文件所有者的邮箱（例如 john.doe@company.com）。
 */
const OWNER_RE = /sharepoint\.com\/:[a-z]:[^/]*\/g\/personal\/([^/]+)\//i;

function decodeOwner(url) {
  const m = String(url || '').match(OWNER_RE);
  if (!m) return null;
  const parts = m[1].split('_');
  if (parts.length < 3) return null;

  const tld = parts[parts.length - 1];
  let domainIdx = parts.length - 2;
  while (domainIdx > 0 && parts[domainIdx].includes('-')) domainIdx -= 1;
  if (domainIdx < 1) return null;

  const domain = parts[domainIdx];
  const username = parts.slice(0, domainIdx).join('.');
  if (!username || !domain || !tld) return null;
  return username + '@' + domain + '.' + tld;
}

module.exports = { decodeOwner: decodeOwner };

// utils/pubmed.js：NCBI PubMed E-utilities 官方 API 封装（文献速递用）
// 参考 GitHub 高星项目 pubmed-search-mcp / pubmed-stream / eutils-mcp-server 的主流做法。
// 全部为只读查询，无需 API Key；仅做 ESearch(找 PMID) + ESummary(取题录) 两步。
// 注意：eutils.ncbi.nlm.nih.gov 需在小程序后台加入 request 合法域名；开发工具可勾「不校验合法域名」。

const BASE = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const TOOL = 'med-cabin';
const EMAIL = 'medcabin@local';

function httpGet(url, timeout) {
  return new Promise(function (resolve, reject) {
    wx.request({
      url: url,
      method: 'GET',
      timeout: timeout || 20000,
      success: function (res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else {
          reject(new Error('PubMed 请求失败（' + res.statusCode + '）'));
        }
      },
      fail: function (err) {
        var m = (err && err.errMsg) || '';
        if (m.indexOf('domain list') >= 0) {
          reject(new Error('请求域名未配置：请在小程序后台把 https://eutils.ncbi.nlm.nih.gov 加入 request 合法域名'));
        } else if (m.indexOf('timeout') >= 0) {
          reject(new Error('PubMed 请求超时，请检查网络后重试'));
        } else {
          reject(new Error('PubMed 请求失败，请检查网络后重试'));
        }
      },
    });
  });
}

// 今天日期的 PubMed 日期过滤串：近 N 天
function daysFilter(n) {
  var d = new Date(Date.now() - (n || 7) * 24 * 3600 * 1000);
  var y = d.getFullYear();
  var m = ('0' + (d.getMonth() + 1)).slice(-2);
  var day = ('0' + d.getDate()).slice(-2);
  return y + '/' + m + '/' + day + '[PDAT]';
}

// 把用户输入的关键词整理成 PubMed 查询；默认按近 30 天出版、不限学科
function buildQuery(keyword, days) {
  var q = String(keyword || '').trim();
  if (!q) return '';
  // 已是 PubMed 语法（含 [Title] / AND / OR / 引号）则原样使用；否则按关键词模糊匹配
  if (/\[[A-Za-z]+\]/.test(q) || /\b(AND|OR|NOT)\b/i.test(q) || q.indexOf('"') >= 0) {
    return q + ' AND ' + daysFilter(days || 30) + '[PDAT]';
  }
  return q + '[Title/Abstract] AND ' + daysFilter(days || 30) + '[PDAT]';
}

// ESearch：返回 PMID 数组
function searchPmids(query, retMax) {
  var url = BASE + '/esearch.fcgi?db=pubmed&retmode=json&retmax=' + (retMax || 10) +
    '&tool=' + TOOL + '&email=' + EMAIL + '&term=' + encodeURIComponent(query);
  return httpGet(url).then(function (data) {
    var ids = data && data.esearchresult && data.esearchresult.idlist;
    return Array.isArray(ids) ? ids : [];
  });
}

// ESummary：按 PMID 批量取题录，返回整理后的文献数组
function summarize(ids) {
  if (!ids || !ids.length) return Promise.resolve([]);
  var url = BASE + '/esummary.fcgi?db=pubmed&retmode=json&tool=' + TOOL + '&email=' + EMAIL +
    '&id=' + ids.join(',');
  return httpGet(url).then(function (data) {
    var result = (data && data.result) || {};
    var uids = result.uids || [];
    var list = [];
    for (var i = 0; i < uids.length; i++) {
      var it = result[uids[i]];
      if (!it) continue;
      list.push({
        pmid: it.pubmed || uids[i],
        title: stripHtml(it.title || ''),
        journal: it.fulljournalname || it.source || '',
        issn: it.issn || '',
        essn: it.essn || '',
        pubDate: it.pubdate || '',
        authors: (it.authors || []).slice(0, 3).map(function (a) { return a.name; }).join(', '),
        doi: (it.articleids || []).filter(function (a) { return a.idtype === 'doi'; }).map(function (a) { return a.value; })[0] || '',
        kinds: (it.pubtype || []).join(' / '),
      });
    }
    return list;
  });
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

// 一站式：关键词 -> 文献列表
function fetchRecent(options) {
  var keyword = (options && options.keyword) || '';
  var days = (options && options.days) || 30;
  var retMax = (options && options.retMax) || 10;
  var query = buildQuery(keyword, days);
  if (!query) return Promise.reject(new Error('请输入关键词'));
  return searchPmids(query, retMax).then(function (ids) {
    if (!ids.length) return [];
    return summarize(ids);
  });
}

export default {
  BASE: BASE,
  buildQuery: buildQuery,
  fetchRecent: fetchRecent,
};

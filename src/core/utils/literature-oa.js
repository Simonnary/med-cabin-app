
// 调用云函数 medImport 的 oaSearch action，查询 Europe PMC / OpenAlex 的合法开放获取全文。
// 通过云函数代理，不需要在微信公众平台新增 request 合法域名，也不在小程序端保存任何密钥。

function normalizePaperInput(paper) {
  const p = paper || {};
  return {
    pmid: String(p.pmid || '').trim(),
    doi: String(p.doi || '').trim(),
  };
}

function lookupOa(paper) {
  const input = normalizePaperInput(paper);
  if (!input.pmid && !input.doi) {
    return Promise.reject(new Error('缺少 PMID 或 DOI，无法查找开放获取全文'));
  }
  if (typeof wx === 'undefined' || !wx.cloud || typeof wx.cloud.callFunction !== 'function') {
    return Promise.reject(new Error('当前环境不支持云函数，无法查找开放获取全文'));
  }
  const app = typeof getApp === 'function' ? getApp() : null;
  if (app && app.globalData && app.globalData.cloudReady === false) {
    return Promise.reject(new Error('云开发尚未初始化，无法查找开放获取全文'));
  }
  return new Promise(function (resolve, reject) {
    wx.cloud.callFunction({
      name: 'medImport',
      data: { action: 'oaSearch', pmid: input.pmid, doi: input.doi },
      success: function (res) {
        const r = res && res.result;
        if (r && r.ok) {
          resolve(Object.assign({}, r, {
            candidates: Array.isArray(r.candidates) ? r.candidates : [],
            abstract: String(r.abstract || ''),
          }));
          return;
        }
        const err = new Error((r && r.error) || '开放获取全文查询失败');
        err.code = (r && r.code) || 'OA_LOOKUP_FAILED';
        reject(err);
      },
      fail: function (err) {
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('FunctionName') >= 0 || msg.indexOf('not found') >= 0) {
          reject(new Error('云函数 medImport 尚未部署 oaSearch 接口，请先部署云函数'));
        } else if (msg.indexOf('timeout') >= 0) {
          reject(new Error('开放获取全文查询超时，请稍后重试'));
        } else {
          reject(new Error('开放获取全文查询失败：' + (msg || '请检查网络后重试')));
        }
      },
    });
  });
}

export default {
  lookupOa: lookupOa,
};

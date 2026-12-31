// 多服务商 AI 接口：腾讯云 CloudBase 成长计划（wx.cloud.extend.AI）/ 火山方舟（豆包）/ 智谱 BigModel / DeepSeek / 自定义
import sync from '../../services/sync.js';

const PROVIDERS = [
  {
    id: 'cloudbase',
    name: '腾讯云 CloudBase（成长计划）',
    short: '成长计划',
    badge: '免 Key 免费',
    baseUrl: 'https://med-cabin-d4ge2uvfy41e2e806.api.tcloudbasegateway.com/v1/ai/cloudbase',
    consoleUrl: 'https://tcb.cloud.tencent.com/dev?envId=med-cabin-d4ge2uvfy41e2e806',
    domain: '',
    noKey: true,
    cloudAI: true,
    models: [
      { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', desc: '成长计划免费额度 · 问答推荐', free: true },
      { id: 'hy4-flash', name: '混元 Hy4 Flash', desc: '成长计划免费额度 · 快速稳定', free: true },
      { id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1017', desc: '成长计划免费额度 · 响应最快', free: true },
      { id: 'hy4', name: '混元 Hy4', desc: '成长计划免费额度 · 效果更强但较慢', free: true },
    ],
    guide: [
      '使用「小程序成长计划」赠送的 Token 额度，无需填写 API Key，也无需配置 request 合法域名。',
      '小程序通过官方 wx.cloud.extend.AI.createModel("cloudbase") 调用（基础库 3.15.1+），属于平台认可的小程序来源，直接抵扣成长计划免费额度。',
      '成长计划 API Key 仅用于云开发 SDK / AI 工具；直接发 HTTP 请求会返回 AI_CHANNEL_NOT_ALLOWED，因此小程序端不走 HTTP 使用该 Key。',
      '当前可抵扣模型：hy4-flash、hy4、deepseek-v4.1-flash、deepseek-v4.1-flash-1017。',
    ],
  },
  {
    id: 'ark',
    name: '火山方舟（豆包）',
    short: '火山方舟',
    badge: '默认推荐',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    consoleUrl: 'https://console.volcengine.com/ark',
    domain: 'https://ark.cn-beijing.volces.com',
    models: [
      { id: 'doubao-seed-evolving', name: 'Doubao Seed Evolving', desc: '已开通 · 文本/图片 · 1M 上下文 · 支持直连与云端代理' },
    ],
    visionModel: 'doubao-seed-evolving',
    guide: [
      '① 打开火山方舟控制台 https://console.volcengine.com/ark 注册登录并完成实名认证；',
      '② 在控制台「开通管理 / 模型」确认要用的模型（如 doubao-seed-evolving）已开通；',
      '③ 进入「API Key 管理」创建 API Key 并复制；',
      '④ 回到本页把 Key 粘贴到「API Key」输入框，点「保存」→「测试连接」；',
      '⑤ 不想自备 Key：可开启下方「云端代理」并填写作者提供的代理口令（关注作者公众号发送「小程序API」获取），由云端使用已配置的豆包模型代调。',
    ],
  },
  {
    id: 'zhipu',
    name: '智谱 BigModel',
    short: '智谱 GLM',
    badge: '免费推荐',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    consoleUrl: 'https://open.bigmodel.cn',
    domain: 'https://open.bigmodel.cn',
    models: [
      { id: 'glm-4.7-flash', name: 'GLM-4.7-Flash', desc: '长期免费 · 200K 上下文 · 日常问答推荐', free: true },
      { id: 'glm-4.6v-flash', name: 'GLM-4.6V-Flash', desc: '长期免费 · 视觉模型 · 可识别图片文字', free: true },
    ],
    visionModel: 'glm-4.6v-flash',
    guide: [
      '① 打开智谱开放平台 https://open.bigmodel.cn 注册登录并完成实名认证；',
      '② 进入控制台「API Keys」页面，创建并复制自己的 API Key；',
      '③ 把 Key 粘贴到上方「API Key」输入框，点「保存」→「测试连接」即可使用自己的额度；',
      '④ 游客模式免 Key：选择智谱免费模型（GLM-4.7-Flash / GLM-4.6V-Flash）且不填 API Key 时，默认使用作者提供的云端免费额度（由云函数安全代理，密钥不会下发到客户端、不会在界面显示）；填入自己的 Key 则优先用你自己的；',
      '⑤ 网页版浏览器直连 open.bigmodel.cn 可能被跨域（CORS）拦截：网页端可使用云端免费通道，或改用火山方舟 / DeepSeek 直连。',
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    short: 'DeepSeek',
    badge: '按量计费',
    baseUrl: 'https://api.deepseek.com',
    consoleUrl: 'https://platform.deepseek.com',
    domain: 'https://api.deepseek.com',
    models: [
      { id: 'deepseek-chat', name: 'deepseek-chat', desc: '响应快，适合日常问答与原文核对' },
      { id: 'deepseek-reasoner', name: 'deepseek-reasoner', desc: '深度推理，复杂问题更稳，耗时更长' },
    ],
    guide: [
      '① 打开 DeepSeek 开放平台 https://platform.deepseek.com 注册登录；',
      '② 进入「API keys」页面，创建并复制 API Key；',
      '③ 把 Key 粘贴到上方「API Key」输入框，点「保存」→「测试连接」；',
      '④ 网页版 / 桌面端 / 安卓端均可直连 DeepSeek 接口；如遇余额不足或网络异常，可改用火山方舟或智谱免费模型。',
    ],
  },
  {
    id: 'custom',
    name: '自定义（OpenAI 兼容）',
    short: '自定义模型',
    badge: '进阶',
    baseUrl: '',
    consoleUrl: '',
    domain: '',
    models: [],
    custom: true,
    guide: [
      '① 适用于硅基流动、阿里云百炼、腾讯混元等 OpenAI 兼容接口；',
      '② 填写 Base URL（例如 https://api.siliconflow.cn/v1）和模型 ID；',
      '③ 把对应平台的 API Key 粘贴到上方「API Key」，点「保存」→「测试连接」；',
      '④ 网页版需目标接口允许跨域（CORS），否则请在桌面端 / 安卓端使用，或换用支持跨域的接口。',
    ],
  },
];

function getProvider(id) {
  for (let i = 0; i < PROVIDERS.length; i++) {
    if (PROVIDERS[i].id === id) return PROVIDERS[i];
  }
  // 兜底与 store.DEFAULT_SETTINGS.provider 保持一致
  for (let i = 0; i < PROVIDERS.length; i++) {
    if (PROVIDERS[i].id === 'ark') return PROVIDERS[i];
  }
  return PROVIDERS[0];
}

function providerLabel(settings) {
  return getProvider(settings && settings.provider).short;
}

function resolveModel(settings) {
  const p = getProvider(settings && settings.provider);
  if (p.custom) return (settings && settings.model) || '';
  const wanted = settings && settings.model;
  for (let i = 0; i < p.models.length; i++) {
    if (p.models[i].id === wanted) return p.models[i].id;
  }
  return p.models.length ? p.models[0].id : '';
}

function resolveBaseUrl(settings) {
  const p = getProvider(settings && settings.provider);
  if (p.custom) return String((settings && settings.baseUrl) || '').trim().replace(/\/+$/, '');
  return p.baseUrl;
}

// 游客模式 · 智谱免费模型：默认走云端免费通道（作者提供的智谱免费额度，由云函数 medAi 用服务端 Key 安全代理）。
// 客户端不持有、不显示任何密钥；填入自己的 API Key 时优先用自己的 Key 直连；登录账号后不启用该通道。
const GUEST_FREE_MODEL_IDS = ['glm-4.7-flash', 'glm-4.6v-flash'];

function isGuestFreeModel(settings) {
  if (!settings) return false;
  const p = getProvider(settings.provider);
  if (p.id !== 'zhipu') return false;
  const rawModel = String(settings.model || '').trim() || (p.models[0] && p.models[0].id) || '';
  return GUEST_FREE_MODEL_IDS.indexOf(rawModel) >= 0;
}

function isGuestFreeActive(settings) {
  if (!isGuestFreeModel(settings)) return false;
  if (String((settings && settings.apiKey) || '').trim()) return false;
  let loggedIn = false;
  try { loggedIn = !!(sync.getState && sync.getState().loggedIn); } catch (e) { loggedIn = false; }
  return !loggedIn;
}

function endpoint(settings) {
  const base = resolveBaseUrl(settings);
  if (!base) return '';
  return base + '/chat/completions';
}

// 当前配置是否支持图片文字识别（智谱 GLM-4.6V-Flash / 火山方舟 doubao-seed-evolving）
function canVision(settings) {
  if (!settings) return false;
  const p = getProvider(settings.provider);
  const proxyReady = !!(settings.cloudProxy && String(settings.proxyToken || '').trim());
  if (p.id === 'ark') return !!(proxyReady || (settings.apiKey && String(settings.apiKey).trim()));
  if (p.id === 'zhipu') {
    if (isGuestFreeActive(settings)) return true; // 游客免费通道包含视觉模型 glm-4.6v-flash
    return !!(settings.apiKey && String(settings.apiKey).trim());
  }
  return false;
}

function hostOf(url) {
  return String(url || '').replace(/^https?:\/\//, '').split('/')[0];
}

function friendlyError(statusCode, data, url) {
  const raw = data && data.error;
  const msg = (raw && (raw.message || raw.msg)) || (typeof data === 'string' ? data : '') || '';
  if (statusCode === 401) return 'API Key 无效或已过期，请到「我的 → AI 模型设置」中检查';
  if (statusCode === 402) return '账户余额不足或服务未开通，请到服务商控制台检查';
  if (statusCode === 429) return '请求过于频繁或免费额度暂时用尽，请稍后再试';
  if (statusCode === 400 || statusCode === 422) return '请求参数有误：' + (msg || '请检查模型名称和 Base URL');
  if (statusCode === 403) return '没有调用权限：' + (msg || '请检查 API Key 权限或实名认证状态');
  if (statusCode >= 500) return 'AI 服务暂时不可用，请稍后重试';
  return msg || 'AI 请求失败（' + statusCode + '）';
}

function networkError(err, url) {
  const m = (err && err.errMsg) || '';
  if (m.indexOf('timeout') >= 0) return '请求超时了，请检查网络后重试';
  if (m.indexOf('domain list') >= 0) {
    const host = hostOf(url);
    return '请求域名未配置：请在小程序后台把 https://' + host + ' 加入 request 合法域名（开发工具中可勾选「不校验合法域名」）';
  }
  return '网络请求失败，请检查网络连接后重试';
}

// 通过云函数 medAi 代理调用：云端 Key 留在云函数环境变量，本机不暴露密钥；
// 匿名调用必须携带代理口令（settings.proxyToken，由作者通过公众号发放）。
function chatViaCloud(options) {
  const settings = options.settings || {};
  const provider = getProvider(settings.provider);
  const model = options.model || resolveModel(settings);
  const proxyToken = String(settings.proxyToken || '').trim();
  return new Promise(function (resolve, reject) {
    if (!wx.cloud || !wx.cloud.callFunction) {
      reject(new Error('当前环境不支持云函数调用'));
      return;
    }
    if (!proxyToken) {
      reject(new Error('尚未填写云端代理口令：请到「我的 → 设置 → AI 模型设置」开启「云端代理」并填写口令（关注公众号并发送「小程序API」可获取）'));
      return;
    }
    wx.cloud.callFunction({
      name: 'medAi',
      data: {
        action: 'chat',
        provider: provider.id,
        model: model,
        messages: options.messages,
        proxyToken: proxyToken,
        apiKey: String(settings.apiKey || '').trim(),
        baseUrl: provider.custom ? resolveBaseUrl(settings) : '',
        maxTokens: options.maxTokens,
        temperature: options.temperature,
        json: options.json,
        timeout: options.timeout,
      },
      success: function (res) {
        const r = res && res.result;
        if (r && r.ok && typeof r.content === 'string') {
          resolve({
            content: r.content,
            usage: r.usage || null,
            model: r.model || model,
            engine: r.engine || providerLabel(settings),
          });
        } else {
          const err = new Error((r && r.error) || '云函数返回异常，请检查 medAi 部署状态');
          if (r && r.code) err.code = r.code;
          reject(err);
        }
      },
      fail: function (err) {
        const msg = (err && err.errMsg) || '请检查云开发环境与 medAi 部署';
        const isTimeout = msg.indexOf('TIME_LIMIT_EXCEEDED') >= 0 || msg.indexOf('TIMEOUT') >= 0 || msg.indexOf('超时') >= 0;
        if (isTimeout && String(settings.apiKey || '').trim()) {
          // 云端代理超时且本机有 Key 时自动回退到直连
          chatDirect(options).then(resolve, reject);
        } else if (isTimeout) {
          reject(new Error('云端代理响应超时：请稍后重试，或在设置中关闭「云端代理」改用本机 API Key 直连'));
        } else {
          reject(new Error('云函数调用失败：' + msg));
        }
      },
    });
  });
}

// 通过微信官方 wx.cloud.extend.AI 调用成长计划免费额度（无需 API Key，不走 HTTP 合法域名）
function chatViaCloudAI(options) {
  const settings = options.settings || {};
  const model = options.model || resolveModel(settings);
  if (!wx.cloud || !wx.cloud.extend || !wx.cloud.extend.AI || typeof wx.cloud.extend.AI.createModel !== 'function') {
    return Promise.reject(new Error('当前微信基础库不支持云开发 AI，请升级微信版本或切换到其他服务商'));
  }
  return new Promise(function (resolve, reject) {
    let aiModel;
    try {
      aiModel = wx.cloud.extend.AI.createModel('cloudbase');
    } catch (e) {
      reject(new Error('云开发 AI 初始化失败：' + ((e && e.message) || String(e))));
      return;
    }
    const req = { model: model, messages: options.messages, thinking: { type: 'disabled' } };
    if (options.json) req.response_format = { type: 'json_object' };
    if (options.maxTokens) req.max_tokens = options.maxTokens;
    if (options.temperature !== undefined) req.temperature = options.temperature;

    let settled = false;
    const timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      reject(new Error('成长计划响应超时，请稍后重试或切换模型'));
    }, options.timeout || 90000);

    function done(fn, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    }

    try {
      Promise.resolve(aiModel.generateText(req)).then(function (r) {
        const choice = r && r.choices && r.choices[0];
        const content = (choice && choice.message && choice.message.content) || r.text;
        if (typeof content !== 'string' || !content) {
          done(reject, new Error('AI 返回了空内容，请稍后重试'));
        } else {
          done(resolve, {
            content: content,
            usage: r.usage || null,
            model: r.model || model,
            engine: '成长计划',
          });
        }
      }, function (err) {
        done(reject, new Error('成长计划调用失败：' + ((err && err.message) || String(err))));
      });
    } catch (e) {
      done(reject, new Error('成长计划调用失败：' + ((e && e.message) || String(e))));
    }
  });
}

// 游客模式智谱免费通道：调用云函数 medAi 的公开免费通道（provider=zhipu + guestFree:true + 免费模型），
// 云端使用作者配置的智谱 Key 代调；请求里不携带任何 API Key / 代理口令，客户端也无法读取云端密钥。
function chatViaGuestCloud(options) {
  const settings = options.settings || {};
  const model = options.model || resolveModel(settings);
  return new Promise(function (resolve, reject) {
    if (!wx.cloud || !wx.cloud.callFunction) {
      reject(new Error('当前环境不支持云端免费通道调用'));
      return;
    }
    wx.cloud.callFunction({
      name: 'medAi',
      data: {
        action: 'chat',
        provider: 'zhipu',
        model: model,
        messages: options.messages,
        guestFree: true,
        maxTokens: options.maxTokens,
        temperature: options.temperature,
        json: options.json,
        timeout: options.timeout,
      },
      success: function (res) {
        const r = res && res.result;
        if (r && r.ok && typeof r.content === 'string') {
          resolve({
            content: r.content,
            usage: r.usage || null,
            model: r.model || model,
            engine: r.engine || '智谱 GLM（游客免费通道）',
          });
        } else {
          const err = new Error((r && r.error) || '云端免费通道返回异常，请稍后重试');
          if (r && r.code) err.code = r.code;
          reject(err);
        }
      },
      fail: function (err) {
        const msg = (err && err.errMsg) || '请检查网络';
        if (msg.indexOf('TIME_LIMIT_EXCEEDED') >= 0 || msg.indexOf('TIMEOUT') >= 0 || msg.indexOf('超时') >= 0) {
          reject(new Error('云端免费通道响应超时，请稍后重试，或在设置中填写自己的 API Key'));
        } else {
          reject(new Error('云端免费通道调用失败：' + msg));
        }
      },
    });
  });
}

// 返回 { content, usage, model }
function chat(options) {
  const settings = options.settings || {};
  const provider = getProvider(settings.provider);
  if (provider.cloudAI) {
    return chatViaCloudAI(options);
  }
  if (isGuestFreeActive(settings)) {
    return chatViaGuestCloud(options);
  }
  if (settings.cloudProxy && wx.cloud) {
    return chatViaCloud(options);
  }
  return chatDirect(options);
}

function chatDirect(options) {
  const settings = options.settings || {};
  const provider = getProvider(settings.provider);
  const apiKey = String(settings.apiKey || '').trim();
  const model = options.model || resolveModel(settings);
  const url = endpoint(settings);
  if (!apiKey) return Promise.reject(new Error('请先在「我的 → AI 模型设置」中填写 API Key'));
  if (!url) return Promise.reject(new Error('请先在设置中填写 Base URL'));
  if (!model) return Promise.reject(new Error('请先在设置中选择或填写模型'));

  const isReasoner = model === 'deepseek-reasoner';
  const body = {
    model: model,
    messages: options.messages,
    stream: false,
  };
  if (options.maxTokens) body.max_tokens = options.maxTokens;
  if (!isReasoner) {
    body.temperature = options.temperature === undefined ? 0.1 : options.temperature;
    if (options.json && (provider.id === 'deepseek' || provider.id === 'ark' || provider.id === 'zhipu')) {
      body.response_format = { type: 'json_object' };
    }
  }
  if (provider.id === 'zhipu' || provider.id === 'ark') {
    body.thinking = { type: 'disabled' };
  }

  return new Promise(function (resolve, reject) {
    wx.request({
      url: url,
      method: 'POST',
      timeout: options.timeout || 90000,
      header: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      data: body,
      success: function (res) {
        const data = res.data || {};
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const choice = data.choices && data.choices[0];
          const content = choice && choice.message && choice.message.content;
          if (typeof content !== 'string' || !content) {
            reject(new Error('AI 返回了空内容，请稍后重试'));
            return;
          }
          resolve({ content: content, usage: data.usage || null, model: data.model || model });
        } else {
          reject(new Error(friendlyError(res.statusCode, data, url)));
        }
      },
      fail: function (err) {
        reject(new Error(networkError(err, url)));
      },
    });
  });
}

function testKey(settings) {
  return chat({
    settings: settings,
    messages: [
      { role: 'system', content: 'You are a connection tester. Reply with OK only.' },
      { role: 'user', content: 'Reply with OK' },
    ],
    maxTokens: 8,
    temperature: 0,
    timeout: 30000,
  }).then(function (res) {
    return { ok: true, reply: res.content };
  });
}

// 用视觉模型逐字转录图片文字（智谱 GLM-4.6V-Flash / 火山方舟 doubao-seed-evolving）
function visionOcr(options) {
  const settings = options.settings || {};
  const provider = getProvider(settings.provider);
  if (provider.id !== 'zhipu' && provider.id !== 'ark') {
    return Promise.reject(new Error('当前服务商不支持图片识别，请切换到智谱 BigModel 或火山方舟'));
  }
  const fs = wx.getFileSystemManager();
  let base64 = '';
  try {
    base64 = fs.readFileSync(options.imagePath, 'base64');
  } catch (e) {
    return Promise.reject(new Error('读取图片失败'));
  }
  if (!base64) return Promise.reject(new Error('读取图片失败'));
  const mime = options.mime || 'image/jpeg';
  const dataUrl = 'data:' + mime + ';base64,' + base64;
  return chat({
    settings: settings,
    model: provider.visionModel,
    messages: [
      { role: 'system', content: '你是严谨的教材文字转录助手，只做逐字转录，不编造内容。' },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: dataUrl } },
          {
            type: 'text',
            text: '请逐字转录这张图片中的全部文字，保持原有顺序、段落和编号。只输出转录出的文字，不要解释、不要总结、不要添加图片中没有的内容。如果图片里没有可读文字，只输出“未识别到文字”。',
          },
        ],
      },
    ],
    maxTokens: 3000,
    temperature: 0.1,
    timeout: 60000,
  }).then(function (res) {
    return res.content;
  });
}

export default {
  PROVIDERS: PROVIDERS,
  getProvider: getProvider,
  providerLabel: providerLabel,
  resolveModel: resolveModel,
  resolveBaseUrl: resolveBaseUrl,
  endpoint: endpoint,
  isGuestFreeModel: isGuestFreeModel,
  isGuestFreeActive: isGuestFreeActive,
  canVision: canVision,
  chat: chat,
  testKey: testKey,
  visionOcr: visionOcr,
};

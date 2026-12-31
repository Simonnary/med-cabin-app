// 功能开关（APP 端固定为 full 完整 AI 版；小程序端 lite 见 miniprogram/utils/features.js）
//
// 背景：微信个人主体小程序不开放「深度合成 > AI 问答」类目，审核要求变更为企业主体，
// 因此小程序默认走 lite 模式——关闭全部生成式 AI 能力（问答、AI 翻译/亮点、图片识字、
// 实时 AI 出题、AI 模型设置），只保留不生成内容的教材知识、云端题库、资料库本地解析与
// 文献元数据查询；完整 AI 能力在独立 APP 中提供，两端共用 CloudBase 云函数与云端数据。
//
// 切换方式：把 MODE 改为 'full' 即可恢复页面上所有 AI 入口（需先取得企业主体 +
// 深度合成算法备案，或用第三方模型备案 + 合作协议）。页面只读取布尔值，不要写死文案。
const MODE = 'full'; // lite = 无生成式 AI（当前上架审核版）；full = 含 AI 问答
const IS_FULL = MODE === 'full';

const FLAGS = {
  mode: MODE,
  ai: IS_FULL, // 大模型调用总开关
  chat: IS_FULL, // 知识库 / 资料库问答页
  chatExport: IS_FULL, // 问答汇总导出分享（依赖问答内容）
  ocr: IS_FULL, // 图片上传后自动识别文字
  litAi: IS_FULL, // 文献标题中文翻译、单篇 AI 亮点
  quizAi: IS_FULL, // 刷题实时 AI 出题兜底（预生成题库不受影响）
  aiSettings: IS_FULL, // 「AI 模型设置」入口（文献指标 Key 设置仍保留）
};

function isOn(key) {
  return !!FLAGS[key];
}

export default {
  MODE: MODE,
  FLAGS: FLAGS,
  isOn: isOn,
};

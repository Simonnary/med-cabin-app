// 功能开关（APP 端固定为 full 完整 AI 版；小程序端 lite 见 miniprogram/utils/features.js）
//
// 背景：微信个人主体小程序不开放「深度合成 > AI 问答」类目，审核要求变更为企业主体，
// 因此小程序默认走 lite 模式——关闭全部生成式 AI 能力（问答、AI 翻译/亮点、图片识字、
// 实时 AI 出题、AI 模型设置），只保留不生成内容的教材知识、云端题库、资料库本地解析与
// 文献元数据查询；完整 AI 能力在独立 APP 中提供，两端共用 CloudBase 云函数与云端数据。
//
// 当前为 lite（无 AI）上架版：问答/检索页已从 app.json 移除并排除出上传包，
// AI 翻译、AI 解读、OCR、AI 设置等入口已从活跃页面清理；只保留学科要点、刷题、实验、
// 文献题录/指标/OA 入口与个人资料库本地检索。完整 AI 能力在独立 APP 中提供。
// 本开关仅用于兼容旧页面条件判断，不要在小程序里重新开启，否则会触发审核的 AI 类目/资质要求。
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

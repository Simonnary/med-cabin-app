// 把用户对某条回答的反馈提交给作者：走云函数 medImport 的 feedback action 写入云存储 feedback/ 前缀。
// 只上传问题、回答摘要、反馈文字与模型信息，不含 API Key / 代理口令 / 个人身份信息。
import { callFunction } from '../platform/cloud.js';

export async function submitAuthorFeedback(entry) {
  const e = entry || {};
  const payload = {
    action: 'feedback',
    id: e.id,
    target: e.target || 'author',
    useful: e.useful === true ? true : (e.useful === false ? false : null),
    question: String(e.question || ''),
    answer: String(e.answer || ''),
    note: String(e.note || ''),
    model: String(e.model || ''),
    engine: String(e.engine || ''),
    scopeDocId: String(e.scopeDocId || ''),
    platform: 'app',
  };
  const r = await callFunction('medImport', payload, { timeout: 20000 });
  if (!r || !r.ok) throw new Error((r && r.error) || '反馈提交失败');
  return r;
}

export default { submitAuthorFeedback };

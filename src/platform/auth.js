// 云端账号（CloudBase Auth · 邮箱验证码免密码）
// 游客模式不需要登录；正式账号输入邮箱收验证码，首次登录自动注册，网页/电脑/安卓共用同一 CloudBase UID。
// 说明：CloudBase 环境为国内站 ap-shanghai，登录方式需在云端开启「邮箱登录」（已开启）。
import { getCloudConfig } from './cloud.js';

let sdkPromise = null;
let appInstance = null;
let pendingVerify = null; // signInWithOtp 返回的 verifyOtp 回调（已绑定 messageId）
let pendingEmail = '';

function loadSdk() {
  if (!sdkPromise) {
    sdkPromise = import('./cloudbase-sdk.js').then((m) => (m && m.default) || m);
  }
  return sdkPromise;
}

export function isValidEmail(email) {
  const s = String(email || '').trim();
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s) && s.length <= 254;
}

function friendlyError(error, fallback) {
  const msg = String((error && (error.message || error.error_description || error.code)) || '').trim();
  if (!msg) return fallback || '操作失败，请稍后重试';
  if (/invalid.*(token|otp|code)|token.*(expired|invalid)|验证码.*(错误|过期)/i.test(msg)) return '验证码错误或已过期，请重新获取';
  if (/rate|too many|频繁|limit exceeded/i.test(msg)) return '操作过于频繁，请稍后再试';
  if (/network|fetch|timeout|超时/i.test(msg)) return '网络异常，请检查网络后重试';
  if (/provider.*not found|email.*not.*(enabled|configured|found)/i.test(msg)) return '云端邮箱登录通道未就绪（' + msg + '）';
  return msg;
}

async function ensureApp() {
  if (appInstance) return appInstance;
  const cfg = getCloudConfig();
  if (!cfg.apiKey) throw new Error('当前版本未配置云端访问密钥，无法使用账号登录');
  const cloudbase = await loadSdk();
  appInstance = cloudbase.init({
    env: cfg.envId,
    region: 'ap-shanghai',
    accessKey: cfg.apiKey,
    auth: { detectSessionInUrl: false },
  });
  return appInstance;
}

export async function getSessionState() {
  try {
    const app = await ensureApp();
    const res = await app.auth().getSession();
    const session = res && res.data && res.data.session;
    if (!session || !session.user) return { loggedIn: false, uid: '', email: '' };
    return {
      loggedIn: true,
      uid: String(session.user.id || ''),
      email: String(session.user.email || ''),
    };
  } catch (e) {
    return { loggedIn: false, uid: '', email: '', error: friendlyError(e, '读取登录状态失败') };
  }
}

export async function getAccessToken() {
  const app = await ensureApp();
  const res = await app.auth().getSession();
  const session = res && res.data && res.data.session;
  return (session && session.access_token) || '';
}

// 发送邮箱验证码；首次登录的邮箱由 CloudBase 自动创建账号（无需密码）
export async function sendEmailCode(email) {
  const addr = String(email || '').trim().toLowerCase();
  if (!isValidEmail(addr)) throw new Error('请输入正确的邮箱地址');
  const app = await ensureApp();
  const res = await app.auth().signInWithOtp({ email: addr });
  if (res && res.error) throw new Error(friendlyError(res.error, '发送验证码失败'));
  const data = res && res.data;
  if (!data || typeof data.verifyOtp !== 'function') throw new Error('发送验证码失败，请稍后重试');
  pendingVerify = data.verifyOtp;
  pendingEmail = addr;
  return { email: addr };
}

export async function verifyEmailCode(code) {
  const token = String(code || '').trim();
  if (!/^\d{4,8}$/.test(token)) throw new Error('请输入邮箱收到的验证码');
  if (!pendingVerify) throw new Error('请先获取邮箱验证码');
  const res = await pendingVerify({ token: token });
  if (res && res.error) throw new Error(friendlyError(res.error, '验证码校验失败'));
  const session = res && res.data && res.data.session;
  if (!session || !session.user) throw new Error('登录失败，请重新获取验证码');
  const state = {
    uid: String(session.user.id || ''),
    email: String(session.user.email || pendingEmail || ''),
  };
  pendingVerify = null;
  return state;
}

export async function hasPendingCode() {
  return !!(pendingVerify && pendingEmail);
}

export async function signOut() {
  pendingVerify = null;
  pendingEmail = '';
  try {
    const app = await ensureApp();
    await app.auth().signOut();
  } catch (e) { /* ignore */ }
}

export default {
  isValidEmail,
  getSessionState,
  getAccessToken,
  sendEmailCode,
  verifyEmailCode,
  hasPendingCode,
  signOut,
};

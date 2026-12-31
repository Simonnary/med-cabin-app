// API 配置端到端加密（WebCrypto）：PBKDF2-SHA256 派生 AES-256-GCM 密钥，密文才上传云端。
// 云端 PG 表 user_sync 的 api_creds 模块只保存 { v, alg, kdf, iter, salt, iv, ct, updatedAt }，
// 不含任何明文 Key；解密只在本机用用户输入的「同步密码」完成（密码不通过网络发送、不落盘）。
// 本机缓存的只是派生后的密钥材料（med_sync_creds_key_v1，按账号 UID 隔离），方便下次登录自动解密。
import { bytesToBase64, base64ToBytes, isCredBlob } from './sync-core.js';

const ALG = 'AES-256-GCM';
const KDF = 'PBKDF2-SHA256';
const DEFAULT_ITER = 120000;
const MIN_ITER = 10000;
const AAD = 'med-cabin-api-creds-v1';

function getCrypto() {
  const c = (typeof globalThis !== 'undefined' && (globalThis.crypto || globalThis.msCrypto)) || null;
  if (!c || !c.subtle || typeof c.getRandomValues !== 'function') {
    throw new Error('当前环境不支持加密存储（需要 HTTPS 或 localhost）');
  }
  return c;
}

function utf8(str) {
  return new TextEncoder().encode(String(str));
}

async function deriveKeyBytes(passphrase, saltBytes, iterations) {
  const c = getCrypto();
  const base = await c.subtle.importKey('raw', utf8(passphrase), 'PBKDF2', false, ['deriveBits']);
  const bits = await c.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: iterations, hash: 'SHA-256' },
    base,
    256
  );
  return new Uint8Array(bits);
}

async function importAes(rawBytes) {
  const c = getCrypto();
  return c.subtle.importKey('raw', rawBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function normalizeIter(n) {
  const v = Number(n);
  return isFinite(v) && v >= MIN_ITER ? Math.floor(v) : DEFAULT_ITER;
}

// 生成新的密钥材料（随机 16 字节 salt + PBKDF2 派生 256 位密钥），返回可持久化的 base64 结构
export async function createKeyMaterial(passphrase, iterations) {
  const pass = String(passphrase || '');
  if (pass.length < 6) throw new Error('同步密码至少 6 位');
  const c = getCrypto();
  const iter = normalizeIter(iterations);
  const salt = c.getRandomValues(new Uint8Array(16));
  const keyBytes = await deriveKeyBytes(pass, salt, iter);
  return { salt: bytesToBase64(salt), iter: iter, key: bytesToBase64(keyBytes) };
}

export function isKeyMaterial(m) {
  return !!(m && typeof m === 'object'
    && typeof m.salt === 'string' && m.salt
    && typeof m.key === 'string' && m.key
    && Number(m.iter) >= MIN_ITER);
}

export async function encryptCreds(payload, material, updatedAt) {
  if (!isKeyMaterial(material)) throw new Error('缺少同步加密密钥，请先设置同步密码');
  const c = getCrypto();
  const key = await importAes(base64ToBytes(material.key));
  const iv = c.getRandomValues(new Uint8Array(12));
  const plain = utf8(JSON.stringify(payload === undefined ? null : payload));
  const cipher = await c.subtle.encrypt(
    { name: 'AES-GCM', iv: iv, additionalData: utf8(AAD) },
    key,
    plain
  );
  return {
    v: 1,
    alg: ALG,
    kdf: KDF,
    iter: normalizeIter(material.iter),
    salt: material.salt,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipher)),
    updatedAt: Number(updatedAt) || Date.now(),
  };
}

export async function decryptCreds(blob, material) {
  if (!isCredBlob(blob)) throw new Error('云端 API 加密配置格式不正确');
  if (!isKeyMaterial(material)) throw new Error('本机尚未解锁同步密码');
  const c = getCrypto();
  const key = await importAes(base64ToBytes(material.key));
  const decrypted = await c.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(blob.iv), additionalData: utf8(AAD) },
    key,
    base64ToBytes(blob.ct)
  );
  const text = new TextDecoder().decode(new Uint8Array(decrypted));
  return JSON.parse(text);
}

// 用同步密码解密云端配置：成功返回 { payload, material }（material 可缓存到本机，后续自动同步不再输入密码）
export async function decryptWithPassphrase(blob, passphrase) {
  if (!isCredBlob(blob)) throw new Error('云端 API 加密配置格式不正确');
  const pass = String(passphrase || '');
  if (pass.length < 6) throw new Error('同步密码至少 6 位');
  const iter = normalizeIter(blob.iter);
  const salt = base64ToBytes(blob.salt);
  const keyBytes = await deriveKeyBytes(pass, salt, iter);
  const material = { salt: blob.salt, iter: iter, key: bytesToBase64(keyBytes) };
  try {
    const payload = await decryptCreds(blob, material);
    return { payload: payload, material: material };
  } catch (e) {
    throw new Error('同步密码错误，请重试');
  }
}

export default {
  createKeyMaterial,
  isKeyMaterial,
  isCredBlob,
  encryptCreds,
  decryptCreds,
  decryptWithPassphrase,
};

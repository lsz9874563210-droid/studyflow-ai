/**
 * 轻量本地加密：用于本地存储 API Key 的“密文化”。
 * 说明：这是防止明文直读的轻量混淆，并非端到端加密；真正的密钥安全依赖用户本机环境。
 * 严禁把真实 API Key 硬编码进源码或提交到 Git。
 */

const APP_KEY = 'studyflow-ai-local-v1::do-not-use-as-real-security'

function toBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str)
}

function fromBytes(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes)
}

function xor(input: Uint8Array, key: Uint8Array): Uint8Array {
  const out = new Uint8Array(input.length)
  for (let i = 0; i < input.length; i++) {
    out[i] = input[i] ^ key[i % key.length]
  }
  return out
}

export function encryptApiKey(plain: string): string {
  if (!plain) return ''
  const bytes = xor(toBytes(plain), toBytes(APP_KEY))
  // 转为 base64 字符串存储
  let binary = ''
  bytes.forEach((b) => (binary += String.fromCharCode(b)))
  return btoa(binary)
}

export function decryptApiKey(cipher: string): string {
  if (!cipher) return ''
  try {
    const binary = atob(cipher)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return fromBytes(xor(bytes, toBytes(APP_KEY)))
  } catch {
    return ''
  }
}

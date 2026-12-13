/*
 * StudyFlow AI 离线 App Shell Service Worker
 * 策略：
 * - 应用外壳与同源静态资源：Stale-While-Revalidate / Cache-First
 * - 页面导航：Network-First，断网时回退缓存 index.html
 * - 跨域请求（DeepSeek / 阿里云百炼 / Supabase 等）与同源 /api/ 代理一律直连网络，绝不缓存
 */
const SHELL_CACHE = 'studyflow-shell-v1'
const RUNTIME_CACHE = 'studyflow-runtime-v1'

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './logo.svg',
  './icon-192.png',
  './icon-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  // 跨域（大模型接口、Supabase 同步）始终走 Network-Only，不进缓存
  if (url.origin !== self.location.origin) return

  // 同源服务端代理（公共体验额度查询与转发）必须实时走网络，绝不缓存
  if (url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          void caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy))
          return response
        })
        .catch(async () => {
          const cached = await caches.match(request)
          return cached || (await caches.match('./index.html')) || (await caches.match('./'))
        }),
    )
    return
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone()
            void caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        })
        .catch(() => cached)
      return cached || network
    }),
  )
})

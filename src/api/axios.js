import axios from 'axios'
import {
  buildScopedCacheKey,
  clearAllPersistentCache,
  getCacheScope,
  getCachedEntry,
  setCachedEntry,
  touchCachedEntry,
} from './cacheStorage'

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

const api = axios.create({
  baseURL: BASE_URL,
  validateStatus: (status) => (status >= 200 && status < 300) || status === 304,
})

const NO_CACHE_PREFIXES = ['/auth', '/organizations/me']
const REALTIME_PREFIXES = ['/notifications', '/chat', '/leave']
const METADATA_PREFIXES = [
  '/classes',
  '/teachers',
  '/academics',
  '/students',
  '/admin/statistics/options',
  '/announcements',
  '/homework',
  '/schedules',
]
const STATS_PREFIXES = [
  '/admin/analytics',
  '/admin/reports/breakdown',
  '/admin/statistics',
  '/student/dashboard-stats',
  '/students/dashboard-stats',
  '/students/leaderboard',
  '/teachers/stats',
  '/attendance/stats',
  '/attendance/complaints/my',
  '/results',
]

const MAX_MEMORY_CACHE = 100
const getCache = new Map()
const inFlightGets = new Map()

function normalizePath(url) {
  return String(url || '').split('?')[0]
}

function matchesPrefix(cleanPath, prefix) {
  return cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
}

export function getCachePolicy(url, config = {}) {
  if (config?.noCache) {
    return { cacheable: false, freshForMs: 0, maxAgeMs: 0 }
  }

  const clean = normalizePath(url)
  if (NO_CACHE_PREFIXES.some((p) => matchesPrefix(clean, p))) {
    return { cacheable: false, freshForMs: 0, maxAgeMs: 0 }
  }

  let freshForMs = 30_000
  let maxAgeMs = 600_000

  if (
    STATS_PREFIXES.some((p) => matchesPrefix(clean, p)) ||
    /^\/students\/[^/]+\/stats$/.test(clean)
  ) {
    freshForMs = 60_000
    maxAgeMs = 900_000
  } else if (
    REALTIME_PREFIXES.some((p) => matchesPrefix(clean, p)) ||
    clean === '/attendance'
  ) {
    freshForMs = 0
    maxAgeMs = 300_000
  } else if (METADATA_PREFIXES.some((p) => matchesPrefix(clean, p))) {
    freshForMs = 120_000
    maxAgeMs = 1_800_000
  } else if (clean.startsWith('/attendance')) {
    freshForMs = 0
    maxAgeMs = 300_000
  }

  if (typeof config.freshForMs === 'number') freshForMs = config.freshForMs
  if (typeof config.maxAgeMs === 'number') maxAgeMs = config.maxAgeMs

  return { cacheable: true, freshForMs, maxAgeMs }
}

function getHeader(headers, name) {
  if (!headers) return undefined
  if (typeof headers.get === 'function') {
    const v = headers.get(name)
    if (v !== undefined && v !== null) return v
  }
  const lower = name.toLowerCase()
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === lower) return headers[k]
  }
  return undefined
}

function setHeader(headers, name, value) {
  if (!headers) return { [name]: value }
  if (typeof headers.set === 'function') {
    headers.set(name, value)
    return headers
  }
  headers[name] = value
  return headers
}

function deleteHeader(headers, name) {
  if (!headers) return
  if (typeof headers.delete === 'function') {
    headers.delete(name)
    return
  }
  const lower = name.toLowerCase()
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === lower) delete headers[k]
  }
}

function safeGetToken() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return null
    return localStorage.getItem('access_token')
  } catch {
    return null
  }
}

function safeGetRefreshToken() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return null
    return localStorage.getItem('refresh_token')
  } catch {
    return null
  }
}

function safeSetItem(k, v) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return
    localStorage.setItem(k, v)
  } catch {
    // Ignore storage restriction
  }
}

function safeRemoveItem(k) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return
    localStorage.removeItem(k)
  } catch {
    // Ignore storage restriction
  }
}

function safeClearStorage() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return
    localStorage.clear()
  } catch {
    // Ignore storage restriction
  }
}

function setMemoryEntry(key, entry) {
  if (getCache.has(key)) getCache.delete(key)
  getCache.set(key, entry)
  if (getCache.size > MAX_MEMORY_CACHE) {
    const oldestKey = getCache.keys().next().value
    if (oldestKey !== undefined) getCache.delete(oldestKey)
  }
}

function readCachedRecord(key, maxAgeMs) {
  const mem = getCache.get(key)
  if (mem) {
    if (Number.isFinite(maxAgeMs) && maxAgeMs >= 0 && Date.now() - mem.savedAt > maxAgeMs) {
      getCache.delete(key)
    } else {
      return mem
    }
  }
  const stored = getCachedEntry(key, maxAgeMs)
  if (stored) {
    setMemoryEntry(key, stored)
    return stored
  }
  return null
}

function writeCachedRecord(key, data, etag) {
  const record = {
    data,
    etag: etag || null,
    savedAt: Date.now(),
  }
  setMemoryEntry(key, record)
  setCachedEntry(key, record)
  return record
}

function touchCachedRecord(key, nextEtag) {
  const now = Date.now()
  const mem = getCache.get(key)
  if (mem) {
    mem.savedAt = now
    if (nextEtag) mem.etag = nextEtag
    setMemoryEntry(key, mem)
  }
  const touched = touchCachedEntry(key, nextEtag)
  if (touched && !mem) {
    setMemoryEntry(key, touched)
  }
  return mem || touched
}

export function clearApiCache() {
  getCache.clear()
  inFlightGets.clear()
  clearAllPersistentCache()
}

function ensureCacheMeta(config) {
  if (config._cacheMeta) return config._cacheMeta
  const scope = getCacheScope()
  const policy = getCachePolicy(config.url, config)
  const key = buildScopedCacheKey(config.url, config, scope)
  const meta = { key, cacheable: policy.cacheable, maxAgeMs: policy.maxAgeMs }
  config._cacheMeta = meta
  return meta
}

const rawGet = api.get.bind(api)
api.get = (url, config = {}) => {
  const scope = getCacheScope()
  const policy = getCachePolicy(url, config)
  const key = buildScopedCacheKey(url, config, scope)
  const forceRefresh =
    Boolean(config.forceRefresh) ||
    String(getHeader(config.headers, 'Cache-Control') || '').toLowerCase().includes('no-cache')

  if (policy.cacheable && !forceRefresh && policy.freshForMs > 0) {
    const hit = readCachedRecord(key, policy.maxAgeMs)
    if (hit && Date.now() - hit.savedAt < policy.freshForMs) {
      return Promise.resolve({
        status: 200,
        statusText: 'OK',
        headers: hit.etag ? { etag: hit.etag } : {},
        config: { ...config, url },
        data: hit.data,
        fromCache: true,
      })
    }
  }

  // Deduplicate identical concurrent GET requests within same scope
  const inFlightKey = `${key}|${forceRefresh ? '1' : '0'}`
  if (inFlightGets.has(inFlightKey)) {
    return inFlightGets.get(inFlightKey)
  }

  const nextConfig = {
    ...config,
    _cacheMeta: {
      key,
      cacheable: policy.cacheable,
      maxAgeMs: policy.maxAgeMs,
    },
  }

  const req = rawGet(url, nextConfig).finally(() => {
    inFlightGets.delete(inFlightKey)
  })

  inFlightGets.set(inFlightKey, req)
  return req
}

api.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase()
  if (method !== 'get' && method !== 'head' && method !== 'options') {
    // Any mutation invalidates cached GET responses so updates appear immediately.
    clearApiCache()
  }

  const token = safeGetToken()
  if (token) {
    config.headers = setHeader(config.headers, 'Authorization', `Bearer ${token}`)
  }

  if (method === 'get') {
    const meta = ensureCacheMeta(config)
    if (meta.cacheable && !config._omitIfNoneMatch) {
      const cached = readCachedRecord(meta.key, meta.maxAgeMs)
      if (cached?.etag) {
        config.headers = setHeader(config.headers, 'If-None-Match', cached.etag)
      }
    } else if (config._omitIfNoneMatch) {
      deleteHeader(config.headers, 'If-None-Match')
    }
  }

  return config
})

// Multiple requests can 401 at once on page load (chat, analytics, notifications, etc.
// all fire in parallel). The backend enforces a single active token per device, and
// each refresh call overwrites it — so if every 401'd request refreshed independently,
// they'd stomp on each other's tokens and the loser(s) would 401 again. Sharing one
// in-flight refresh promise means every concurrent 401 waits for the same new token.
let refreshPromise = null

api.interceptors.response.use(
  (res) => {
    const meta = res?.config ? ensureCacheMeta(res.config) : null
    if (res?.status === 304 && meta?.cacheable) {
      const resEtag = getHeader(res.headers, 'etag')
      const cached = readCachedRecord(meta.key, meta.maxAgeMs)
      if (cached) {
        touchCachedRecord(meta.key, resEtag)
        return {
          ...res,
          status: 200,
          statusText: 'OK',
          data: cached.data,
        }
      }
      if (!res.config._omitIfNoneMatch) {
        const retryConfig = { ...res.config, _omitIfNoneMatch: true }
        deleteHeader(retryConfig.headers, 'If-None-Match')
        return api.request(retryConfig)
      }
    }

    if (
      meta?.cacheable &&
      res?.status >= 200 &&
      res?.status < 300 &&
      (res.config?.method || 'get').toLowerCase() === 'get'
    ) {
      const etag = getHeader(res.headers, 'etag')
      writeCachedRecord(meta.key, res.data, etag)
    }

    return res
  },
  async (error) => {
    const detail = error.response?.data?.detail || ''
    if (error.response?.status === 403 && (detail.includes('paused') || detail.includes('Paused'))) {
      clearApiCache()
      safeRemoveItem('access_token')
      safeRemoveItem('refresh_token')
      safeRemoveItem('user')
      if (typeof window !== 'undefined' && window.location) {
        window.location.href = '/paused'
      }
      return Promise.reject(error)
    }
    const original = error.config
    if (error.response?.status === 401 && original && !original._retry) {
      original._retry = true
      const refresh = safeGetRefreshToken()
      if (refresh) {
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${BASE_URL}/auth/token/refresh`, { refresh })
              .finally(() => {
                refreshPromise = null
              })
          }
          const { data } = await refreshPromise
          safeSetItem('access_token', data.access)
          if (data.refresh) safeSetItem('refresh_token', data.refresh)
          original.headers = setHeader(original.headers, 'Authorization', `Bearer ${data.access}`)
          return api(original)
        } catch (refreshErr) {
          const status = refreshErr?.response?.status
          if (status === 401 || status === 403) {
            clearApiCache()
            safeClearStorage()
            if (typeof window !== 'undefined' && window.location) {
              window.location.href = '/login'
            }
          }
        }
      }
    }
    return Promise.reject(error)
  }
)

export default api

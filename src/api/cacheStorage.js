const CACHE_STORAGE_KEY = 'avyamedu_api_cache_v1'
const MAX_CACHE_ENTRIES = 80

// In-memory fallback when localStorage throws SecurityError or is unavailable
let memoryStore = {}

function safeGetItem(key) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return null
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function isQuotaError(err) {
  return Boolean(
    err &&
      (err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014)
  )
}

function safeSetItem(key, value) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return { ok: false, quota: false }
    localStorage.setItem(key, value)
    return { ok: true, quota: false }
  } catch (err) {
    return { ok: false, quota: isQuotaError(err) }
  }
}

function safeRemoveItem(key) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return
    localStorage.removeItem(key)
  } catch {
    // Ignore SecurityError / storage restrictions
  }
}

function readStore() {
  try {
    const raw = safeGetItem(CACHE_STORAGE_KEY)
    if (!raw) return { ...memoryStore }
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const k of Object.keys(parsed)) {
        if (memoryStore[k]?.lastAccessed && parsed[k] && typeof parsed[k] === 'object') {
          parsed[k].lastAccessed = Math.max(parsed[k].lastAccessed || 0, memoryStore[k].lastAccessed)
        }
      }
      memoryStore = parsed
      return parsed
    }
    return { ...memoryStore }
  } catch {
    return { ...memoryStore }
  }
}

function evictOldest(store, removeCount) {
  const entries = Object.entries(store)
  if (entries.length === 0) return
  entries.sort((a, b) => (a[1]?.lastAccessed || a[1]?.savedAt || 0) - (b[1]?.lastAccessed || b[1]?.savedAt || 0))
  const count = Math.min(entries.length, Math.max(1, removeCount))
  for (let i = 0; i < count; i++) {
    delete store[entries[i][0]]
  }
}

function writeStore(store) {
  // Enforce bounded max entries via LRU eviction
  const keys = Object.keys(store)
  if (keys.length > MAX_CACHE_ENTRIES) {
    evictOldest(store, keys.length - MAX_CACHE_ENTRIES)
  }

  memoryStore = store

  try {
    if (typeof localStorage === 'undefined' || !localStorage) return
    let serialized = JSON.stringify(store)
    const firstAttempt = safeSetItem(CACHE_STORAGE_KEY, serialized)
    if (firstAttempt.ok || !firstAttempt.quota) return

    // QuotaExceededError — evict LRU entries progressively and retry
    let remaining = Object.keys(store).length
    while (remaining > 0) {
      const batch = Math.max(1, Math.ceil(remaining * 0.25))
      evictOldest(store, batch)
      remaining = Object.keys(store).length
      if (remaining === 0) {
        safeRemoveItem(CACHE_STORAGE_KEY)
        return
      }
      serialized = JSON.stringify(store)
      const retry = safeSetItem(CACHE_STORAGE_KEY, serialized)
      if (retry.ok || !retry.quota) return
    }
  } catch {
    // Fallback remains in memoryStore
  }
}

export function getCacheScope() {
  try {
    const rawUser = safeGetItem('user')
    if (rawUser) {
      const parsed = JSON.parse(rawUser)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.id) {
        return {
          orgId: String(parsed.org_id || 'no_org'),
          userId: String(parsed.id),
        }
      }
    }
  } catch {
    // Ignore malformed user JSON
  }
  return {
    orgId: 'no_org',
    userId: 'anon',
  }
}

function normalizeForStableJson(value) {
  if (value === null || value === undefined) return value
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString()
  }
  if (typeof URLSearchParams !== 'undefined' && value instanceof URLSearchParams) {
    return {
      __type: 'URLSearchParams',
      entries: [...value.entries()].sort((a, b) => {
        if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1
        if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1
        return 0
      }),
    }
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeForStableJson(item))
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort()
    const sorted = {}
    for (const k of keys) {
      if (value[k] !== undefined) {
        sorted[k] = normalizeForStableJson(value[k])
      }
    }
    return sorted
  }
  return value
}

export function stableSerializeParams(params) {
  if (!params || typeof params !== 'object') return ''
  return JSON.stringify(normalizeForStableJson(params))
}

export function buildScopedCacheKey(url, config = {}, scope = getCacheScope()) {
  const params = stableSerializeParams(config?.params)
  return `${scope.orgId}:${scope.userId}:${url || ''}:${params}`
}

export function getCachedEntry(key, maxAgeMs = Infinity) {
  try {
    const store = readStore()
    const entry = store[key]
    if (!entry || typeof entry !== 'object') return null

    const now = Date.now()
    if (Number.isFinite(maxAgeMs) && maxAgeMs >= 0 && now - (entry.savedAt || 0) > maxAgeMs) {
      delete store[key]
      writeStore(store)
      return null
    }

    entry.lastAccessed = now
    store[key] = entry
    memoryStore = store
    return entry
  } catch {
    return null
  }
}

export function setCachedEntry(key, { data, etag = null, savedAt = Date.now() }) {
  try {
    const store = readStore()
    const now = Date.now()
    store[key] = {
      data,
      etag: etag || null,
      savedAt,
      lastAccessed: now,
    }
    writeStore(store)
  } catch {
    // Ignore storage errors
  }
}

export function touchCachedEntry(key, nextEtag = null) {
  try {
    const store = readStore()
    const entry = store[key]
    if (!entry || typeof entry !== 'object') return null
    const now = Date.now()
    entry.savedAt = now
    entry.lastAccessed = now
    if (nextEtag) entry.etag = nextEtag
    store[key] = entry
    writeStore(store)
    return entry
  } catch {
    return null
  }
}

export function removeCachedEntry(key) {
  try {
    const store = readStore()
    if (key in store) {
      delete store[key]
      writeStore(store)
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearScopedCache(orgId, userId) {
  try {
    const prefix = `${String(orgId || 'no_org')}:${String(userId || 'anon')}:`
    const store = readStore()
    let changed = false
    for (const key of Object.keys(store)) {
      if (key.startsWith(prefix)) {
        delete store[key]
        changed = true
      }
    }
    if (changed) writeStore(store)
  } catch {
    // Ignore storage errors
  }
}

export function clearAllPersistentCache() {
  memoryStore = {}
  try {
    safeRemoveItem(CACHE_STORAGE_KEY)
    if (typeof localStorage !== 'undefined' && localStorage) {
      const toRemove = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && k.startsWith(CACHE_STORAGE_KEY)) {
          toRemove.push(k)
        }
      }
      for (const k of toRemove) {
        safeRemoveItem(k)
      }
    }
  } catch {
    // Ignore SecurityError
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { installDomGlobals } from './dom-shim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

// Install DOM/localStorage globals BEFORE loading ReactDOM or api/axios
const dom = installDomGlobals();
// Enable React 18's native 'input' -> onChange path on FakeElement without modifying dom-shim.mjs
dom.document.oninput = null;
Object.defineProperty(dom.window.HTMLElement.prototype, 'type', {
  get() { return this.getAttribute('type') || 'text'; },
  set(v) { this.setAttribute('type', v); },
  configurable: true,
});

const React = require(path.join(frontendRoot, 'node_modules', 'react'));
const JsxRuntime = require(path.join(frontendRoot, 'node_modules', 'react', 'jsx-runtime'));
const ReactDOM = require(path.join(frontendRoot, 'node_modules', 'react-dom'));
const ReactDOMClient = require(path.join(frontendRoot, 'node_modules', 'react-dom', 'client'));
const act = React.act;

const bundleDir = process.env.AVYAMEDU_FRONTEND_BUNDLE_DIR;
const unshimmedDir = process.env.AVYAMEDU_FRONTEND_UNSHIMMED_DIR;
if (!bundleDir || !unshimmedDir) {
  throw new Error('AVYAMEDU_FRONTEND_BUNDLE_DIR and AVYAMEDU_FRONTEND_UNSHIMMED_DIR must be set (run via node tests/run-tests.mjs)');
}

// 1. Unshimmed real axios + cacheStorage modules (imports real node_modules/axios)
const rawAxios = (await import('axios')).default;
const { default: api, clearApiCache, getCachePolicy } = await import(
  pathToFileURL(path.join(unshimmedDir, 'axios.mjs')).href
);
const cacheStorage = await import(
  pathToFileURL(path.join(unshimmedDir, 'cacheStorage.mjs')).href
);

// 2. Shimmed React component bundles
const enLocale = JSON.parse(
  fs.readFileSync(path.join(frontendRoot, 'src', 'i18n', 'locales', 'en.json'), 'utf8')
);

function lookupKey(key, opts) {
  const parts = String(key).split('.');
  let cur = enLocale;
  for (const p of parts) {
    if (cur && typeof cur === 'object' && p in cur) cur = cur[p];
    else {
      cur = null;
      break;
    }
  }
  let str = typeof cur === 'string' ? cur : null;
  if (str === null && opts && typeof opts.count === 'number') {
    const pluralKey = `${key}_${opts.count === 1 ? 'one' : 'other'}`;
    let pCur = enLocale;
    for (const p of pluralKey.split('.')) {
      if (pCur && typeof pCur === 'object' && p in pCur) pCur = pCur[p];
      else {
        pCur = null;
        break;
      }
    }
    str = typeof pCur === 'string' ? pCur : null;
  }
  if (str === null) return opts?.defaultValue ?? key;
  if (!opts) return str;
  return str.replace(/\{\{(\w+)\}\}/g, (_, k) => (opts[k] !== undefined ? String(opts[k]) : ''));
}

const shims = {
  React,
  JsxRuntime,
  ReactDOM,
  ReactDOMClient,
  translate: lookupKey,
  i18n: {
    language: 'en',
    changeLanguageCalls: [],
    changeLanguage(lng) {
      shims.i18n.language = lng;
      shims.i18n.changeLanguageCalls.push(lng);
      return Promise.resolve();
    },
  },
  router: {
    navigateCalls: [],
    location: { pathname: '/', search: '', state: null },
    params: {},
    navigate(to, opts) {
      shims.router.navigateCalls.push({ to, opts });
    },
  },
  notifications: null,
  api: {
    clearApiCache() {},
    get: async () => ({ data: [] }),
    post: async () => ({ data: {} }),
    patch: async () => ({ data: {} }),
    put: async () => ({ data: {} }),
    delete: async () => ({ data: {} }),
  },
};

globalThis.__AVYAM_SHIMS__ = shims;

const { AuthProvider } = await import(pathToFileURL(path.join(bundleDir, 'AuthContext.mjs')).href);
const { default: ChatConversation } = await import(pathToFileURL(path.join(bundleDir, 'ChatConversation.mjs')).href);
const { default: BottomNav } = await import(pathToFileURL(path.join(bundleDir, 'BottomNav.mjs')).href);
const { default: StudentDashboard } = await import(pathToFileURL(path.join(bundleDir, 'StudentDashboard.mjs')).href);
const { default: TeacherDashboard } = await import(pathToFileURL(path.join(bundleDir, 'TeacherDashboard.mjs')).href);
const { default: AdminDashboard } = await import(pathToFileURL(path.join(bundleDir, 'AdminDashboard.mjs')).href);

function resetComponentEnv(apiHandler) {
  dom.reset();
  shims.router.navigateCalls = [];
  shims.router.location = { pathname: '/', search: '', state: null };
  shims.router.params = {};
  shims.notifications = null;
  shims.i18n.language = 'en';
  shims.api = {
    clearApiCache() {},
    get: async (url, config) => (apiHandler ? apiHandler('get', url, config) : { data: [] }),
    post: async (url, body, config) => (apiHandler ? apiHandler('post', url, { body, ...config }) : { data: {} }),
    patch: async (url, body, config) => (apiHandler ? apiHandler('patch', url, { body, ...config }) : { data: {} }),
    put: async (url, body, config) => (apiHandler ? apiHandler('put', url, { body, ...config }) : { data: {} }),
    delete: async (url, config) => (apiHandler ? apiHandler('delete', url, config) : { data: {} }),
  };
}

async function mountWithRoot(element) {
  const container = dom.document.createElement('div');
  dom.document.body.appendChild(container);
  const root = ReactDOMClient.createRoot(container);
  await act(async () => {
    root.render(element);
    await new Promise((r) => setTimeout(r, 15));
  });
  return {
    container,
    root,
    async rerender(nextEl) {
      await act(async () => {
        root.render(nextEl);
        await new Promise((r) => setTimeout(r, 15));
      });
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      container.parentNode?.removeChild(container);
    },
  };
}

function readHeader(headers, name) {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') {
    const v = headers.get(name);
    if (v !== undefined && v !== null) return v;
  }
  const lower = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === lower) return headers[k];
  }
  return undefined;
}

function withMockAxiosAdapter(handler, fn) {
  const prevApiAdapter = api.defaults.adapter;
  const prevRawAdapter = rawAxios.defaults.adapter;
  const adapter = async (config) => {
    const res = await handler(config);
    const response = {
      status: 200,
      statusText: 'OK',
      headers: {},
      data: null,
      ...res,
      config,
    };
    const validateStatus = config.validateStatus || ((s) => s >= 200 && s < 300);
    if (!validateStatus(response.status)) {
      throw new rawAxios.AxiosError(
        `Request failed with status code ${response.status}`,
        response.status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST',
        config,
        null,
        response
      );
    }
    return response;
  };
  api.defaults.adapter = adapter;
  rawAxios.defaults.adapter = adapter;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      api.defaults.adapter = prevApiAdapter;
      rawAxios.defaults.adapter = prevRawAdapter;
    });
}

function setupCacheTestEnv(user = { id: 'u1', org_id: 'org1', role: 'teacher' }) {
  dom.reset();
  clearApiCache();
  localStorage.setItem('access_token', 'tok_initial');
  localStorage.setItem('refresh_token', 'ref_initial');
  if (user) {
    localStorage.setItem('user', JSON.stringify(user));
  }
}

// ===========================================================================
// M2 Suite A: Real src/api/cacheStorage.js + src/api/axios.js (unshimmed)
// ===========================================================================

test('M2-Cache 1: Fresh cache hit skips network (freshForMs), deduplicates in-flight GETs, and forceRefresh bypasses fresh cache', async () => {
  setupCacheTestEnv();
  let networkCalls = 0;

  await withMockAxiosAdapter(async (config) => {
    networkCalls += 1;
    if (config.url === '/classes') {
      return { status: 200, headers: { etag: 'W/"cls-1"' }, data: [{ id: 'c1', grade: '10', section: 'A' }] };
    }
    if (config.url === '/admin/analytics') {
      return { status: 200, headers: { etag: 'W/"ana-1"' }, data: { total_students: 42 } };
    }
    return { status: 200, data: [] };
  }, async () => {
    assert.equal(getCachePolicy('/classes').freshForMs, 120_000);
    assert.equal(getCachePolicy('/admin/analytics').freshForMs, 60_000);

    // 1. Concurrent in-flight GET deduplication for /classes
    const [p1, p2] = await Promise.all([api.get('/classes'), api.get('/classes')]);
    assert.equal(networkCalls, 1, 'Identical concurrent GETs must deduplicate to 1 network request');
    assert.deepEqual(p1.data, [{ id: 'c1', grade: '10', section: 'A' }]);
    assert.deepEqual(p2.data, [{ id: 'c1', grade: '10', section: 'A' }]);

    // 2. Subsequent GET within freshForMs skips network completely
    const hit = await api.get('/classes');
    assert.equal(networkCalls, 1, 'Fresh cache hit must skip network');
    assert.equal(hit.fromCache, true);
    assert.deepEqual(hit.data, [{ id: 'c1', grade: '10', section: 'A' }]);

    // 3. Stats route also skips network on repeat within 60s
    await api.get('/admin/analytics', { params: { type: 'overall' } });
    assert.equal(networkCalls, 2);
    const statsHit = await api.get('/admin/analytics', { params: { type: 'overall' } });
    assert.equal(networkCalls, 2);
    assert.equal(statsHit.fromCache, true);
    assert.equal(statsHit.data.total_students, 42);

    // 4. forceRefresh bypasses fresh cache
    await api.get('/classes', { forceRefresh: true });
    assert.equal(networkCalls, 3, 'forceRefresh must hit network');

    // 5. Persistent localStorage contains cached payload
    const rawStore = JSON.parse(localStorage.getItem('avyamedu_api_cache_v1'));
    const key = cacheStorage.buildScopedCacheKey('/classes');
    assert.ok(rawStore[key], 'Expected /classes entry persisted in avyamedu_api_cache_v1');
    assert.equal(rawStore[key].etag, 'W/"cls-1"');
  });
});

test('M2-Cache 2: Stale cache sends If-None-Match and hydrates 304 -> 200 with cached data (never "") and refreshed savedAt on both api.get and 401 refresh retry', async () => {
  setupCacheTestEnv();
  const staleSavedAt = Date.now() - 180_000; // 3 min ago (> 120s freshForMs, < 30m maxAgeMs)
  const classesKey = cacheStorage.buildScopedCacheKey('/classes');
  const cachedClasses = [{ id: 'c_cached', grade: '9', section: 'B' }];

  // Pre-seed persistent localStorage only (in-memory cache is empty, simulating page reload)
  cacheStorage.setCachedEntry(classesKey, {
    data: cachedClasses,
    etag: 'W/"cls-stale"',
    savedAt: staleSavedAt,
  });

  // Case A: Direct api.get receives 304 Not Modified with empty string body
  const seenIfNoneMatch = [];
  await withMockAxiosAdapter(async (config) => {
    seenIfNoneMatch.push(readHeader(config.headers, 'If-None-Match'));
    return {
      status: 304,
      statusText: 'Not Modified',
      headers: { etag: 'W/"cls-v2"' },
      data: '',
    };
  }, async () => {
    const res = await api.get('/classes');
    assert.equal(seenIfNoneMatch[0], 'W/"cls-stale"');
    assert.equal(res.status, 200, '304 must hydrate to status 200');
    assert.deepEqual(res.data, cachedClasses, '304 must hydrate cached payload and never overwrite with ""');

    const storeAfter = JSON.parse(localStorage.getItem('avyamedu_api_cache_v1'));
    assert.deepEqual(storeAfter[classesKey].data, cachedClasses);
    assert.equal(storeAfter[classesKey].etag, 'W/"cls-v2"');
    assert.ok(storeAfter[classesKey].savedAt > staleSavedAt, '304 must refresh savedAt');
  });

  // Case B: 401 -> token refresh -> api(original) retry receives 304 Not Modified with ""
  setupCacheTestEnv();
  const notifKey = cacheStorage.buildScopedCacheKey('/notifications', { params: { limit: 5 } });
  const cachedNotifs = [{ id: 'n1', title: 'Exam Notice' }];
  const notifOldSavedAt = Date.now() - 60_000;
  cacheStorage.setCachedEntry(notifKey, {
    data: cachedNotifs,
    etag: 'W/"notif-1"',
    savedAt: notifOldSavedAt,
  });

  let callLog = [];
  let attemptForNotifs = 0;
  await withMockAxiosAdapter(async (config) => {
    const url = config.url || '';
    callLog.push({
      method: (config.method || 'get').toLowerCase(),
      url,
      auth: readHeader(config.headers, 'Authorization'),
      ifNoneMatch: readHeader(config.headers, 'If-None-Match'),
    });

    if (url.endsWith('/auth/token/refresh')) {
      return {
        status: 200,
        data: { access: 'tok_refreshed', refresh: 'ref_refreshed' },
      };
    }

    if (url === '/notifications') {
      attemptForNotifs += 1;
      if (attemptForNotifs === 1) {
        return { status: 401, statusText: 'Unauthorized', data: { detail: 'Token expired' } };
      }
      return {
        status: 304,
        statusText: 'Not Modified',
        headers: { etag: 'W/"notif-1"' },
        data: '',
      };
    }
    return { status: 200, data: [] };
  }, async () => {
    const res = await api.get('/notifications', { params: { limit: 5 } });
    assert.equal(res.status, 200, '401 retry receiving 304 must hydrate to status 200');
    assert.deepEqual(res.data, cachedNotifs, '401 retry receiving 304 must return cached data, not ""');

    assert.equal(attemptForNotifs, 2);
    const retryCall = callLog.filter((c) => c.url === '/notifications')[1];
    assert.equal(retryCall.auth, 'Bearer tok_refreshed');
    assert.equal(retryCall.ifNoneMatch, 'W/"notif-1"');

    const storeAfter = JSON.parse(localStorage.getItem('avyamedu_api_cache_v1'));
    assert.deepEqual(storeAfter[notifKey].data, cachedNotifs);
    assert.ok(storeAfter[notifKey].savedAt > notifOldSavedAt, '401->304 retry must refresh savedAt');
  });

  // Case C: 304 when cache is missing omits If-None-Match and retries cleanly
  setupCacheTestEnv();
  let missingCacheAttempts = 0;
  await withMockAxiosAdapter(async (config) => {
    missingCacheAttempts += 1;
    if (missingCacheAttempts === 1) {
      return { status: 304, data: '' };
    }
    assert.equal(readHeader(config.headers, 'If-None-Match'), undefined);
    return { status: 200, headers: { etag: 'W/"fresh"' }, data: [{ id: 'recovered' }] };
  }, async () => {
    const res = await api.get('/classes');
    assert.equal(missingCacheAttempts, 2);
    assert.equal(res.status, 200);
    assert.deepEqual(res.data, [{ id: 'recovered' }]);
  });
});

test('M2-Cache 3: User and org switch isolates cache keys cleanly', async () => {
  const userA = { id: 'u1', org_id: 'orgA', role: 'teacher' };
  const userB = { id: 'u2', org_id: 'orgA', role: 'teacher' };
  const userAOrgB = { id: 'u1', org_id: 'orgB', role: 'teacher' };

  setupCacheTestEnv(userA);
  let activeDataset = [{ id: 'cls_orgA_u1' }];
  let networkCalls = 0;

  await withMockAxiosAdapter(async (config) => {
    networkCalls += 1;
    return { status: 200, headers: { etag: `W/"${networkCalls}"` }, data: activeDataset };
  }, async () => {
    // User 1 in Org A
    const r1 = await api.get('/classes');
    assert.deepEqual(r1.data, [{ id: 'cls_orgA_u1' }]);
    assert.equal(networkCalls, 1);

    // Switch user (u1 -> u2 in same Org A) WITHOUT calling clearApiCache manually:
    // scoped key must isolate cache!
    localStorage.setItem('user', JSON.stringify(userB));
    activeDataset = [{ id: 'cls_orgA_u2' }];
    const r2 = await api.get('/classes');
    assert.equal(networkCalls, 2, 'Different user must not receive previous user cache');
    assert.deepEqual(r2.data, [{ id: 'cls_orgA_u2' }]);

    // Switch org (orgA -> orgB for u1): scoped key must isolate cache!
    localStorage.setItem('user', JSON.stringify(userAOrgB));
    activeDataset = [{ id: 'cls_orgB_u1' }];
    const r3 = await api.get('/classes');
    assert.equal(networkCalls, 3, 'Different org must not receive previous org cache');
    assert.deepEqual(r3.data, [{ id: 'cls_orgB_u1' }]);

    // Verify all 3 scoped keys exist separately in localStorage
    const store = JSON.parse(localStorage.getItem('avyamedu_api_cache_v1'));
    assert.ok(store['orgA:u1:/classes:']);
    assert.ok(store['orgA:u2:/classes:']);
    assert.ok(store['orgB:u1:/classes:']);
  });
});

test('M2-Cache 4: clearApiCache(), mutations (POST/PUT/PATCH/DELETE), and 401/403 logout wipe/invalidate cache', async () => {
  setupCacheTestEnv();
  let version = 1;
  let getCalls = 0;

  await withMockAxiosAdapter(async (config) => {
    const method = (config.method || 'get').toLowerCase();
    if (method === 'get') {
      getCalls += 1;
      return { status: 200, headers: { etag: `W/"v${version}"` }, data: { version } };
    }
    version += 1;
    return { status: 200, data: { ok: true } };
  }, async () => {
    // Populate cache
    const first = await api.get('/classes');
    assert.equal(first.data.version, 1);
    assert.equal(getCalls, 1);
    assert.ok(localStorage.getItem('avyamedu_api_cache_v1'));

    // 1. Explicit clearApiCache() wipes memory & localStorage
    clearApiCache();
    assert.equal(localStorage.getItem('avyamedu_api_cache_v1'), null);
    const second = await api.get('/classes');
    assert.equal(second.data.version, 1);
    assert.equal(getCalls, 2);

    // 2. Mutations (POST, PUT, PATCH, DELETE) invalidate cache immediately
    for (const mutator of [
      () => api.post('/classes', { grade: '11', section: 'A' }),
      () => api.put('/classes/1', { grade: '11', section: 'B' }),
      () => api.patch('/classes/1', { section: 'C' }),
      () => api.delete('/classes/1'),
    ]) {
      await mutator();
      assert.equal(localStorage.getItem('avyamedu_api_cache_v1'), null, 'Mutation must clear persistent cache');
      const next = await api.get('/classes');
      assert.equal(next.data.version, version, 'Next GET after mutation must fetch fresh data from network');
    }
  });

  // 3. 401 refresh failure wipes cache & storage
  setupCacheTestEnv();
  await withMockAxiosAdapter(async (config) => {
    if (config.url === '/classes') {
      if (readHeader(config.headers, 'Authorization') === 'Bearer tok_initial') {
        return { status: 200, data: [{ id: 'c1' }] };
      }
      return { status: 401, data: { detail: 'expired' } };
    }
    if (String(config.url).endsWith('/auth/token/refresh')) {
      return { status: 401, data: { detail: 'refresh expired' } };
    }
    return { status: 200, data: [] };
  }, async () => {
    await api.get('/classes');
    assert.ok(localStorage.getItem('avyamedu_api_cache_v1'));

    localStorage.setItem('access_token', 'tok_expired');
    await assert.rejects(() => api.get('/classes', { forceRefresh: true }));
    assert.equal(localStorage.getItem('avyamedu_api_cache_v1'), null, '401 refresh failure must wipe cache');
    assert.equal(localStorage.getItem('access_token'), null);
  });
});

test('M2-Cache 5: /auth/* and /organizations/me remain strictly uncached', async () => {
  setupCacheTestEnv();
  let authMeCalls = 0;
  let linkedCalls = 0;
  let orgMeCalls = 0;

  await withMockAxiosAdapter(async (config) => {
    assert.equal(readHeader(config.headers, 'If-None-Match'), undefined, 'Uncached routes must never attach If-None-Match');
    if (config.url === '/auth/me') {
      authMeCalls += 1;
      return { status: 200, headers: { etag: 'W/"auth"' }, data: { id: 'u1', call: authMeCalls } };
    }
    if (config.url === '/auth/linked-profiles') {
      linkedCalls += 1;
      return { status: 200, data: { profiles: [], call: linkedCalls } };
    }
    if (config.url === '/organizations/me') {
      orgMeCalls += 1;
      return { status: 200, headers: { etag: 'W/"org"' }, data: { id: 'org1', call: orgMeCalls } };
    }
    return { status: 200, data: [] };
  }, async () => {
    assert.equal(getCachePolicy('/auth/me').cacheable, false);
    assert.equal(getCachePolicy('/auth/linked-profiles').cacheable, false);
    assert.equal(getCachePolicy('/organizations/me').cacheable, false);

    const a1 = await api.get('/auth/me');
    const a2 = await api.get('/auth/me');
    assert.equal(authMeCalls, 2);
    assert.equal(a1.data.call, 1);
    assert.equal(a2.data.call, 2);

    await api.get('/auth/linked-profiles');
    await api.get('/auth/linked-profiles');
    assert.equal(linkedCalls, 2);

    const o1 = await api.get('/organizations/me');
    const o2 = await api.get('/organizations/me');
    assert.equal(orgMeCalls, 2);
    assert.equal(o1.data.call, 1);
    assert.equal(o2.data.call, 2);

    assert.equal(localStorage.getItem('avyamedu_api_cache_v1'), null, 'Uncached routes must write nothing to localStorage cache');
  });
});

test('M2-Cache 6: localStorage SecurityError fallback & QuotaExceededError LRU eviction do not crash', async () => {
  setupCacheTestEnv();

  // Part A: localStorage throwing SecurityError on method calls
  const origStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const secErr = Object.assign(new Error('Storage access denied'), { name: 'SecurityError' });
  const throwingMethodsStorage = {
    get length() { throw secErr; },
    key() { throw secErr; },
    getItem() { throw secErr; },
    setItem() { throw secErr; },
    removeItem() { throw secErr; },
    clear() { throw secErr; },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: throwingMethodsStorage,
  });

  try {
    let calls = 0;
    await withMockAxiosAdapter(async () => {
      calls += 1;
      return { status: 200, headers: { etag: 'W/"sec"' }, data: [{ id: 'mem_fallback' }] };
    }, async () => {
      const r1 = await api.get('/classes');
      assert.deepEqual(r1.data, [{ id: 'mem_fallback' }]);
      // In-memory cache still works when localStorage throws SecurityError
      const r2 = await api.get('/classes');
      assert.equal(calls, 1);
      assert.equal(r2.fromCache, true);
      assert.deepEqual(r2.data, [{ id: 'mem_fallback' }]);
      clearApiCache();
    });

    // Also test getter itself throwing SecurityError
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw secErr; },
    });
    assert.doesNotThrow(() => {
      cacheStorage.setCachedEntry('k1', { data: { ok: 1 } });
      const got = cacheStorage.getCachedEntry('k1');
      assert.deepEqual(got.data, { ok: 1 });
      cacheStorage.clearAllPersistentCache();
    });
  } finally {
    if (origStorageDesc) {
      Object.defineProperty(globalThis, 'localStorage', origStorageDesc);
    } else {
      globalThis.localStorage = dom.localStorage;
    }
  }

  // Part B: QuotaExceededError triggers progressive LRU eviction without crashing
  setupCacheTestEnv();
  const baseStorage = dom.localStorage;
  const origSetItem = baseStorage.setItem.bind(baseStorage);
  let quotaTriggers = 0;

  baseStorage.setItem = (k, v) => {
    if (k === 'avyamedu_api_cache_v1' && String(v).length > 350) {
      quotaTriggers += 1;
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      err.code = 22;
      throw err;
    }
    return origSetItem(k, v);
  };

  try {
    const now = Date.now();
    // Seed 3 entries with distinct savedAt timestamps
    cacheStorage.setCachedEntry('org1:u1:/a:', { data: 'A'.repeat(90), savedAt: now - 3000 });
    cacheStorage.setCachedEntry('org1:u1:/b:', { data: 'B'.repeat(90), savedAt: now - 2000 });
    // Writing /c: pushes serialized size > 350 -> QuotaExceededError -> LRU eviction of oldest
    assert.doesNotThrow(() => {
      cacheStorage.setCachedEntry('org1:u1:/c:', { data: 'C'.repeat(90), savedAt: now - 1000 });
    });
    assert.ok(quotaTriggers >= 1, 'Expected QuotaExceededError path to be exercised');
    const persisted = JSON.parse(baseStorage.getItem('avyamedu_api_cache_v1'));
    assert.ok(persisted['org1:u1:/c:'], 'Newest entry must survive LRU eviction');
    assert.equal(persisted['org1:u1:/a:'], undefined, 'Oldest LRU entry must be evicted first');
  } finally {
    baseStorage.setItem = origSetItem;
  }

  // Part C: MAX_CACHE_ENTRIES (80) cap evicts oldest entries
  setupCacheTestEnv();
  const baseTime = Date.now() - 100_000;
  for (let i = 0; i < 90; i++) {
    cacheStorage.setCachedEntry(`org1:u1:/item/${i}:`, {
      data: { i },
      savedAt: baseTime + i * 10,
    });
  }
  const cappedStore = JSON.parse(localStorage.getItem('avyamedu_api_cache_v1'));
  const remainingKeys = Object.keys(cappedStore);
  assert.equal(remainingKeys.length, 80, 'Persistent cache must be bounded to MAX_CACHE_ENTRIES = 80');
  assert.equal(cappedStore['org1:u1:/item/0:'], undefined, 'Oldest entry should be evicted');
  assert.ok(cappedStore['org1:u1:/item/89:'], 'Newest entry should remain');
});

// ===========================================================================
// M2 Suite B: Component & Polling Behavioral Tests (shimmed React + DOM)
// ===========================================================================

test('M2-UI 1: ChatConversation constructs zero WebSockets, schedules zero 3s reconnect timers, has no Connecting/WS-edit UI, and sends via HTTP POST', async () => {
  const teacherUser = {
    id: 'u_chat_1',
    role: 'teacher',
    first_name: 'Mira',
    last_name: 'Shah',
    full_name: 'Mira Shah',
    org_id: 'org_1',
    org_name: 'Avyam School',
    preferred_language: 'en',
  };

  const sentPosts = [];
  resetComponentEnv(async (method, url, config) => {
    if (url === '/auth/me') return { data: teacherUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (method === 'get' && url === '/chat/messages/u_chat_1__u_chat_2') {
      return {
        data: [
          {
            id: 'm1',
            sender_id: 'u_chat_2',
            receiver_id: 'u_chat_1',
            content: 'Hello teacher',
            attachments: [],
            is_read: true,
            created_at: new Date().toISOString(),
          },
        ],
      };
    }
    if (method === 'put' && url === '/chat/conversations/u_chat_1__u_chat_2/read') {
      return { data: { ok: true } };
    }
    if (method === 'get' && url === '/chat/conversations') {
      return {
        data: [
          {
            conversation_id: 'u_chat_1__u_chat_2',
            other_user_id: 'u_chat_2',
            other_user_name: 'Rohan Student',
            other_user_role: 'student',
            unread_count: 0,
          },
        ],
      };
    }
    if (method === 'post' && url === '/chat/messages/u_chat_1__u_chat_2') {
      sentPosts.push(config.body);
      return {
        data: {
          id: 'm2',
          sender_id: 'u_chat_1',
          receiver_id: 'u_chat_2',
          content: config.body.content,
          attachments: config.body.attachments || [],
          is_read: false,
          created_at: new Date().toISOString(),
        },
      };
    }
    return { data: [] };
  });

  shims.router.location = { pathname: '/teacher/chat/u_chat_1__u_chat_2', search: '', state: null };
  shims.router.params = { conversationId: 'u_chat_1__u_chat_2' };
  localStorage.setItem('access_token', 'tok_chat');
  localStorage.setItem('user', JSON.stringify(teacherUser));

  const origWebSocket = globalThis.WebSocket;
  const origSetTimeout = globalThis.setTimeout;
  const origSetInterval = globalThis.setInterval;
  let wsConstructions = 0;
  const scheduledDelays = [];

  globalThis.WebSocket = class ForbiddenWebSocket {
    constructor() {
      wsConstructions += 1;
      throw new Error('ChatConversation must not construct WebSocket');
    }
  };
  globalThis.setTimeout = (fn, delay, ...args) => {
    scheduledDelays.push({ type: 'timeout', delay });
    return origSetTimeout(fn, delay, ...args);
  };
  globalThis.setInterval = (fn, delay, ...args) => {
    scheduledDelays.push({ type: 'interval', delay });
    return origSetInterval(fn, delay, ...args);
  };

  let mount;
  try {
    mount = await mountWithRoot(
      React.createElement(AuthProvider, null, React.createElement(ChatConversation))
    );

    assert.equal(wsConstructions, 0, 'Zero WebSocket instances may be constructed');
    assert.equal(
      scheduledDelays.filter((d) => d.delay === 3000).length,
      0,
      'Zero 3000ms WebSocket reconnect timers may be scheduled'
    );
    assert.doesNotMatch(mount.container.textContent, /Connecting/i, 'Must not render WS Connecting status');
    assert.doesNotMatch(mount.container.textContent, /Edit message|Save edit/i, 'Must not render dead WS edit UI');
    assert.match(mount.container.textContent, /Rohan Student/);
    assert.match(mount.container.textContent, /Hello teacher/);

    // Verify HTTP POST send works directly without any !isConnected WS gate
    const textInput = mount.container.querySelectorAll(
      (el) => el.tagName === 'INPUT' && el.attributes.get('type') === 'text' && el.attributes.get('placeholder')?.includes('Type')
    )[0];
    assert.ok(textInput, 'Expected message text input in ChatConversation');

    const formEl = mount.container.querySelectorAll((el) => el.tagName === 'FORM')[0];
    assert.ok(formEl, 'Expected message form in ChatConversation');

    await act(async () => {
      textInput.value = 'HTTP message check';
      textInput.dispatchEvent({ type: 'input', bubbles: true });
    });

    const submitBtn = formEl.querySelectorAll((el) => el.tagName === 'BUTTON' && el.attributes.get('type') === 'submit')[0];
    assert.ok(submitBtn, 'Expected submit button in ChatConversation');
    assert.equal(submitBtn.disabled, false, 'Submit button must not be disabled by a WS !isConnected gate');
    assert.equal(submitBtn.hasAttribute('disabled'), false, 'Submit button must not have disabled attribute');

    await act(async () => {
      formEl.dispatchEvent({ type: 'submit' });
      await new Promise((r) => origSetTimeout(r, 20));
    });

    assert.equal(sentPosts.length, 1, 'Expected HTTP POST /chat/messages/:id');
    assert.deepEqual(sentPosts[0], { content: 'HTTP message check', attachments: [] });
    assert.match(mount.container.textContent, /HTTP message check/);
  } finally {
    if (mount) mount.unmount();
    globalThis.WebSocket = origWebSocket;
    globalThis.setTimeout = origSetTimeout;
    globalThis.setInterval = origSetInterval;
  }
});

test('M2-UI 2: BottomNav does NOT re-fetch /chat/conversations on route navigation and updates on avyamedu:chat-unread', async () => {
  const studentUser = {
    id: 'u_bn_nav',
    role: 'student',
    first_name: 'Nav',
    last_name: 'Test',
    full_name: 'Nav Test',
    org_id: 'org_1',
    preferred_language: 'en',
  };

  let convFetchCount = 0;
  resetComponentEnv(async (_method, url) => {
    if (url === '/auth/me') return { data: studentUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/chat/conversations') {
      convFetchCount += 1;
      return {
        data: [
          { conversation_id: 'c1', unread_count: 2 },
          { conversation_id: 'c2', unread_count: 1 },
        ],
      };
    }
    return { data: [] };
  });

  shims.router.location = { pathname: '/student/dashboard', search: '', state: null };
  localStorage.setItem('access_token', 'tok_bn');
  localStorage.setItem('user', JSON.stringify(studentUser));

  const mount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(BottomNav, { role: 'student' }))
  );

  try {
    assert.equal(convFetchCount, 1, 'BottomNav should fetch /chat/conversations once on mount');
    assert.match(mount.container.textContent, /3/);

    // Simulate navigating across multiple routes (location.pathname changes)
    for (const nextPath of ['/student/academics', '/student/chat', '/student/settings', '/student/dashboard']) {
      shims.router.location = { pathname: nextPath, search: '', state: null };
      await mount.rerender(
        React.createElement(AuthProvider, null, React.createElement(BottomNav, { role: 'student' }))
      );
    }

    assert.equal(
      convFetchCount,
      1,
      `BottomNav must NOT re-fetch /chat/conversations on route navigation (got ${convFetchCount})`
    );

    // Dispatch avyamedu:chat-unread event -> updates badge immediately with zero network calls
    await act(async () => {
      window.dispatchEvent(new CustomEvent('avyamedu:chat-unread', { detail: { unreadCount: 9 } }));
      await new Promise((r) => setTimeout(r, 10));
    });
    assert.equal(convFetchCount, 1);
    assert.match(mount.container.textContent, /9/);
  } finally {
    mount.unmount();
  }
});

test('M2-UI 3: StudentDashboard, TeacherDashboard, and AdminDashboard trigger only a single /auth/me on mount and StudentDashboard has no 45s /notifications interval', async () => {
  // 1. StudentDashboard
  const studentUser = {
    id: 'u_stu_single',
    student_id: 'stu_single',
    grade: '10',
    section: 'A',
    role: 'student',
    first_name: 'Stu',
    last_name: 'Single',
    full_name: 'Stu Single',
    org_id: 'org_1',
    org_name: 'Single School',
    preferred_language: 'en',
  };

  let authMeCalls = 0;
  let notificationsCalls = 0;

  resetComponentEnv(async (_method, url) => {
    if (url === '/auth/me') {
      authMeCalls += 1;
      return { data: studentUser };
    }
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/notifications' || url.startsWith('/notifications')) {
      notificationsCalls += 1;
      return { data: [] };
    }
    if (url === `/students/${studentUser.student_id}/stats`) {
      return {
        data: {
          attendance_percentage: 90,
          average_score: 85,
          total_tests: 1,
          attendance_points: { total_attendance_points: 10, current_streak: 1 },
          test_points: { total_test_points: 10, test_count: 1, breakdown: [] },
          total_points: 20,
          weekly_attendance: [],
          performance_trend: [],
        },
      };
    }
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_stu_s');
  localStorage.setItem('user', JSON.stringify(studentUser));

  const origSetInterval = globalThis.setInterval;
  const intervals = [];
  globalThis.setInterval = (fn, delay, ...args) => {
    intervals.push(delay);
    return origSetInterval(fn, delay, ...args);
  };

  let stuMount;
  try {
    stuMount = await mountWithRoot(
      React.createElement(AuthProvider, null, React.createElement(StudentDashboard))
    );
    assert.equal(authMeCalls, 1, `StudentDashboard mount must trigger exactly 1 /auth/me call, got ${authMeCalls}`);
    assert.equal(
      intervals.filter((d) => d === 45000).length,
      0,
      'StudentDashboard must not register a 45s /notifications polling interval'
    );
    assert.equal(notificationsCalls, 0, 'StudentDashboard must not independently poll /notifications when unreadCount=0');
  } finally {
    if (stuMount) stuMount.unmount();
    globalThis.setInterval = origSetInterval;
  }

  // 2. TeacherDashboard
  const teacherUser = {
    id: 'u_tch_single',
    teacher_id: 'tch_single',
    role: 'teacher',
    first_name: 'Tch',
    last_name: 'Single',
    full_name: 'Tch Single',
    org_id: 'org_1',
    org_name: 'Single School',
    assigned_classes: ['10-A'],
    subjects: ['Math'],
    preferred_language: 'en',
  };

  authMeCalls = 0;
  resetComponentEnv(async (_method, url) => {
    if (url === '/auth/me') {
      authMeCalls += 1;
      return { data: teacherUser };
    }
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/teachers/stats') {
      return {
        data: {
          total_students: 5,
          attendance_rate: 90,
          today_schedule: [],
          weekly_attendance: [],
          class_subject_performance: [],
          attendance_warnings: [],
        },
      };
    }
    if (url === '/schedules/active-now') return { data: null };
    if (url === '/attendance/today-summary') return { data: { present: 4, absent: 1 } };
    return { data: [] };
  });
  localStorage.setItem('access_token', 'tok_tch_s');
  localStorage.setItem('user', JSON.stringify(teacherUser));

  const tchMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(TeacherDashboard))
  );
  try {
    assert.equal(authMeCalls, 1, `TeacherDashboard mount must trigger exactly 1 /auth/me call, got ${authMeCalls}`);
  } finally {
    tchMount.unmount();
  }

  // 3. AdminDashboard
  const adminUser = {
    id: 'u_adm_single',
    role: 'admin',
    first_name: 'Adm',
    last_name: 'Single',
    full_name: 'Adm Single',
    org_id: 'org_1',
    org_name: 'Single School',
    preferred_language: 'en',
  };

  authMeCalls = 0;
  resetComponentEnv(async (_method, url) => {
    if (url === '/auth/me') {
      authMeCalls += 1;
      return { data: adminUser };
    }
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/admin/analytics') {
      return {
        data: {
          total_students: 10,
          total_teachers: 2,
          total_classes: 1,
          attendance_rate: '90.0',
          avg_results: '80.0',
          system_health: { adoption: 50, attendance: 90, performance: 80, engagement: 40, retention: 95 },
        },
      };
    }
    return { data: [] };
  });
  localStorage.setItem('access_token', 'tok_adm_s');
  localStorage.setItem('user', JSON.stringify(adminUser));

  const admMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(AdminDashboard))
  );
  try {
    assert.equal(authMeCalls, 1, `AdminDashboard mount must trigger exactly 1 /auth/me call, got ${authMeCalls}`);
  } finally {
    admMount.unmount();
  }
});

test('M2-Gate2 regression: URLSearchParams query parameters must not collide in buildScopedCacheKey / api.get', async () => {
  setupCacheTestEnv();
  let calls = 0;

  await withMockAxiosAdapter(async (config) => {
    calls += 1;
    const grade = config.params instanceof URLSearchParams ? config.params.get('grade') : config.params?.grade;
    return { status: 200, headers: { etag: `W/"g-${grade}"` }, data: [{ grade }] };
  }, async () => {
    const k1 = cacheStorage.buildScopedCacheKey('/students', { params: new URLSearchParams({ grade: '10', section: 'A' }) });
    const k2 = cacheStorage.buildScopedCacheKey('/students', { params: new URLSearchParams({ grade: '9', section: 'B' }) });
    assert.notEqual(k1, k2, 'Distinct URLSearchParams must produce distinct cache keys');

    const r1 = await api.get('/students', { params: new URLSearchParams({ grade: '10' }) });
    const r2 = await api.get('/students', { params: new URLSearchParams({ grade: '9' }) });
    assert.equal(calls, 2, 'Second request with different URLSearchParams must not hit first cache entry');
    assert.deepEqual(r1.data, [{ grade: '10' }]);
    assert.deepEqual(r2.data, [{ grade: '9' }]);
  });
});

test('M2-Gate2 regression: BottomNav must reset chatUnreadCount on account switch and ignore late in-flight responses from prior account', async () => {
  const u1 = { id: 'u_bn_1', org_id: 'org1', role: 'teacher', first_name: 'One', last_name: 'U', full_name: 'One U', preferred_language: 'en' };
  const u2 = { id: 'u_bn_2', org_id: 'org1', role: 'teacher', first_name: 'Two', last_name: 'U', full_name: 'Two U', preferred_language: 'en' };

  let resolveU1Conv = null;
  resetComponentEnv(async (_method, url) => {
    const tok = localStorage.getItem('access_token');
    if (url === '/auth/me') return { data: tok === 'tok_u2' ? u2 : u1 };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/chat/conversations') {
      if (tok === 'tok_u1') {
        return new Promise((res) => {
          resolveU1Conv = () => res({ data: [{ conversation_id: 'c1', unread_count: 7 }] });
        });
      }
      return { data: [{ conversation_id: 'c2', unread_count: 0 }] };
    }
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_u1');
  localStorage.setItem('refresh_token', 'ref_u1');
  localStorage.setItem('user', JSON.stringify(u1));
  localStorage.setItem('educore_saved_accounts', JSON.stringify([
    { user_id: 'u_bn_1', role: 'teacher', full_name: 'One U', access_token: 'tok_u1', refresh_token: 'ref_u1', user_data: u1 },
    { user_id: 'u_bn_2', role: 'teacher', full_name: 'Two U', access_token: 'tok_u2', refresh_token: 'ref_u2', user_data: u2 },
  ]));

  const { useAuth } = await import(pathToFileURL(path.join(bundleDir, 'AuthContext.mjs')).href);
  let authCtrl = null;
  function Harness() {
    authCtrl = useAuth();
    return React.createElement(BottomNav, { role: 'teacher' });
  }

  const mount = await mountWithRoot(React.createElement(AuthProvider, null, React.createElement(Harness)));
  try {
    await act(async () => {
      authCtrl.switchAccount('u_bn_2');
      await new Promise((r) => setTimeout(r, 20));
    });

    await act(async () => {
      resolveU1Conv?.();
      await new Promise((r) => setTimeout(r, 20));
    });

    assert.doesNotMatch(
      mount.container.textContent,
      /7/,
      'Late /chat/conversations response from previous account u1 must not overwrite u2 BottomNav badge'
    );
  } finally {
    mount.unmount();
  }
});

test('M2-Gate2 regression: stableSerializeParams handles multi-value URLSearchParams, Date, and nested objects deterministically', () => {
  const spMulti1 = new URLSearchParams([['tag', 'b'], ['tag', 'a'], ['grade', '10']]);
  const spMulti2 = new URLSearchParams([['grade', '10'], ['tag', 'a'], ['tag', 'b']]);
  const spSingle = new URLSearchParams([['tag', 'a'], ['grade', '10']]);
  const spEmpty = new URLSearchParams();

  assert.equal(cacheStorage.stableSerializeParams(spMulti1), cacheStorage.stableSerializeParams(spMulti2));
  assert.notEqual(cacheStorage.stableSerializeParams(spMulti1), cacheStorage.stableSerializeParams(spSingle));
  assert.notEqual(cacheStorage.stableSerializeParams(spEmpty), '{}');

  const d1 = new Date('2026-06-01T10:00:00.000Z');
  const d2 = new Date('2026-06-02T10:00:00.000Z');
  assert.notEqual(cacheStorage.stableSerializeParams(d1), cacheStorage.stableSerializeParams(d2));
  assert.match(cacheStorage.stableSerializeParams(d1), /2026-06-01T10:00:00\.000Z/);

  const nested1 = { b: { y: 2, x: d1 }, a: [1, { d: 4, c: 3 }] };
  const nested2 = { a: [1, { c: 3, d: 4 }], b: { x: new Date('2026-06-01T10:00:00.000Z'), y: 2 } };
  assert.equal(cacheStorage.stableSerializeParams(nested1), cacheStorage.stableSerializeParams(nested2));
});

test('M2-Gate2 regression: StudentDashboard 0 -> 1 live notification transition is not swallowed and triggers notifications, stats/absences refresh, and attendancePopup', async () => {
  const studentUser = {
    id: 'u_stu_live',
    student_id: 'stu_live',
    grade: '10',
    section: 'A',
    role: 'student',
    first_name: 'Live',
    last_name: 'Student',
    full_name: 'Live Student',
    org_id: 'org_1',
    org_name: 'Live School',
    preferred_language: 'en',
  };

  let statsCalls = 0;
  let attCalls = 0;
  let complaintsCalls = 0;
  let resultsCalls = 0;
  let notifPollParams = [];
  let attendanceStatus = 'present';

  resetComponentEnv(async (_method, url, config) => {
    if (url === '/auth/me') return { data: studentUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === `/students/${studentUser.student_id}/stats`) {
      statsCalls += 1;
      return {
        data: {
          attendance_percentage: attendanceStatus === 'absent' ? 88 : 92,
          average_score: 85,
          total_tests: 2,
          absent_distinct_days: attendanceStatus === 'absent' ? 1 : 0,
          attendance_points: { total_attendance_points: 10, current_streak: 1 },
          test_points: { total_test_points: 10, test_count: 2, breakdown: [] },
          total_points: 20,
          weekly_attendance: [],
          performance_trend: [],
        },
      };
    }
    if (url === '/attendance') {
      attCalls += 1;
      return {
        data: [{ id: 'a1', status: attendanceStatus, subject: 'Physics', class_label: '10-A' }],
      };
    }
    if (url === '/attendance/complaints/my') {
      complaintsCalls += 1;
      return { data: [] };
    }
    if (url === '/results') {
      resultsCalls += 1;
      return { data: [] };
    }
    if (url === '/notifications') {
      notifPollParams.push(config?.params || {});
      return {
        data: [
          {
            id: 'notif_live_1',
            type: 'attendance',
            title: 'Attendance Marked',
            message: 'Marked Absent in Physics',
            data: { status: 'absent', subject: 'Physics', class_label: '10-A' },
          },
        ],
      };
    }
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_stu_live');
  localStorage.setItem('user', JSON.stringify(studentUser));

  // Start mounted with unreadLoaded: true, unreadCount: 0
  shims.notifications = { unreadCount: 0, unreadLoaded: true };
  const mount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(StudentDashboard))
  );

  try {
    assert.equal(notifPollParams.length, 0, 'Must not call /notifications while unreadCount is 0');
    const baselineStats = statsCalls;
    const baselineAtt = attCalls;
    const baselineComplaints = complaintsCalls;
    const baselineResults = resultsCalls;

    // Transition 0 -> 1 live notification
    attendanceStatus = 'absent';
    shims.notifications = { unreadCount: 1, unreadLoaded: true };
    await mount.rerender(
      React.createElement(AuthProvider, null, React.createElement(StudentDashboard))
    );

    assert.equal(notifPollParams.length, 1, '0 -> 1 transition must trigger GET /notifications?limit=5');
    assert.deepEqual(notifPollParams[0], { limit: 5 });
    assert.ok(statsCalls > baselineStats, 'Stats must refresh on new attendance notification');
    assert.ok(attCalls > baselineAtt, 'Attendance must refresh on new attendance notification');
    assert.ok(complaintsCalls > baselineComplaints, 'Complaints must refresh on new attendance notification');
    assert.ok(resultsCalls > baselineResults, 'Results must refresh on new attendance notification');
    assert.match(mount.container.textContent, /Attendance Marked|Marked Absent in Physics/);
  } finally {
    mount.unmount();
  }
});

test('M2-Gate2 regression: NotificationContext resets unreadCount/unreadLoaded on u1 -> u2 switch and ignores late u1 response', async () => {
  const u1 = { id: 'u_nc_1', org_id: 'org1', role: 'student', first_name: 'One', last_name: 'S', full_name: 'One S', preferred_language: 'en' };
  const u2 = { id: 'u_nc_2', org_id: 'org1', role: 'student', first_name: 'Two', last_name: 'S', full_name: 'Two S', preferred_language: 'en' };

  let resolveU1 = null;
  let resolveU2 = null;

  resetComponentEnv(async (_method, url) => {
    const tok = localStorage.getItem('access_token');
    if (url === '/auth/me') return { data: tok === 'tok_u2' ? u2 : u1 };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/notifications/unread-count') {
      if (tok === 'tok_u1') {
        return new Promise((res) => {
          resolveU1 = () => res({ data: { count: 9 } });
        });
      }
      return new Promise((res) => {
        resolveU2 = () => res({ data: { count: 2 } });
      });
    }
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_u1');
  localStorage.setItem('refresh_token', 'ref_u1');
  localStorage.setItem('user', JSON.stringify(u1));
  localStorage.setItem('educore_saved_accounts', JSON.stringify([
    { user_id: 'u_nc_1', role: 'student', full_name: 'One S', access_token: 'tok_u1', refresh_token: 'ref_u1', user_data: u1 },
    { user_id: 'u_nc_2', role: 'student', full_name: 'Two S', access_token: 'tok_u2', refresh_token: 'ref_u2', user_data: u2 },
  ]));

  const { useAuth } = await import(pathToFileURL(path.join(bundleDir, 'AuthContext.mjs')).href);
  const { NotificationProvider, useNotifications } = await import(
    pathToFileURL(path.join(bundleDir, 'NotificationContext.mjs')).href
  );

  let authCtrl = null;
  let notifSnap = null;
  function Probe() {
    authCtrl = useAuth();
    notifSnap = useNotifications();
    return React.createElement('div', null, `${authCtrl.user?.id}:${notifSnap.unreadCount}:${String(notifSnap.unreadLoaded)}`);
  }

  const mount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(NotificationProvider, null, React.createElement(Probe)))
  );

  try {
    assert.equal(notifSnap.unreadCount, 0);
    assert.equal(notifSnap.unreadLoaded, false);

    // Switch u1 -> u2 while u1's /notifications/unread-count is still in-flight
    await act(async () => {
      authCtrl.switchAccount('u_nc_2');
      await new Promise((r) => setTimeout(r, 15));
    });
    assert.equal(authCtrl.user.id, 'u_nc_2');
    assert.equal(notifSnap.unreadCount, 0);
    assert.equal(notifSnap.unreadLoaded, false);

    // Resolve u1's late request -> MUST be ignored (neither count=9 nor unreadLoaded=true)
    await act(async () => {
      resolveU1?.();
      await new Promise((r) => setTimeout(r, 15));
    });
    assert.equal(notifSnap.unreadCount, 0, 'Late u1 response must not overwrite u2 unreadCount');
    assert.equal(notifSnap.unreadLoaded, false, 'Late u1 response must not mark u2 unreadLoaded=true');

    // Resolve u2's request -> sets u2 count=2 and unreadLoaded=true
    await act(async () => {
      resolveU2?.();
      await new Promise((r) => setTimeout(r, 15));
    });
    assert.equal(notifSnap.unreadCount, 2);
    assert.equal(notifSnap.unreadLoaded, true);
  } finally {
    mount.unmount();
  }
});

test('M2-Gate2 regression: ConversationSidebar ignores late in-flight /chat/conversations response on u1 -> u2 switch', async () => {
  const u1 = { id: 'u_cs_1', org_id: 'org1', role: 'teacher', first_name: 'One', last_name: 'T', full_name: 'One T', preferred_language: 'en' };
  const u2 = { id: 'u_cs_2', org_id: 'org1', role: 'teacher', first_name: 'Two', last_name: 'T', full_name: 'Two T', preferred_language: 'en' };

  let resolveU1 = null;
  resetComponentEnv(async (_method, url) => {
    const tok = localStorage.getItem('access_token');
    if (url === '/auth/me') return { data: tok === 'tok_u2' ? u2 : u1 };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/chat/conversations') {
      if (tok === 'tok_u1') {
        return new Promise((res) => {
          resolveU1 = () => res({
            data: [{ conversation_id: 'c_old', other_user_id: 's1', other_user_name: 'Stale U1 Contact', last_message: 'hi', unread_count: 8 }],
          });
        });
      }
      return {
        data: [{ conversation_id: 'c_new', other_user_id: 's2', other_user_name: 'Fresh U2 Contact', last_message: 'hello', unread_count: 1 }],
      };
    }
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_u1');
  localStorage.setItem('refresh_token', 'ref_u1');
  localStorage.setItem('user', JSON.stringify(u1));
  localStorage.setItem('educore_saved_accounts', JSON.stringify([
    { user_id: 'u_cs_1', role: 'teacher', full_name: 'One T', access_token: 'tok_u1', refresh_token: 'ref_u1', user_data: u1 },
    { user_id: 'u_cs_2', role: 'teacher', full_name: 'Two T', access_token: 'tok_u2', refresh_token: 'ref_u2', user_data: u2 },
  ]));

  const { useAuth } = await import(pathToFileURL(path.join(bundleDir, 'AuthContext.mjs')).href);
  const { default: ConversationSidebar } = await import(
    pathToFileURL(path.join(bundleDir, 'ConversationSidebar.mjs')).href
  );
  const { default: BottomNavComp } = await import(
    pathToFileURL(path.join(bundleDir, 'BottomNav.mjs')).href
  );

  let authCtrl = null;
  function Harness() {
    authCtrl = useAuth();
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(ConversationSidebar, { activeConversationId: null }),
      React.createElement(BottomNavComp, { role: 'teacher' })
    );
  }

  const mount = await mountWithRoot(React.createElement(AuthProvider, null, React.createElement(Harness)));
  try {
    await act(async () => {
      authCtrl.switchAccount('u_cs_2');
      await new Promise((r) => setTimeout(r, 20));
    });

    await act(async () => {
      resolveU1?.();
      await new Promise((r) => setTimeout(r, 20));
    });

    assert.match(mount.container.textContent, /Fresh U2 Contact/);
    assert.doesNotMatch(mount.container.textContent, /Stale U1 Contact/);
    assert.doesNotMatch(mount.container.textContent, /8/);
  } finally {
    mount.unmount();
  }
});

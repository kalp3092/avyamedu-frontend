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

// Install DOM/localStorage globals BEFORE loading ReactDOM / bundled modules
const dom = installDomGlobals();

const React = require(path.join(frontendRoot, 'node_modules', 'react'));
const JsxRuntime = require(path.join(frontendRoot, 'node_modules', 'react', 'jsx-runtime'));
const ReactDOM = require(path.join(frontendRoot, 'node_modules', 'react-dom'));
const ReactDOMClient = require(path.join(frontendRoot, 'node_modules', 'react-dom', 'client'));
const { renderToStaticMarkup } = require(path.join(frontendRoot, 'node_modules', 'react-dom', 'server.node.js'));
const act = React.act;

const enLocale = JSON.parse(
  fs.readFileSync(path.join(frontendRoot, 'src', 'i18n', 'locales', 'en.json'), 'utf8')
);
const guLocale = JSON.parse(
  fs.readFileSync(path.join(frontendRoot, 'src', 'i18n', 'locales', 'gu.json'), 'utf8')
);

function lookupKey(key, opts) {
  const dict = shims.i18n.useGuLocale && shims.i18n.language === 'gu' ? guLocale : enLocale;
  const resolve = (k) => {
    const parts = String(k).split('.');
    let cur = dict;
    for (const p of parts) {
      if (cur && typeof cur === 'object' && p in cur) cur = cur[p];
      else return null;
    }
    return typeof cur === 'string' ? cur : null;
  };
  let str = resolve(key);
  if (str === null && opts && typeof opts.count === 'number') {
    str = resolve(`${key}_${opts.count === 1 ? 'one' : 'other'}`);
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
    useGuLocale: false,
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
    navigate(to, opts) {
      shims.router.navigateCalls.push({ to, opts });
    },
  },
  api: {
    get: async () => ({ data: [] }),
    post: async () => ({ data: {} }),
    patch: async () => ({ data: {} }),
    put: async () => ({ data: {} }),
    delete: async () => ({ data: {} }),
  },
};

globalThis.__AVYAM_SHIMS__ = shims;

const bundleDir = process.env.AVYAMEDU_FRONTEND_BUNDLE_DIR;
if (!bundleDir) {
  throw new Error('AVYAMEDU_FRONTEND_BUNDLE_DIR must be set (run via node tests/run-tests.mjs)');
}

const { AuthProvider, useAuth } = await import(pathToFileURL(path.join(bundleDir, 'AuthContext.mjs')).href);
const { default: NewAnnouncement } = await import(pathToFileURL(path.join(bundleDir, 'NewAnnouncement.mjs')).href);
const { default: AdminReports } = await import(pathToFileURL(path.join(bundleDir, 'AdminReports.mjs')).href);
const { default: AdminDashboard } = await import(pathToFileURL(path.join(bundleDir, 'AdminDashboard.mjs')).href);
const { default: SettingsPage } = await import(pathToFileURL(path.join(bundleDir, 'SettingsPage.mjs')).href);
const { default: AdminSettings } = await import(pathToFileURL(path.join(bundleDir, 'AdminSettings.mjs')).href);
const { default: SuperAdminSettings } = await import(pathToFileURL(path.join(bundleDir, 'SuperAdminSettings.mjs')).href);
const { default: NotificationCenter } = await import(pathToFileURL(path.join(bundleDir, 'NotificationCenter.mjs')).href);
const { default: StudentDashboard } = await import(pathToFileURL(path.join(bundleDir, 'StudentDashboard.mjs')).href);
const { default: StudentAttendanceDetails } = await import(pathToFileURL(path.join(bundleDir, 'StudentAttendanceDetails.mjs')).href);
const { default: TeacherDashboard } = await import(pathToFileURL(path.join(bundleDir, 'TeacherDashboard.mjs')).href);
const { default: BottomNav } = await import(pathToFileURL(path.join(bundleDir, 'BottomNav.mjs')).href);
const { default: LanguageToggle } = await import(pathToFileURL(path.join(bundleDir, 'LanguageToggle.mjs')).href);
const { resolveNotificationContent } = await import(pathToFileURL(path.join(bundleDir, 'notificationL10n.mjs')).href);
const { normalizeUtcTimestamp, parseDateInput, formatLocalizedTime } = await import(pathToFileURL(path.join(bundleDir, 'dateFormat.mjs')).href);

function resetTestEnv(apiHandler) {
  dom.reset();
  shims.router.navigateCalls = [];
  shims.router.location = { pathname: '/', search: '', state: null };
  shims.i18n.language = 'en';
  shims.i18n.useGuLocale = false;
  shims.i18n.changeLanguageCalls = [];
  shims.api = {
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
    await new Promise((r) => setTimeout(r, 10));
  });
  return {
    container,
    async flush() {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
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

test('R1: NewAnnouncement and AdminReports render without ReferenceError and show user.org_name', async () => {
  // 1. SSR renderToStaticMarkup check for NewAnnouncement (never throws ReferenceError: user is not defined)
  resetTestEnv();
  const ssrHtml = renderToStaticMarkup(
    React.createElement(AuthProvider, null, React.createElement(NewAnnouncement))
  );
  assert.match(ssrHtml, /New Announcement/i);

  // 2. Mounted render with authenticated admin user having org_name
  const adminUser = {
    id: 'u_admin_1',
    email: 'admin@sunrise.edu',
    role: 'admin',
    first_name: 'Ada',
    last_name: 'Admin',
    full_name: 'Ada Admin',
    org_id: 'org_1',
    org_name: 'Sunrise Academy',
    org_logo_url: 'https://cdn.test/logo.png',
    preferred_language: 'en',
  };

  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') return { data: adminUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/classes') return { data: [{ id: 'c1', grade: '10', section: 'A' }] };
    if (url === '/teachers') return { data: [] };
    if (url === '/students') return { data: [] };
    if (url === '/admin/analytics') {
      return { data: { total_students: 12, total_teachers: 3, attendance_rate: 91, avg_results: 84 } };
    }
    if (url === '/admin/reports/breakdown') return { data: { class_reports: [], subject_reports: [] } };
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_admin');
  localStorage.setItem('user', JSON.stringify(adminUser));

  const annMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(NewAnnouncement))
  );
  try {
    assert.match(annMount.container.textContent, /Sunrise Academy Broadcast/);
  } finally {
    annMount.unmount();
  }

  // Also test AdminReports renders user.org_name without ReferenceError
  const reportsSsr = renderToStaticMarkup(
    React.createElement(AuthProvider, null, React.createElement(AdminReports))
  );
  assert.ok(typeof reportsSsr === 'string' && reportsSsr.length > 0);

  const reportsMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(AdminReports))
  );
  try {
    assert.match(reportsMount.container.textContent, /Sunrise Academy Institutional Reports/);
  } finally {
    reportsMount.unmount();
  }
});

test('R2: AuthContext refreshes /auth/me on mount (missing/corrupt user), switchAccount, logout fallback, and syncs educore_saved_accounts', async () => {
  let meCallCount = 0;
  let serverOrgName = 'Updated Horizon School';
  const freshAcc1 = {
    id: 'u1',
    email: 'u1@test.edu',
    role: 'teacher',
    first_name: 'One',
    last_name: 'User',
    full_name: 'One User',
    org_id: 'org_1',
    org_name: serverOrgName,
    org_logo_url: 'https://cdn.test/new.png',
    preferred_language: 'en',
  };
  const acc2 = {
    id: 'u2',
    email: 'u2@test.edu',
    role: 'admin',
    first_name: 'Two',
    last_name: 'Admin',
    full_name: 'Two Admin',
    org_id: 'org_1',
    org_name: 'Stale Name Two',
    org_logo_url: 'https://cdn.test/old.png',
    preferred_language: 'gu',
  };

  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') {
      meCallCount += 1;
      const activeToken = localStorage.getItem('access_token');
      if (activeToken === 'tok_u2') {
        return { data: { ...acc2, org_name: serverOrgName } };
      }
      return { data: { ...freshAcc1, org_name: serverOrgName } };
    }
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    return { data: [] };
  });

  // Case A: access_token present, localStorage.user is CORRUPT JSON -> must NOT crash & must call refreshUser()
  localStorage.setItem('access_token', 'tok_u1');
  localStorage.setItem('refresh_token', 'ref_u1');
  localStorage.setItem('user', '{broken-json');
  localStorage.setItem('educore_saved_accounts', JSON.stringify([
    { user_id: 'u1', email: 'u1@test.edu', full_name: 'One User', role: 'teacher', access_token: 'tok_u1', refresh_token: 'ref_u1', user_data: { id: 'u1', org_name: 'Stale One' } },
    { user_id: 'u2', email: 'u2@test.edu', full_name: 'Two Admin', role: 'admin', access_token: 'tok_u2', refresh_token: 'ref_u2', user_data: acc2 },
  ]));

  let authApi = null;
  function Probe() {
    authApi = useAuth();
    return React.createElement('div', null, authApi.user?.org_name || 'none');
  }

  const mountA = await mountWithRoot(React.createElement(AuthProvider, null, React.createElement(Probe)));
  try {
    assert.ok(meCallCount >= 1, 'Expected /auth/me to be called when localStorage.user was corrupt');
    assert.equal(mountA.container.textContent, 'Updated Horizon School');
    const savedAfterMount = JSON.parse(localStorage.getItem('educore_saved_accounts'));
    const u1Entry = savedAfterMount.find((a) => a.user_id === 'u1');
    assert.equal(u1Entry.user_data.org_name, 'Updated Horizon School');
  } finally {
    mountA.unmount();
  }

  // Case B: access_token present, localStorage.user is MISSING -> must call refreshUser() on mount
  meCallCount = 0;
  localStorage.removeItem('user');
  const mountB = await mountWithRoot(React.createElement(AuthProvider, null, React.createElement(Probe)));
  try {
    assert.ok(meCallCount >= 1, 'Expected /auth/me to be called when localStorage.user was missing');
    assert.equal(mountB.container.textContent, 'Updated Horizon School');

    // Case C: switchAccount('u2') updates user and refreshes /auth/me
    const beforeSwitch = meCallCount;
    serverOrgName = 'Brand New Org After Switch';
    await act(async () => {
      authApi.switchAccount('u2');
      await new Promise((r) => setTimeout(r, 15));
    });
    assert.ok(meCallCount > beforeSwitch, 'switchAccount() must trigger refreshUser()');
    assert.equal(authApi.user.id, 'u2');
    assert.equal(authApi.user.org_name, 'Brand New Org After Switch');

    // Case D: logout() falls back to u1 and refreshes /auth/me
    const beforeLogout = meCallCount;
    serverOrgName = 'Brand New Org After Logout Fallback';
    await act(async () => {
      authApi.logout();
      await new Promise((r) => setTimeout(r, 15));
    });
    assert.ok(meCallCount > beforeLogout, 'logout() multi-account fallback must trigger refreshUser()');
    assert.equal(authApi.user.id, 'u1');
    assert.equal(authApi.user.org_name, 'Brand New Org After Logout Fallback');
  } finally {
    mountB.unmount();
  }
});

test('R2: SettingsPage and AdminSettings preserve org_id, org_name, org_logo_url, preferred_language on switch and add account', async () => {
  const userTeacher = {
    id: 'u_tch',
    email: 'tch@org.edu',
    phone: '9999999999',
    role: 'teacher',
    first_name: 'Tch',
    last_name: 'One',
    full_name: 'Tch One',
    avatar: null,
    org_id: 'org_99',
    org_name: 'Preserved Org Name',
    org_logo_url: 'https://cdn.test/org99.png',
    preferred_language: 'gu',
    teacher_id: 't_1',
  };
  const userAdmin = {
    id: 'u_adm',
    email: 'adm@org.edu',
    phone: '8888888888',
    role: 'admin',
    first_name: 'Adm',
    last_name: 'Two',
    full_name: 'Adm Two',
    avatar: null,
    org_id: 'org_99',
    org_name: 'Preserved Org Name',
    org_logo_url: 'https://cdn.test/org99.png',
    preferred_language: 'en',
  };

  // 1. SettingsPage (teacher): handleSwitchProfile and handleAddNewAccount
  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') {
      const tok = localStorage.getItem('access_token');
      return { data: tok === 'tok_adm' ? userAdmin : userTeacher };
    }
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/teachers/stats') return { data: {} };
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_tch');
  localStorage.setItem('refresh_token', 'ref_tch');
  localStorage.setItem('user', JSON.stringify(userTeacher));
  localStorage.setItem('educore_saved_accounts', JSON.stringify([
    {
      user_id: 'u_adm',
      email: userAdmin.email,
      full_name: userAdmin.full_name,
      role: 'admin',
      access_token: 'tok_adm',
      refresh_token: 'ref_adm',
      user_data: userAdmin,
    },
  ]));
  shims.router.location = { pathname: '/teacher/settings', search: '', state: { initialView: 'switch-profile' } };

  const settingsMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(SettingsPage))
  );
  try {
    const switchCard = settingsMount.container
      .querySelectorAll((el) => el.tagName === 'DIV' && el.textContent.includes('Adm Two'))
      .find((el) => el.attributes.get('class')?.includes('cursor-pointer') || el.textContent.trim().startsWith('Adm Two'));
    assert.ok(switchCard, 'Expected saved account card for Adm Two in SettingsPage');

    await act(async () => {
      switchCard.click();
      await new Promise((r) => setTimeout(r, 15));
    });

    const activeUserAfterSwitch = JSON.parse(localStorage.getItem('user'));
    assert.equal(activeUserAfterSwitch.org_id, 'org_99');
    assert.equal(activeUserAfterSwitch.org_name, 'Preserved Org Name');
    assert.equal(activeUserAfterSwitch.org_logo_url, 'https://cdn.test/org99.png');
    assert.equal(activeUserAfterSwitch.preferred_language, 'en');

    const savedAfterSwitch = JSON.parse(localStorage.getItem('educore_saved_accounts'));
    const savedTch = savedAfterSwitch.find((a) => a.user_id === 'u_tch');
    assert.ok(savedTch, 'Previous teacher account must remain in educore_saved_accounts');
    assert.equal(savedTch.user_data?.org_name ?? savedTch.org_name, 'Preserved Org Name');
    assert.equal(savedTch.user_data?.org_id ?? savedTch.org_id, 'org_99');
    assert.equal(savedTch.user_data?.org_logo_url ?? savedTch.org_logo_url, 'https://cdn.test/org99.png');
    assert.equal(savedTch.user_data?.preferred_language ?? savedTch.preferred_language, 'gu');
  } finally {
    settingsMount.unmount();
  }

  // Test handleAddNewAccount on SettingsPage preserves org metadata on saved entry
  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') return { data: userTeacher };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/teachers/stats') return { data: {} };
    return { data: [] };
  });
  localStorage.setItem('access_token', 'tok_tch');
  localStorage.setItem('refresh_token', 'ref_tch');
  localStorage.setItem('user', JSON.stringify(userTeacher));
  localStorage.setItem('educore_saved_accounts', JSON.stringify([]));
  shims.router.location = { pathname: '/teacher/settings', search: '', state: { initialView: 'switch-profile' } };

  const settingsAddMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(SettingsPage))
  );
  try {
    const addBtn = settingsAddMount.container
      .querySelectorAll((el) => el.tagName === 'BUTTON' && el.textContent.includes('Add Existing Account'))[0];
    assert.ok(addBtn, 'Expected Add Existing Account button in SettingsPage');
    await act(async () => {
      addBtn.click();
      await new Promise((r) => setTimeout(r, 15));
    });
    const saved = JSON.parse(localStorage.getItem('educore_saved_accounts'));
    const entry = saved.find((a) => a.user_id === 'u_tch');
    assert.ok(entry);
    assert.equal(entry.user_data?.org_id ?? entry.org_id, 'org_99');
    assert.equal(entry.user_data?.org_name ?? entry.org_name, 'Preserved Org Name');
    assert.equal(entry.user_data?.org_logo_url ?? entry.org_logo_url, 'https://cdn.test/org99.png');
    assert.equal(entry.user_data?.preferred_language ?? entry.preferred_language, 'gu');
  } finally {
    settingsAddMount.unmount();
  }

  // 2. AdminSettings: handleSwitchProfile and handleAddNewAccount
  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') {
      const tok = localStorage.getItem('access_token');
      return { data: tok === 'tok_tch' ? userTeacher : userAdmin };
    }
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    return { data: [] };
  });
  localStorage.setItem('access_token', 'tok_adm');
  localStorage.setItem('refresh_token', 'ref_adm');
  localStorage.setItem('user', JSON.stringify(userAdmin));
  localStorage.setItem('educore_saved_accounts', JSON.stringify([
    {
      user_id: 'u_tch',
      email: userTeacher.email,
      full_name: userTeacher.full_name,
      role: 'teacher',
      access_token: 'tok_tch',
      refresh_token: 'ref_tch',
      user_data: userTeacher,
    },
  ]));

  const adminSettingsMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(AdminSettings))
  );
  try {
    const switchMenu = adminSettingsMount.container
      .querySelectorAll((el) => el.tagName === 'DIV' && el.textContent.includes('Switch Account') && el.textContent.includes('Switch to another saved'))
      .pop();
    assert.ok(switchMenu, 'Expected Switch Account menu tile in AdminSettings');
    await act(async () => {
      switchMenu.click();
      await new Promise((r) => setTimeout(r, 15));
    });

    // Test AdminSettings handleSwitchProfile preserves org metadata
    const switchCard = adminSettingsMount.container
      .querySelectorAll((el) => el.tagName === 'DIV' && el.textContent.includes('Tch One') && el.attributes.get('class')?.includes('cursor-pointer'))
      .pop();
    assert.ok(switchCard, 'Expected saved account card for Tch One in AdminSettings');
    await act(async () => {
      switchCard.click();
      await new Promise((r) => setTimeout(r, 15));
    });

    const activeAfterAdminSwitch = JSON.parse(localStorage.getItem('user'));
    assert.equal(activeAfterAdminSwitch.org_id, 'org_99');
    assert.equal(activeAfterAdminSwitch.org_name, 'Preserved Org Name');
    assert.equal(activeAfterAdminSwitch.org_logo_url, 'https://cdn.test/org99.png');
    assert.equal(activeAfterAdminSwitch.preferred_language, 'gu');
  } finally {
    adminSettingsMount.unmount();
  }

  // Test AdminSettings handleAddNewAccount preserves org metadata
  localStorage.setItem('access_token', 'tok_adm');
  localStorage.setItem('refresh_token', 'ref_adm');
  localStorage.setItem('user', JSON.stringify(userAdmin));
  localStorage.setItem('educore_saved_accounts', JSON.stringify([]));
  const adminAddMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(AdminSettings))
  );
  try {
    const switchMenu = adminAddMount.container
      .querySelectorAll((el) => el.tagName === 'DIV' && el.textContent.includes('Switch Account') && el.textContent.includes('Switch to another saved'))
      .pop();
    assert.ok(switchMenu, 'Expected Switch Account menu tile in AdminSettings');
    await act(async () => {
      switchMenu.click();
      await new Promise((r) => setTimeout(r, 15));
    });

    const addBtn = adminAddMount.container
      .querySelectorAll((el) => el.tagName === 'BUTTON' && el.textContent.includes('Add Existing Account'))[0];
    assert.ok(addBtn, 'Expected Add Existing Account button in AdminSettings');
    await act(async () => {
      addBtn.click();
      await new Promise((r) => setTimeout(r, 15));
    });

    const saved = JSON.parse(localStorage.getItem('educore_saved_accounts'));
    const entry = saved.find((a) => a.user_id === 'u_adm');
    assert.ok(entry);
    assert.equal(entry.user_data?.org_id ?? entry.org_id, 'org_99');
    assert.equal(entry.user_data?.org_name ?? entry.org_name, 'Preserved Org Name');
    assert.equal(entry.user_data?.org_logo_url ?? entry.org_logo_url, 'https://cdn.test/org99.png');
    assert.equal(entry.user_data?.preferred_language ?? entry.preferred_language, 'en');
  } finally {
    adminAddMount.unmount();
  }
});

test('R2: StudentDashboard & TeacherDashboard do not enter infinite refreshUser() or stats fetch loop when user object identity changes', async () => {
  const studentUser = {
    id: 'u_stu_loop',
    student_id: 'stu_loop',
    grade: '10',
    section: 'A',
    role: 'student',
    first_name: 'Sam',
    last_name: 'Loop',
    full_name: 'Sam Loop',
    org_id: 'org_1',
    org_name: 'Org V1',
    preferred_language: 'en',
  };

  let meCount = 0;
  let stuStatsCount = 0;

  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') {
      meCount += 1;
      // Return a fresh object reference every call (simulating live /auth/me update)
      return { data: { ...studentUser, org_name: `Org V${meCount}` } };
    }
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url.includes('/stats')) {
      stuStatsCount += 1;
      return {
        data: {
          attendance_percentage: 90,
          average_score: 85,
          total_tests: 2,
          attendance_points: { total_attendance_points: 10, current_streak: 3 },
          test_points: { total_test_points: 20, test_count: 2, breakdown: [] },
          total_points: 30,
          weekly_attendance: [],
          performance_trend: [],
        },
      };
    }
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_stu');
  localStorage.setItem('user', JSON.stringify(studentUser));

  let authCtrl = null;
  function Wrapper({ children }) {
    authCtrl = useAuth();
    return children;
  }

  const stuMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(Wrapper, null, React.createElement(StudentDashboard)))
  );
  try {
    await act(async () => {
      await authCtrl.refreshUser();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.ok(meCount <= 3, `Expected bounded /auth/me calls on StudentDashboard, got ${meCount}`);
    assert.ok(stuStatsCount <= 2, `Expected bounded /students/:id/stats calls (no [user] loop), got ${stuStatsCount}`);
  } finally {
    stuMount.unmount();
  }

  // TeacherDashboard loop guard check
  const teacherUser = {
    id: 'u_tch_loop',
    teacher_id: 'tch_loop',
    role: 'teacher',
    first_name: 'Tch',
    last_name: 'Loop',
    full_name: 'Tch Loop',
    org_id: 'org_1',
    org_name: 'Org V1',
    assigned_classes: ['10-A'],
    preferred_language: 'en',
  };

  meCount = 0;
  let tchStatsCount = 0;
  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') {
      meCount += 1;
      return { data: { ...teacherUser, org_name: `Org V${meCount}` } };
    }
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/teachers/stats') {
      tchStatsCount += 1;
      return { data: { total_students: 10, attendance_rate: 88, today_schedule: [], weekly_attendance: [], subject_performance: [], attendance_warnings: [] } };
    }
    if (url === '/schedules/active-now') return { data: null };
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_tch');
  localStorage.setItem('user', JSON.stringify(teacherUser));

  const tchMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(Wrapper, null, React.createElement(TeacherDashboard)))
  );
  try {
    await act(async () => {
      await authCtrl.refreshUser();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.ok(meCount <= 3, `Expected bounded /auth/me calls on TeacherDashboard, got ${meCount}`);
    assert.ok(tchStatsCount <= 2, `Expected bounded /teachers/stats calls (no [user] loop), got ${tchStatsCount}`);
  } finally {
    tchMount.unmount();
  }
});

test('R3: AdminDashboard renders SystemHealthRadar from analytics.system_health with zero hardcoded 78/72/85', async () => {
  const adminUser = {
    id: 'u_adm_r3',
    role: 'admin',
    first_name: 'Admin',
    last_name: 'Health',
    full_name: 'Admin Health',
    org_id: 'org_r3',
    org_name: 'Health School',
    preferred_language: 'en',
  };

  const realMetrics = {
    adoption: 62.5,
    attendance: 91.2,
    performance: 84.7,
    engagement: 45.0,
    retention: 95.5,
  };

  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') return { data: adminUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/admin/analytics') {
      return {
        data: {
          total_students: 20,
          total_teachers: 4,
          total_classes: 4,
          attendance_rate: '91.2',
          avg_results: '84.7',
          subject_performance: [],
          attendance_trend: [],
          grade_trend: [],
          section_comparison: [],
          faculty_spotlight: [],
          high_performers: [],
          attendance_warnings: [],
          system_health: realMetrics,
        },
      };
    }
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_adm_r3');
  localStorage.setItem('user', JSON.stringify(adminUser));

  const admMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(AdminDashboard))
  );
  try {
    const radarEl = admMount.container
      .querySelectorAll((el) => el.attributes.get('data-recharts') === 'RadarChart')[0];
    assert.ok(radarEl, 'Expected SystemHealthRadar to render RadarChart');
    const chartData = JSON.parse(radarEl.attributes.get('data-chart-data'));
    const byKey = Object.fromEntries(chartData.map((d) => [d.key, d.value]));
    assert.deepEqual(byKey, realMetrics);

    // Ensure dummy 78/72/85 values do NOT appear in radar text
    const text = admMount.container.textContent;
    assert.match(text, /62\.5%/);
    assert.match(text, /45%/);
    assert.match(text, /95\.5%/);
    assert.doesNotMatch(text, /\b78%\b/);
    assert.doesNotMatch(text, /\b72%\b/);
    assert.doesNotMatch(text, /\b85%\b/);
  } finally {
    admMount.unmount();
  }

  // Zero-data case: system_health all 0s must render 0%, never 78/72/85
  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') return { data: adminUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/admin/analytics') {
      return {
        data: {
          total_students: 0,
          total_teachers: 0,
          total_classes: 0,
          attendance_rate: '0.0',
          avg_results: '0.0',
          system_health: { adoption: 0, attendance: 0, performance: 0, engagement: 0, retention: 0 },
        },
      };
    }
    return { data: [] };
  });
  localStorage.setItem('access_token', 'tok_adm_r3');
  localStorage.setItem('user', JSON.stringify(adminUser));

  const zeroMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(AdminDashboard))
  );
  try {
    const radarEl = zeroMount.container
      .querySelectorAll((el) => el.attributes.get('data-recharts') === 'RadarChart')[0];
    assert.ok(radarEl);
    const chartData = JSON.parse(radarEl.attributes.get('data-chart-data'));
    const byKey = Object.fromEntries(chartData.map((d) => [d.key, d.value]));
    assert.deepEqual(byKey, { adoption: 0, attendance: 0, performance: 0, engagement: 0, retention: 0 });
  } finally {
    zeroMount.unmount();
  }
});

test('R2 regression: AuthContext + ProtectedRoute guard stays in loading state (never redirects to /login) on missing, corrupt, or array localStorage.user until /auth/me resolves', async () => {
  function ProtectedGuard() {
    const { user, loading } = useAuth();
    if (loading) return React.createElement('div', { 'data-state': 'loading' }, 'loading');
    if (!user) return React.createElement('div', { 'data-state': 'redirect' }, 'redirect:/login');
    return React.createElement('div', { 'data-state': 'ready' }, user.org_name || 'no-org');
  }

  for (const caseSpec of [
    { label: 'missing user', rawUser: null },
    { label: 'corrupt JSON user', rawUser: '{corrupt' },
    { label: 'array JSON user', rawUser: '[]' },
  ]) {
    let resolveMe;
    const mePromise = new Promise((res) => { resolveMe = res; });

    resetTestEnv(async (_method, url) => {
      if (url === '/auth/me') return mePromise;
      if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
      return { data: [] };
    });

    localStorage.setItem('access_token', 'tok_guard');
    if (caseSpec.rawUser !== null) {
      localStorage.setItem('user', caseSpec.rawUser);
    }

    const mount = await mountWithRoot(
      React.createElement(AuthProvider, null, React.createElement(ProtectedGuard))
    );
    try {
      // Before /auth/me resolves, must show 'loading' and NEVER 'redirect:/login'
      assert.equal(
        mount.container.textContent,
        'loading',
        `Expected 'loading' before /auth/me settles for ${caseSpec.label}, got '${mount.container.textContent}'`
      );

      await act(async () => {
        resolveMe({
          data: {
            id: 'u_guard',
            email: 'guard@school.edu',
            role: 'student',
            first_name: 'G',
            last_name: 'S',
            full_name: 'G S',
            org_id: 'org_g',
            org_name: 'Resolved Guard Academy',
            preferred_language: 'en',
          },
        });
        await new Promise((r) => setTimeout(r, 20));
      });

      assert.equal(
        mount.container.textContent,
        'Resolved Guard Academy',
        `Expected updated org_name after /auth/me resolves for ${caseSpec.label}`
      );
    } finally {
      mount.unmount();
    }
  }
});

test('R2 regression: BottomNav long-press switcher preserves org_id, org_name, org_logo_url, preferred_language, user_data and handles corrupt educore_saved_accounts', async () => {
  const adminUser = {
    id: 'u_bn_adm',
    email: 'adm@bn.edu',
    phone: '7777777777',
    role: 'admin',
    first_name: 'Admin',
    last_name: 'Bottom',
    full_name: 'Admin Bottom',
    avatar: null,
    org_id: 'org_bn',
    org_name: 'BottomNav Org',
    org_logo_url: 'https://cdn.test/bn-logo.png',
    preferred_language: 'gu',
  };

  const otherUser = {
    id: 'u_bn_tch',
    email: 'tch@bn.edu',
    phone: '6666666666',
    role: 'teacher',
    first_name: 'Teacher',
    last_name: 'Saved',
    full_name: 'Teacher Saved',
    avatar: null,
    org_id: 'org_bn',
    org_name: 'BottomNav Org',
    org_logo_url: 'https://cdn.test/bn-logo.png',
    preferred_language: 'en',
  };

  async function openBottomNavSheet(mount) {
    const accountLink = mount.container
      .querySelectorAll((el) => el.tagName === 'A' && el.textContent.includes('Account'))[0];
    assert.ok(accountLink, 'Expected Account NavLink in BottomNav');
    await act(async () => {
      accountLink.dispatchEvent({ type: 'mousedown' });
      await new Promise((r) => setTimeout(r, 650));
      accountLink.dispatchEvent({ type: 'mouseup' });
    });
    assert.match(mount.container.textContent, /Switch Accounts/);
  }

  // 1. handleAddNewAccount preserves full metadata AND handles corrupt educore_saved_accounts gracefully
  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') return { data: adminUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/chat/conversations') return { data: [] };
    return { data: [] };
  });
  localStorage.setItem('access_token', 'tok_bn_adm');
  localStorage.setItem('refresh_token', 'ref_bn_adm');
  localStorage.setItem('user', JSON.stringify(adminUser));
  localStorage.setItem('educore_saved_accounts', '{corrupt-saved-accounts');

  const addMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(BottomNav, { role: 'admin' }))
  );
  try {
    await openBottomNavSheet(addMount);
    const addBtn = addMount.container
      .querySelectorAll((el) => el.tagName === 'BUTTON' && el.textContent.includes('Add Existing Account'))[0];
    assert.ok(addBtn, 'Expected Add Existing Account button in BottomNav sheet');
    await act(async () => {
      addBtn.click();
      await new Promise((r) => setTimeout(r, 15));
    });

    const saved = JSON.parse(localStorage.getItem('educore_saved_accounts'));
    assert.ok(Array.isArray(saved), 'Expected valid educore_saved_accounts array after corrupt recovery');
    const entry = saved.find((a) => a.user_id === 'u_bn_adm');
    assert.ok(entry, 'Expected current admin saved into educore_saved_accounts');
    assert.equal(entry.org_id ?? entry.user_data?.org_id, 'org_bn');
    assert.equal(entry.org_name ?? entry.user_data?.org_name, 'BottomNav Org');
    assert.equal(entry.org_logo_url ?? entry.user_data?.org_logo_url, 'https://cdn.test/bn-logo.png');
    assert.equal(entry.preferred_language ?? entry.user_data?.preferred_language, 'gu');
    assert.equal(entry.user_data?.org_name, 'BottomNav Org');
  } finally {
    addMount.unmount();
  }

  // 2. handleSwitchProfile preserves org_id, org_name, org_logo_url, preferred_language, user_data on BOTH saved entry & active localStorage.user
  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') {
      const tok = localStorage.getItem('access_token');
      return { data: tok === 'tok_bn_tch' ? otherUser : adminUser };
    }
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/chat/conversations') return { data: [] };
    return { data: [] };
  });
  localStorage.setItem('access_token', 'tok_bn_adm');
  localStorage.setItem('refresh_token', 'ref_bn_adm');
  localStorage.setItem('user', JSON.stringify(adminUser));
  localStorage.setItem('educore_saved_accounts', JSON.stringify([
    {
      user_id: 'u_bn_tch',
      email: otherUser.email,
      phone: otherUser.phone,
      role: 'teacher',
      first_name: otherUser.first_name,
      last_name: otherUser.last_name,
      full_name: otherUser.full_name,
      avatar: null,
      org_id: 'org_bn',
      org_name: 'BottomNav Org',
      org_logo_url: 'https://cdn.test/bn-logo.png',
      preferred_language: 'en',
      access_token: 'tok_bn_tch',
      refresh_token: 'ref_bn_tch',
      user_data: otherUser,
    },
  ]));

  const switchMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(BottomNav, { role: 'admin' }))
  );
  try {
    await openBottomNavSheet(switchMount);
    const targetCard = switchMount.container
      .querySelectorAll((el) => el.tagName === 'DIV' && el.textContent.includes('Teacher Saved') && el.attributes.get('class')?.includes('cursor-pointer'))
      .pop();
    assert.ok(targetCard, 'Expected saved account card for Teacher Saved in BottomNav sheet');
    await act(async () => {
      targetCard.click();
      await new Promise((r) => setTimeout(r, 15));
    });

    const activeUser = JSON.parse(localStorage.getItem('user'));
    assert.equal(activeUser.id, 'u_bn_tch');
    assert.equal(activeUser.org_id, 'org_bn');
    assert.equal(activeUser.org_name, 'BottomNav Org');
    assert.equal(activeUser.org_logo_url, 'https://cdn.test/bn-logo.png');
    assert.equal(activeUser.preferred_language, 'en');

    const savedAfter = JSON.parse(localStorage.getItem('educore_saved_accounts'));
    const savedAdmin = savedAfter.find((a) => a.user_id === 'u_bn_adm');
    assert.ok(savedAdmin, 'Expected previous admin account preserved in educore_saved_accounts');
    assert.equal(savedAdmin.org_id ?? savedAdmin.user_data?.org_id, 'org_bn');
    assert.equal(savedAdmin.org_name ?? savedAdmin.user_data?.org_name, 'BottomNav Org');
    assert.equal(savedAdmin.org_logo_url ?? savedAdmin.user_data?.org_logo_url, 'https://cdn.test/bn-logo.png');
    assert.equal(savedAdmin.preferred_language ?? savedAdmin.user_data?.preferred_language, 'gu');
    assert.equal(savedAdmin.user_data?.org_name, 'BottomNav Org');
  } finally {
    switchMount.unmount();
  }
});

test('M3-R1: AuthContext.updateCredentialsSession and SettingsPage/AdminSettings/SuperAdminSettings update credentials via PUT /auth/me/credentials', async () => {
  const initialUser = {
    id: 'u_cred_1',
    email: 'old@school.edu',
    phone: null,
    role: 'student',
    first_name: 'Riya',
    last_name: 'Patel',
    full_name: 'Riya Patel',
    org_id: 'org_1',
    org_name: 'Sunrise School',
    preferred_language: 'en',
  };

  let linkedCalls = 0;
  let putPayloads = [];
  const updatedUser = {
    ...initialUser,
    email: 'new@school.edu',
    phone: '+91 9876543210',
  };

  let currentServerUser = initialUser;
  resetTestEnv(async (method, url, config) => {
    if (url === '/auth/me') return { data: currentServerUser };
    if (url === '/auth/linked-profiles') {
      linkedCalls += 1;
      return { data: { profiles: [] } };
    }
    if (method === 'put' && url === '/auth/me/credentials') {
      putPayloads.push(config.body);
      currentServerUser = updatedUser;
      return {
        data: {
          access_token: 'new_access_tok',
          refresh_token: 'new_refresh_tok',
          user: updatedUser,
        },
      };
    }
    return { data: [] };
  });

  localStorage.setItem('access_token', 'old_access_tok');
  localStorage.setItem('refresh_token', 'old_refresh_tok');
  localStorage.setItem('user', JSON.stringify(initialUser));
  localStorage.setItem('educore_saved_accounts', JSON.stringify([
    {
      user_id: 'u_cred_1',
      email: 'old@school.edu',
      full_name: 'Riya Patel',
      role: 'student',
      access_token: 'old_access_tok',
      refresh_token: 'old_refresh_tok',
      user_data: initialUser,
    },
  ]));

  let authApi = null;
  function Probe() {
    authApi = useAuth();
    return React.createElement('div', null, authApi.user?.email || '');
  }

  const probeMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(Probe))
  );
  try {
    const beforeLinked = linkedCalls;
    await act(async () => {
      authApi.updateCredentialsSession({
        access_token: 'new_access_tok',
        refresh_token: 'new_refresh_tok',
        user: updatedUser,
      });
      await new Promise((r) => setTimeout(r, 15));
    });
    assert.equal(localStorage.getItem('access_token'), 'new_access_tok');
    assert.equal(localStorage.getItem('refresh_token'), 'new_refresh_tok');
    assert.equal(JSON.parse(localStorage.getItem('user')).email, 'new@school.edu');
    const saved = JSON.parse(localStorage.getItem('educore_saved_accounts'));
    assert.equal(saved[0].access_token, 'new_access_tok');
    assert.equal(saved[0].email, 'new@school.edu');
    assert.ok(linkedCalls > beforeLinked, 'Expected updateCredentialsSession to refresh linkedProfiles');
  } finally {
    probeMount.unmount();
  }

  // Verify SettingsPage renders email, optional phone, current_password, new_password, confirm_password
  // and does not mark phone as required
  currentServerUser = updatedUser;
  shims.router.location = { pathname: '/student/settings', search: '', state: { initialView: 'profile-details' } };
  const settingsMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(SettingsPage))
  );
  try {
    const emailInput = settingsMount.container.querySelectorAll((el) => el.attributes.get('name') === 'email')[0];
    const phoneInput = settingsMount.container.querySelectorAll((el) => el.attributes.get('name') === 'phone')[0];
    const currPassInput = settingsMount.container.querySelectorAll((el) => el.attributes.get('name') === 'current_password')[0];
    const newPassInput = settingsMount.container.querySelectorAll((el) => el.attributes.get('name') === 'new_password')[0];
    const confPassInput = settingsMount.container.querySelectorAll((el) => el.attributes.get('name') === 'confirm_password')[0];

    assert.ok(emailInput, 'SettingsPage must include email input');
    assert.ok(phoneInput, 'SettingsPage must include phone input');
    assert.equal(phoneInput.hasAttribute('required'), false, 'Phone must not be required when empty');
    assert.ok(currPassInput, 'SettingsPage must include current_password input');
    assert.ok(newPassInput, 'SettingsPage must include new_password input');
    assert.ok(confPassInput, 'SettingsPage must include confirm_password input');

    // Submit form with unchanged email/phone/password (tests submit path & no required block on empty phone)
    const formEl = settingsMount.container.querySelectorAll((el) => el.tagName === 'FORM')[0];
    await act(async () => {
      formEl.dispatchEvent({ type: 'submit' });
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(putPayloads.length, 1, 'Expected PUT /auth/me/credentials to be called');
    assert.equal(putPayloads[0].email, 'new@school.edu');
    assert.equal(putPayloads[0].phone, '+91 9876543210');
  } finally {
    settingsMount.unmount();
  }

  // Verify AdminSettings my-profile view includes credentials fields
  const adminUser = {
    id: 'u_adm_cred',
    email: 'admin@school.edu',
    phone: '',
    role: 'admin',
    first_name: 'Admin',
    last_name: 'One',
    full_name: 'Admin One',
    org_id: 'org_1',
    org_name: 'Sunrise School',
    preferred_language: 'en',
  };
  resetTestEnv(async (method, url, config) => {
    if (url === '/auth/me') return { data: adminUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (method === 'put' && url === '/auth/me/credentials') {
      putPayloads.push(config.body);
      return { data: { access: 'adm_tok_2', refresh: 'adm_ref_2', user: adminUser } };
    }
    return { data: [] };
  });
  localStorage.setItem('access_token', 'adm_tok');
  localStorage.setItem('user', JSON.stringify(adminUser));
  const admMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(AdminSettings))
  );
  try {
    const accountTile = admMount.container
      .querySelectorAll((el) => el.tagName === 'DIV' && el.textContent.includes('Account Settings') && el.textContent.includes('Change your profile name'))
      .pop();
    assert.ok(accountTile, 'Expected Account Settings tile in AdminSettings');
    await act(async () => {
      accountTile.click();
      await new Promise((r) => setTimeout(r, 15));
    });
    const admEmail = admMount.container.querySelectorAll((el) => el.attributes.get('name') === 'email')[0];
    const admPhone = admMount.container.querySelectorAll((el) => el.attributes.get('name') === 'phone')[0];
    const admCurrPass = admMount.container.querySelectorAll((el) => el.attributes.get('name') === 'current_password')[0];
    assert.ok(admEmail && admPhone && admCurrPass, 'AdminSettings must expose email, phone, and current_password');
    assert.equal(admPhone.hasAttribute('required'), false, 'AdminSettings phone must not be required');
  } finally {
    admMount.unmount();
  }

  // Verify SuperAdminSettings My Credentials view
  const saUser = { ...adminUser, id: 'u_sa_cred', role: 'superadmin' };
  resetTestEnv(async (_method, url) => {
    if (url === '/auth/me') return { data: saUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === '/superadmin/admins') return { data: [] };
    return { data: [] };
  });
  localStorage.setItem('access_token', 'sa_tok');
  localStorage.setItem('user', JSON.stringify(saUser));
  const saMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(SuperAdminSettings))
  );
  try {
    const editBtn = saMount.container.querySelectorAll((el) => el.tagName === 'BUTTON' && el.textContent.includes('Edit Profile'))[0];
    assert.ok(editBtn, 'Expected Edit Profile button in SuperAdminSettings');
    await act(async () => {
      editBtn.click();
      await new Promise((r) => setTimeout(r, 15));
    });
    const saEmail = saMount.container.querySelectorAll((el) => el.attributes.get('name') === 'email')[0];
    const saCurrPass = saMount.container.querySelectorAll((el) => el.attributes.get('name') === 'current_password')[0];
    const saConfPass = saMount.container.querySelectorAll((el) => el.attributes.get('name') === 'confirm_password')[0];
    assert.ok(saEmail && saCurrPass && saConfPass, 'SuperAdminSettings must expose email, current_password, and confirm_password');
  } finally {
    saMount.unmount();
  }
});

test('M3-R2 & M3-R6: NotificationCenter includes LanguageToggle, translates bidirectionally EN<->GU, renders full multi-sentence remarks without truncation, and locale JSON keys match', async () => {
  // 1. JSON key parity check
  function flatKeys(o, p = '') {
    return Object.entries(o).flatMap(([k, v]) =>
      v && typeof v === 'object' && !Array.isArray(v) ? flatKeys(v, p ? `${p}.${k}` : k) : [p ? `${p}.${k}` : k]
    );
  }
  const enKeys = new Set(flatKeys(enLocale));
  const guKeys = new Set(flatKeys(guLocale));
  assert.deepEqual([...enKeys].filter((k) => !guKeys.has(k)), [], 'en.json keys missing from gu.json');
  assert.deepEqual([...guKeys].filter((k) => !enKeys.has(k)), [], 'gu.json keys missing from en.json');

  // 2. LanguageToggle renders અં / ગુ in Gujarati mode
  let currentLang = 'en';
  const studentUser = {
    id: 'u_notif_1',
    role: 'student',
    first_name: 'Kiran',
    last_name: 'Shah',
    full_name: 'Kiran Shah',
    preferred_language: currentLang,
  };

  const longRemark = 'Custom: The student showed significant progress in calculus problem solving today, however needs to carefully review integration by parts and submit all three remaining practice worksheets before Friday morning assembly.';
  const sampleNotifs = [
    {
      id: 'n1',
      type: 'attendance',
      title: 'Attendance Updated',
      message: 'Your attendance for Mathematics (Class 10-A) has been marked Absent.',
      is_read: false,
      created_at: new Date().toISOString(),
      data: {
        status: 'absent',
        subject: 'Mathematics',
        class_label: '10-A',
        title_en: 'Attendance Updated',
        message_en: 'Your attendance for Mathematics (Class 10-A) has been marked Absent.',
        title_gu: 'હાજરી અપડેટ',
        message_gu: 'Mathematics (ધોરણ 10-A) માટે તમારી હાજરી ગેરહાજર તરીકે નોંધાઈ છે.',
      },
    },
    {
      id: 'n2',
      type: 'complaint',
      title: 'Teacher Remark / Complaint',
      message: 'A teacher remark was recorded for Mathematics: ...',
      is_read: false,
      created_at: new Date().toISOString(),
      data: {
        subject: 'Mathematics',
        complaint_type: '7. Custom',
        complaint_text: longRemark,
      },
    },
  ];

  resetTestEnv(async (method, url) => {
    if (url === '/auth/me') return { data: { ...studentUser, preferred_language: currentLang } };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (method === 'patch' && url === '/auth/me/language') {
      currentLang = currentLang === 'en' ? 'gu' : 'en';
      shims.i18n.language = currentLang;
      return { data: { ...studentUser, preferred_language: currentLang } };
    }
    if (url === '/notifications') return { data: sampleNotifs };
    if (url === '/announcements') return { data: [] };
    return { data: [] };
  });
  shims.i18n.useGuLocale = true;

  localStorage.setItem('access_token', 'tok_notif');
  localStorage.setItem('user', JSON.stringify(studentUser));

  const ncMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(NotificationCenter))
  );
  try {
    // LanguageToggle is present right in NotificationCenter header
    const toggleBtn = ncMount.container.querySelectorAll(
      (el) => el.tagName === 'BUTTON' && el.attributes.get('aria-label')
    ).find((el) => el.textContent.includes('EN') && el.textContent.includes('GU'));
    assert.ok(toggleBtn, 'Expected LanguageToggle in NotificationCenter header');

    // Full multi-sentence remark must be rendered without truncation
    assert.ok(
      ncMount.container.textContent.includes('submit all three remaining practice worksheets before Friday morning assembly.'),
      'Expected full long teacher remark without truncation in NotificationCenter'
    );
    assert.doesNotMatch(ncMount.container.textContent, /\.\.\.\.\./);

    // Toggle to Gujarati
    await act(async () => {
      toggleBtn.click();
      await new Promise((r) => setTimeout(r, 30));
    });

    assert.equal(shims.i18n.language, 'gu');
    assert.match(ncMount.container.textContent, /સૂચનાઓ/);
    assert.match(ncMount.container.textContent, /અં/);
    assert.match(ncMount.container.textContent, /ગુ/);
    assert.match(ncMount.container.textContent, /હાજરી અપડેટ/);
    assert.match(ncMount.container.textContent, /શિક્ષકની નોંધ \/ ફરિયાદ/);
    assert.ok(
      ncMount.container.textContent.includes('submit all three remaining practice worksheets before Friday morning assembly.'),
      'Custom teacher remark text must remain verbatim and un-truncated in Gujarati mode'
    );

    // Verify notificationL10n bidirectional EN <-> GU
    const resolvedEn = resolveNotificationContent(sampleNotifs[0], 'en');
    const resolvedGu = resolveNotificationContent(sampleNotifs[0], 'gu');
    assert.equal(resolvedEn.title, 'Attendance Updated');
    assert.equal(resolvedGu.title, 'હાજરી અપડેટ');
  } finally {
    ncMount.unmount();
  }
});

test('M3-R3, M3-R4, M3-R5: StudentDashboard shows red Absent Today alert when absent (and omits when present), opens AbsenceDetailsModal with assigned teacher, and displays Teacher Remarks card', async () => {
  const studentUser = {
    id: 'u_stu_m3',
    student_id: 'stu_m3',
    grade: '10',
    section: 'A',
    role: 'student',
    first_name: 'Aarav',
    last_name: 'Mehta',
    full_name: 'Aarav Mehta',
    org_id: 'org_1',
    org_name: 'Avyam Academy',
    preferred_language: 'en',
  };

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const absentRecord = {
    id: 'att_1',
    student_id: 'u_stu_m3',
    date: todayStr,
    created_at: `${todayStr}T09:15:00.000Z`,
    status: 'absent',
    subject: 'Physics',
    grade: '10',
    section: 'A',
    class_label: '10-A',
    assigned_teacher_name: 'Dr. Kavita Rao',
  };

  const statsData = {
    attendance_percentage: 82,
    average_score: 88,
    total_tests: 3,
    absent_distinct_days: 4,
    attendance_points: { total_attendance_points: 50, current_streak: 2 },
    test_points: { total_test_points: 40, test_count: 3, breakdown: [] },
    total_points: 90,
    weekly_attendance: [],
    performance_trend: [],
  };

  const complaintsData = [
    {
      id: 'cmp_1',
      subject: 'Mathematics',
      date: todayStr,
      teacher_name: 'Prof. Nikhil Joshi',
      complaint_type: '1. Behaviour and classroom conduct',
      complaint_text: 'Talking during class\nCustom: Please practice algebra word problems at home.',
    },
  ];

  let todayAttendanceResponse = [absentRecord];

  resetTestEnv(async (_method, url, config) => {
    if (url === '/auth/me') return { data: studentUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === `/students/${studentUser.student_id}/stats`) return { data: statsData };
    if (url === '/students/leaderboard') return { data: [] };
    if (url === '/attendance/complaints/my') return { data: complaintsData };
    if (url === '/results') return { data: [{ id: 'res_1', subject: 'Science', test_title: 'Unit Test 1', remarks: 'Great lab report!', teacher_name: 'Ms. Desai', test_date: todayStr }] };
    if (url === '/attendance') {
      if (config?.params?.status === 'absent') return { data: [absentRecord] };
      return { data: todayAttendanceResponse };
    }
    if (url === '/notifications') return { data: [] };
    return { data: [] };
  });

  localStorage.setItem('access_token', 'tok_stu_m3');
  localStorage.setItem('user', JSON.stringify(studentUser));

  // Case 1: Absent today -> Red alert visible, Days Absent = 4, clicking opens AbsenceDetailsModal, Teacher Remarks rendered
  const mountAbsent = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(StudentDashboard))
  );
  try {
    const alertBanner = mountAbsent.container.querySelectorAll(
      (el) => el.attributes.get('data-testid') === 'absent-today-alert'
    )[0];
    assert.ok(alertBanner, 'Expected red Absent Today alert banner on StudentDashboard when absent today');
    assert.match(alertBanner.textContent, /Absent Today/);
    assert.match(alertBanner.textContent, /Physics/);
    assert.match(alertBanner.textContent, /Dr\. Kavita Rao/);

    const daysAbsentBtn = mountAbsent.container.querySelectorAll(
      (el) => el.attributes.get('data-testid') === 'days-absent-card'
    )[0];
    assert.ok(daysAbsentBtn, 'Expected Days Absent card on StudentDashboard');
    assert.match(daysAbsentBtn.textContent, /4/);

    const remarksCard = mountAbsent.container.querySelectorAll(
      (el) => el.attributes.get('data-testid') === 'teacher-remarks-card'
    )[0];
    assert.ok(remarksCard, 'Expected Teacher Remarks card on StudentDashboard');
    assert.match(remarksCard.textContent, /Talking during class/);
    assert.match(remarksCard.textContent, /Please practice algebra word problems at home\./);
    assert.match(remarksCard.textContent, /Great lab report!/);

    // Click Days Absent card -> opens AbsenceDetailsModal
    await act(async () => {
      daysAbsentBtn.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    const dialog = mountAbsent.container.querySelectorAll(
      (el) => el.attributes.get('role') === 'dialog'
    )[0];
    assert.ok(dialog, 'Expected AbsenceDetailsModal dialog to open on clicking Days Absent');
    assert.match(dialog.textContent, /Physics/);
    assert.match(dialog.textContent, /10-A/);
    assert.match(dialog.textContent, /Dr\. Kavita Rao/);
  } finally {
    mountAbsent.unmount();
  }

  // Case 2: Present today -> Red alert MUST be omitted
  todayAttendanceResponse = [{ ...absentRecord, status: 'present' }];
  const mountPresent = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(StudentDashboard))
  );
  try {
    const alertBanner = mountPresent.container.querySelectorAll(
      (el) => el.attributes.get('data-testid') === 'absent-today-alert'
    )[0];
    assert.equal(alertBanner, undefined, 'Red Absent Today alert must be omitted when student is not absent today');
  } finally {
    mountPresent.unmount();
  }

  // Case 3: StudentAttendanceDetails displays absent_distinct_days and opens AbsenceDetailsModal
  resetTestEnv(async (_method, url, config) => {
    if (url === '/auth/me') return { data: studentUser };
    if (url === '/auth/linked-profiles') return { data: { profiles: [] } };
    if (url === `/attendance/stats/${studentUser.id}`) {
      return { data: { total: 20, present: 16, absent: 6, absent_days: 6, absent_distinct_days: 4, late: 0, percentage: 80 } };
    }
    if (url === '/attendance') {
      if (config?.params?.status === 'absent') return { data: [absentRecord] };
      return { data: [absentRecord] };
    }
    return { data: [] };
  });
  localStorage.setItem('access_token', 'tok_stu_m3');
  localStorage.setItem('user', JSON.stringify(studentUser));

  const attDetailsMount = await mountWithRoot(
    React.createElement(AuthProvider, null, React.createElement(StudentAttendanceDetails))
  );
  try {
    const daysAbsentBtn = attDetailsMount.container.querySelectorAll(
      (el) => el.attributes.get('data-testid') === 'days-absent-card'
    )[0];
    assert.ok(daysAbsentBtn, 'Expected Days Absent card on StudentAttendanceDetails');
    assert.match(daysAbsentBtn.textContent, /4/, 'Expected absent_distinct_days (4) instead of row count (6)');
    await act(async () => {
      daysAbsentBtn.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    const dialog = attDetailsMount.container.querySelectorAll(
      (el) => el.attributes.get('role') === 'dialog'
    )[0];
    assert.ok(dialog, 'Expected AbsenceDetailsModal to open from StudentAttendanceDetails');
    assert.match(dialog.textContent, /Dr\. Kavita Rao/);
  } finally {
    attDetailsMount.unmount();
  }
});

test('M3-Gate2: dateFormat normalizes SQLite UTC timestamps & formats Gujarati AM/PM; notificationL10n handles legacy strings, unicode ellipsis truncation, and complaint_type', () => {
  // 1. SQLite UTC normalization
  assert.equal(normalizeUtcTimestamp('2026-12-29 09:15:00'), '2026-12-29T09:15:00Z');
  assert.equal(normalizeUtcTimestamp('2026-12-29T09:15:00'), '2026-12-29T09:15:00Z');
  assert.equal(normalizeUtcTimestamp('2026-12-29T09:15:00.000Z'), '2026-12-29T09:15:00.000Z');
  assert.equal(normalizeUtcTimestamp('2026-12-29'), '2026-12-29');

  const parsedSql = parseDateInput('2026-12-29 09:15:00');
  assert.ok(parsedSql && parsedSql.toISOString() === '2026-12-29T09:15:00.000Z');

  // 2. Gujarati AM/PM formatting (no English AM/PM)
  const guMorning = formatLocalizedTime(new Date(2026, 0, 1, 9, 5), 'gu', { hour: 'numeric', minute: '2-digit' });
  const guAfternoon = formatLocalizedTime(new Date(2026, 0, 1, 14, 30), 'gu', { hour: 'numeric' });
  assert.match(guMorning, /સવારે/);
  assert.doesNotMatch(guMorning, /\b(AM|PM)\b/);
  assert.match(guAfternoon, /બપોરે/);
  assert.doesNotMatch(guAfternoon, /\b(AM|PM)\b/);

  // 3. Legacy notifications in Gujarati (case-insensitive study material, test, homework, result, leave)
  const legacyMat = resolveNotificationContent({
    type: 'study_material',
    title: 'New study material: Physics',
    message: 'A new study material was added.',
  }, 'gu');
  assert.equal(legacyMat.title, 'નવું અભ્યાસ સાહિત્ય: Physics');
  assert.equal(legacyMat.message, 'નવું અભ્યાસ સાહિત્ય ઉમેરવામાં આવ્યું છે.');

  const legacyTest = resolveNotificationContent({
    type: 'test',
    title: 'New test: Algebra',
    message: 'A new test paper was added.',
  }, 'gu');
  assert.equal(legacyTest.title, 'નવી કસોટી: Algebra');
  assert.equal(legacyTest.message, 'નવું પ્રશ્નપત્ર ઉમેરવામાં આવ્યું છે.');

  const legacyHw = resolveNotificationContent({
    type: 'homework',
    title: 'New homework: Ch 3',
    message: 'New homework in Mathematics (Due: 2026-12-31).',
  }, 'gu');
  assert.equal(legacyHw.title, 'નવું ગૃહકાર્ય: Ch 3');
  assert.equal(legacyHw.message, 'Mathematics માં નવું ગૃહકાર્ય આપવામાં આવ્યું છે (અંતિમ તારીખ: 2026-12-31).');

  const legacyHwMultiline = resolveNotificationContent({
    type: 'homework',
    title: 'New homework: Ch 4',
    message: 'New homework in Physics.\nSolve 10 problems.',
  }, 'gu');
  assert.equal(legacyHwMultiline.title, 'નવું ગૃહકાર્ય: Ch 4');
  assert.equal(legacyHwMultiline.message, 'Physics માં નવું ગૃહકાર્ય આપવામાં આવ્યું છે.\nSolve 10 problems.');

  const legacyRes = resolveNotificationContent({
    type: 'result',
    title: 'New result: Science',
    message: 'You scored 45/50 (90%) in Unit 1.',
  }, 'gu');
  assert.equal(legacyRes.title, 'નવું પરિણામ: Science');
  assert.match(legacyRes.message, /45\/50/);

  const legacyLeaveReq = resolveNotificationContent({
    type: 'leave',
    title: 'New leave request',
    message: 'Riya requested Sick (2026-12-29 to 2026-12-30)',
  }, 'gu');
  assert.equal(legacyLeaveReq.title, 'નવી રજા વિનંતી');
  assert.match(legacyLeaveReq.message, /અરજી કરી છે/);

  const legacyLeaveDec = resolveNotificationContent({
    type: 'leave',
    title: 'Leave approved',
    message: 'Your leave request was approved: Rest well',
  }, 'gu');
  assert.match(legacyLeaveDec.title, /મંજૂર/);
  assert.match(legacyLeaveDec.message, /મંજૂર કરવામાં આવી છે: Rest well/);

  // 4. Unicode ellipsis (\u2026) truncation guard & complaint_type Gujarati translation
  const fullRemark = 'Talking during class';
  const truncatedNotif = {
    type: 'complaint',
    title: 'Teacher Remark / Complaint',
    message: 'A teacher remark was recorded…',
    data: {
      subject: 'Maths',
      complaint_type: '1. Behaviour and classroom conduct',
      complaint_text: fullRemark,
      message_gu: 'Maths માટે શિક્ષકની નોંધ ઉમેરવામાં આવી છે:…',
    },
  };
  const resolvedGu = resolveNotificationContent(truncatedNotif, 'gu');
  assert.match(resolvedGu.message, /વર્તન અને વર્ગખંડની શિસ્ત/);
  assert.match(resolvedGu.message, /ચાલુ ક્લાસમાં વાતો કરે છે/);
  assert.ok(!resolvedGu.message.endsWith('\u2026'));
});


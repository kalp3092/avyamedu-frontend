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

function lookupKey(key, opts) {
  const parts = String(key).split('.');
  let cur = enLocale;
  for (const p of parts) {
    if (cur && typeof cur === 'object' && p in cur) cur = cur[p];
    else return key;
  }
  if (typeof cur !== 'string') return key;
  if (!opts) return cur;
  return cur.replace(/\{\{(\w+)\}\}/g, (_, k) => (opts[k] !== undefined ? String(opts[k]) : ''));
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
const { default: StudentDashboard } = await import(pathToFileURL(path.join(bundleDir, 'StudentDashboard.mjs')).href);
const { default: TeacherDashboard } = await import(pathToFileURL(path.join(bundleDir, 'TeacherDashboard.mjs')).href);
const { default: BottomNav } = await import(pathToFileURL(path.join(bundleDir, 'BottomNav.mjs')).href);

function resetTestEnv(apiHandler) {
  dom.reset();
  shims.router.navigateCalls = [];
  shims.router.location = { pathname: '/', search: '', state: null };
  shims.i18n.language = 'en';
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


import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const esbuild = require(path.join(frontendRoot, 'node_modules', 'esbuild'));

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avyamedu-frontend-tests-'));
const shimmedDir = path.join(tempDir, 'shimmed');
const unshimmedDir = path.join(tempDir, 'unshimmed');

const testShimsPlugin = {
  name: 'avyamedu-frontend-test-shims',
  setup(build) {
    // Share the single React / ReactDOM instance provided by the test process
    build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'shim' }));
    build.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({ path: 'react/jsx-runtime', namespace: 'shim' }));
    build.onResolve({ filter: /^react\/jsx-dev-runtime$/ }, () => ({ path: 'react/jsx-dev-runtime', namespace: 'shim' }));
    build.onResolve({ filter: /^react-dom$/ }, () => ({ path: 'react-dom', namespace: 'shim' }));
    build.onResolve({ filter: /^react-dom\/client$/ }, () => ({ path: 'react-dom/client', namespace: 'shim' }));
    build.onResolve({ filter: /^react-router-dom$/ }, () => ({ path: 'react-router-dom', namespace: 'shim' }));
    build.onResolve({ filter: /^react-i18next$/ }, () => ({ path: 'react-i18next', namespace: 'shim' }));
    build.onResolve({ filter: /^recharts$/ }, () => ({ path: 'recharts', namespace: 'shim' }));
    build.onResolve({ filter: /\/components\/common\/Icon(\.jsx)?$/ }, () => ({ path: 'common/Icon', namespace: 'shim' }));

    // Intercept api/axios, i18n, Icon, NotificationContext relative imports from anywhere inside src/
    build.onResolve({ filter: /\/api\/axios(\.js)?$/ }, () => ({ path: 'api/axios', namespace: 'shim' }));
    build.onResolve({ filter: /(^|\/)i18n(\/index(\.js)?)?$/ }, () => ({ path: 'i18n', namespace: 'shim' }));
    build.onResolve({ filter: /\/context\/NotificationContext(\.jsx?)?$/ }, (args) => {
      if (args.kind === 'entry-point') return;
      return { path: 'context/NotificationContext', namespace: 'shim' };
    });

    build.onLoad({ filter: /.*/, namespace: 'shim' }, (args) => {
      switch (args.path) {
        case 'react':
          return {
            loader: 'js',
            contents: `
              const R = globalThis.__AVYAM_SHIMS__.React;
              export default R;
              export const {
                Children, Component, Fragment, PureComponent, StrictMode, Suspense,
                cloneElement, createContext, createElement, createRef, forwardRef,
                isValidElement, lazy, memo, startTransition, useCallback, useContext,
                useDebugValue, useDeferredValue, useEffect, useId, useImperativeHandle,
                useInsertionEffect, useLayoutEffect, useMemo, useReducer, useRef,
                useState, useSyncExternalStore, useTransition
              } = R;
            `,
          };
        case 'react/jsx-runtime':
        case 'react/jsx-dev-runtime':
          return {
            loader: 'js',
            contents: `
              const J = globalThis.__AVYAM_SHIMS__.JsxRuntime;
              export const { Fragment, jsx, jsxs, jsxDEV } = J;
              export default J;
            `,
          };
        case 'react-dom':
          return {
            loader: 'js',
            contents: `
              const RD = globalThis.__AVYAM_SHIMS__.ReactDOM;
              export default RD;
              export const { createPortal, flushSync } = RD;
            `,
          };
        case 'react-dom/client':
          return {
            loader: 'js',
            contents: `
              const RDC = globalThis.__AVYAM_SHIMS__.ReactDOMClient;
              export default RDC;
              export const { createRoot, hydrateRoot } = RDC;
            `,
          };
        case 'react-router-dom':
          return {
            loader: 'js',
            contents: `
              const R = globalThis.__AVYAM_SHIMS__.React;
              const S = () => globalThis.__AVYAM_SHIMS__.router;
              export function useNavigate() { return S().navigate; }
              export function useLocation() { return S().location; }
              export function useParams() { return S().params || {}; }
              export function NavLink({ to, children, className, ...rest }) {
                const cls = typeof className === 'function' ? className({ isActive: false }) : className;
                return R.createElement('a', { href: typeof to === 'string' ? to : to?.pathname || '#', className: cls, ...rest }, children);
              }
              export function Link({ to, children, ...rest }) {
                return R.createElement('a', { href: typeof to === 'string' ? to : to?.pathname || '#', ...rest }, children);
              }
            `,
          };
        case 'react-i18next':
          return {
            loader: 'js',
            contents: `
              export function useTranslation() {
                return {
                  t: (k, opts) => globalThis.__AVYAM_SHIMS__.translate(k, opts),
                  i18n: globalThis.__AVYAM_SHIMS__.i18n,
                };
              }
              export const initReactI18next = { type: '3rdParty', init() {} };
            `,
          };
        case 'i18n':
          return {
            loader: 'js',
            contents: `export default { changeLanguage: (lng) => globalThis.__AVYAM_SHIMS__.i18n.changeLanguage(lng) };`,
          };
        case 'api/axios':
          return {
            loader: 'js',
            contents: `
              export function clearApiCache() {
                globalThis.__AVYAM_SHIMS__.api.clearApiCache?.();
              }
              const proxy = {
                get: (...a) => globalThis.__AVYAM_SHIMS__.api.get(...a),
                post: (...a) => globalThis.__AVYAM_SHIMS__.api.post(...a),
                patch: (...a) => globalThis.__AVYAM_SHIMS__.api.patch(...a),
                put: (...a) => globalThis.__AVYAM_SHIMS__.api.put(...a),
                delete: (...a) => globalThis.__AVYAM_SHIMS__.api.delete(...a),
              };
              export default proxy;
            `,
          };
        case 'recharts':
          return {
            loader: 'js',
            contents: `
              const R = globalThis.__AVYAM_SHIMS__.React;
              const box = (name) => function ChartStub(props) {
                const attrs = { 'data-recharts': name };
                if (props.data !== undefined) attrs['data-chart-data'] = JSON.stringify(props.data);
                if (props.dataKey !== undefined) attrs['data-key'] = String(props.dataKey);
                return R.createElement('div', attrs, typeof props.children === 'function' ? null : props.children);
              };
              export const ResponsiveContainer = box('ResponsiveContainer');
              export const RadarChart = box('RadarChart');
              export const Radar = box('Radar');
              export const PolarGrid = box('PolarGrid');
              export const PolarAngleAxis = box('PolarAngleAxis');
              export const PolarRadiusAxis = box('PolarRadiusAxis');
              export const Tooltip = box('Tooltip');
              export const Legend = box('Legend');
              export const AreaChart = box('AreaChart');
              export const Area = box('Area');
              export const BarChart = box('BarChart');
              export const Bar = box('Bar');
              export const PieChart = box('PieChart');
              export const Pie = box('Pie');
              export const Cell = box('Cell');
              export const XAxis = box('XAxis');
              export const YAxis = box('YAxis');
              export const CartesianGrid = box('CartesianGrid');
              export const ScatterChart = box('ScatterChart');
              export const Scatter = box('Scatter');
              export const ReferenceLine = box('ReferenceLine');
              export const ZAxis = box('ZAxis');
              export const Line = box('Line');
              export const LineChart = box('LineChart');
              export const ComposedChart = box('ComposedChart');
              export const RadialBarChart = box('RadialBarChart');
              export const RadialBar = box('RadialBar');
            `,
          };
        case 'common/Icon':
          return {
            loader: 'js',
            contents: `
              const R = globalThis.__AVYAM_SHIMS__.React;
              export default function Icon({ name, className = '' }) {
                return R.createElement('span', { 'data-icon': name, className });
              }
            `,
          };
        case 'context/NotificationContext':
          return {
            loader: 'js',
            contents: `
              export function NotificationProvider({ children }) { return children; }
              export function useNotifications() {
                return globalThis.__AVYAM_SHIMS__.notifications || { unreadCount: 0, unreadLoaded: true, notifications: [], refreshUnread: () => {}, refreshUnreadCount: () => {}, markAllRead: () => {} };
              }
            `,
          };
        default:
          return null;
      }
    });
  },
};

try {
  await esbuild.build({
    entryPoints: {
      AuthContext: path.join(frontendRoot, 'src', 'context', 'AuthContext.jsx'),
      NotificationContext: path.join(frontendRoot, 'src', 'context', 'NotificationContext.jsx'),
      ConversationSidebar: path.join(frontendRoot, 'src', 'components', 'chat', 'ConversationSidebar.jsx'),
      NewAnnouncement: path.join(frontendRoot, 'src', 'pages', 'admin', 'NewAnnouncement.jsx'),
      AdminReports: path.join(frontendRoot, 'src', 'pages', 'admin', 'AdminReports.jsx'),
      AdminDashboard: path.join(frontendRoot, 'src', 'pages', 'admin', 'AdminDashboard.jsx'),
      SettingsPage: path.join(frontendRoot, 'src', 'pages', 'shared', 'SettingsPage.jsx'),
      AdminSettings: path.join(frontendRoot, 'src', 'pages', 'admin', 'AdminSettings.jsx'),
      SuperAdminSettings: path.join(frontendRoot, 'src', 'pages', 'superadmin', 'SuperAdminSettings.jsx'),
      NotificationCenter: path.join(frontendRoot, 'src', 'pages', 'shared', 'NotificationCenter.jsx'),
      ChatConversation: path.join(frontendRoot, 'src', 'pages', 'shared', 'ChatConversation.jsx'),
      StudentDashboard: path.join(frontendRoot, 'src', 'pages', 'student', 'StudentDashboard.jsx'),
      StudentAttendanceDetails: path.join(frontendRoot, 'src', 'pages', 'student', 'StudentAttendanceDetails.jsx'),
      TeacherDashboard: path.join(frontendRoot, 'src', 'pages', 'teacher', 'TeacherDashboard.jsx'),
      BottomNav: path.join(frontendRoot, 'src', 'components', 'layout', 'BottomNav.jsx'),
      LanguageToggle: path.join(frontendRoot, 'src', 'components', 'common', 'LanguageToggle.jsx'),
      notificationL10n: path.join(frontendRoot, 'src', 'utils', 'notificationL10n.js'),
      dateFormat: path.join(frontendRoot, 'src', 'utils', 'dateFormat.js'),
    },
    outdir: shimmedDir,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    jsx: 'automatic',
    define: {
      'import.meta.env': '{}',
    },
    loader: {
      '.png': 'dataurl',
      '.jpg': 'dataurl',
      '.svg': 'dataurl',
      '.json': 'json',
    },
    plugins: [testShimsPlugin],
    logLevel: 'silent',
  });

  const axiosEntryUrl = pathToFileURL(path.join(frontendRoot, 'node_modules', 'axios', 'index.js')).href;
  await esbuild.build({
    entryPoints: {
      axios: path.join(frontendRoot, 'src', 'api', 'axios.js'),
      cacheStorage: path.join(frontendRoot, 'src', 'api', 'cacheStorage.js'),
    },
    outdir: unshimmedDir,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    define: {
      'import.meta.env': '{}',
    },
    plugins: [
      {
        name: 'external-axios-absolute',
        setup(build) {
          build.onResolve({ filter: /^axios$/ }, () => ({ path: axiosEntryUrl, external: true }));
        },
      },
    ],
    logLevel: 'silent',
  });

  const frontendTestFile = path.join(__dirname, 'frontend.test.mjs');
  const cacheTestFile = path.join(__dirname, 'cache_and_polling.test.mjs');
  const result = spawnSync(process.execPath, ['--test', frontendTestFile, cacheTestFile], {
    cwd: frontendRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      AVYAMEDU_FRONTEND_BUNDLE_DIR: shimmedDir,
      AVYAMEDU_FRONTEND_UNSHIMMED_DIR: unshimmedDir,
    },
  });

  process.exitCode = result.status ?? 1;
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

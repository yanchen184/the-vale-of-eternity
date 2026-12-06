import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const here = path.dirname(fileURLToPath(import.meta.url))
const appSrc = path.resolve(here, '../src')

/** 遊戲規則直接沿用前端的 src；`@/lib/firebase` 換成伺服器版。 */
const appAlias = {
  name: 'app-alias',
  setup(build) {
    build.onResolve({ filter: /^@\/lib\/firebase$/ }, () => ({ path: path.resolve(here, 'src/server-firebase.ts') }))
    build.onResolve({ filter: /^@\// }, args => build.resolve(`./${args.path.slice(2)}`, { resolveDir: appSrc, kind: args.kind }))
  },
}

await build({
  entryPoints: [path.resolve(here, 'src/index.ts')],
  outfile: path.resolve(here, 'lib/index.js'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['firebase', 'firebase/*', 'firebase-admin', 'firebase-admin/*', 'firebase-functions', 'firebase-functions/*'],
  define: {
    'import.meta.env': JSON.stringify({ BASE_URL: '/', DEV: false, PROD: true, MODE: 'production' }),
  },
  plugins: [appAlias],
  logLevel: 'info',
})
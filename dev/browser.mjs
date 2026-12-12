// Dev browser: Playwright Chromium with the extension loaded and a persistent profile.
// Usage: npm run browser [-- <url>]
// Env: CNYS_SOCKET_URL — sync server URL to use instead of the one in hdrezka/cnys.js
//      CNYS_CDP_PORT   — remote debugging port for dev/probe.mjs (default 9333)
import { chromium } from 'playwright'
import { cpSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const extDir = join(root, '.dev', 'ext')
// CNYS_PROFILE=<name> keeps a second sign-in (a guest, a Premium account) beside the default one.
const profileDir = join(root, '.dev', process.env.CNYS_PROFILE || 'profile')
const port = process.env.CNYS_CDP_PORT || '9333'
const url = process.argv[2] || 'https://rezka.ag/'

// Chrome refuses to load an unpacked extension whose folder holds names starting
// with "_" (node_modules has them), so load a copy of the extension files only.
rmSync(extDir, { recursive: true, force: true })
mkdirSync(extDir, { recursive: true })
for (const entry of ['manifest.json', 'hdrezka', 'images', 'socket.io.min.js']) {
  cpSync(join(root, entry), join(extDir, entry), { recursive: true })
}

if (process.env.CNYS_SOCKET_URL) {
  const file = join(extDir, 'hdrezka', 'cnys.js')
  const src = readFileSync(file, 'utf8')
  const patched = src.replace(/const socketUrl = '[^']*'/, `const socketUrl = '${process.env.CNYS_SOCKET_URL}'`)
  if (patched === src) throw new Error('socketUrl line not found in hdrezka/cnys.js')
  writeFileSync(file, patched)
}

const context = await chromium.launchPersistentContext(profileDir, {
  headless: false,
  viewport: null,
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    `--remote-debugging-port=${port}`,
  ],
})

const page = context.pages()[0] || await context.newPage()
await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(err => console.error(err.message))
console.log(`ready: extension from ${extDir}, CDP on http://127.0.0.1:${port}`)

context.on('close', () => process.exit(0))
process.on('SIGINT', () => context.close())

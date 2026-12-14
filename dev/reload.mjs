// Reloads the extension in the running dev browser: the window, its tabs and the sign-in stay.
// Copies the current files into .dev/ext, reloads the extension, then reloads the open pages of the site
// (a reloaded extension takes its styles out of the pages it was in).
// Usage: npm run browser (once), then npm run reload after each change.
// Env: CNYS_SOCKET_URL, CNYS_CDP_PORT — as in dev/browser.mjs
import { chromium } from 'playwright'
import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const extDir = join(root, '.dev', 'ext')
const port = process.env.CNYS_CDP_PORT || '9333'

for (const entry of ['manifest.json', 'hdrezka', 'images']) {
  cpSync(join(root, entry), join(extDir, entry), { recursive: true, force: true })
}

if (process.env.CNYS_SOCKET_URL) {
  const file = join(extDir, 'hdrezka', 'room.js')
  const src = readFileSync(file, 'utf8')
  const patched = src.replace(/const SYNC_SERVER = '[^']*'/, `const SYNC_SERVER = '${process.env.CNYS_SOCKET_URL}'`)
  if (patched === src) throw new Error('SYNC_SERVER line not found in hdrezka/room.js')
  writeFileSync(file, patched)
}

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
const context = browser.contexts()[0]

const manager = await context.newPage()
await manager.goto('chrome://extensions/')
const reload = () => manager.evaluate(async () => {
  // Without developer mode a reloaded unpacked extension comes back switched off.
  await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })
  const unpacked = async () => (await chrome.developerPrivate.getExtensionsInfo()).filter(item => item.location === 'UNPACKED')
  for (const item of await unpacked()) await chrome.developerPrivate.reload(item.id, { failQuietly: true })
  await new Promise(done => setTimeout(done, 1500))
  return (await unpacked()).map(item => `${item.name} ${item.version} ${item.state}`)
})
let state = await reload()
// A reload that failed (its files were being copied by another reload at that moment) unloads the extension,
// and one loaded from the command line does not come back by itself: it is loaded again from .dev/ext.
if (!state.length) {
  const session = await browser.newBrowserCDPSession()
  await session.send('Extensions.loadUnpacked', { path: extDir })
  await session.detach()
  state = (await reload()).map(line => `${line} (loaded again)`)
}
await manager.close()

const pages = context.pages().filter(page => /^https?:/.test(page.url()))
await Promise.all(pages.map(page => page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {})))

console.log(`reloaded: ${state.join(', ') || 'no unpacked extension found'}; pages refreshed: ${pages.length}`)
await browser.close()

// Signs the running dev browser in to the rezka account kept in .dev/rezka-account.json (outside git):
// { "login": "<login or e-mail>", "password": "<password>" }. The values never reach the output.
// Usage: npm run browser (once), then npm run login.
// Env: CNYS_CDP_PORT — as in dev/browser.mjs
import { chromium } from 'playwright'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const ACCOUNT_FILE = join(root, '.dev', 'rezka-account.json')
const SITE = 'https://rezka.ag'
const LOGIN_ENDPOINT = '/ajax/login/' // the site's own login form posts here
const port = process.env.CNYS_CDP_PORT || '9333'

if (!existsSync(ACCOUNT_FILE)) {
  console.error(`login: no ${ACCOUNT_FILE} — write { "login": "…", "password": "…" } there`)
  process.exit(1)
}
const { login, password } = JSON.parse(readFileSync(ACCOUNT_FILE, 'utf8'))
if (!login || !password) {
  console.error('login: the account file needs "login" and "password"')
  process.exit(1)
}

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
const context = browser.contexts()[0]
// Signed in already (the site keeps dle_user_id): the site would refuse a second sign-in.
if ((await context.cookies([SITE])).some(cookie => cookie.name === 'dle_user_id')) {
  console.log('signed in already: sign out on the site first to change the account')
  await browser.close()
  process.exit(0)
}
// A page of its own, closed at the end: closing the last tab would end the browser.
const page = await context.newPage()
try {
  await page.goto(SITE, { waitUntil: 'domcontentloaded' })
  const answer = await page.evaluate(
    async ([endpoint, name, secret]) => {
      const response = await fetch(endpoint, {
        method: 'POST',
        body: new URLSearchParams({ login_name: name, login_password: secret, login_not_save: '0' }),
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      })
      try {
        const json = await response.json()
        return { ok: json.success === true, message: json.message || '' }
      } catch {
        return { ok: false, message: `HTTP ${response.status}` }
      }
    },
    [LOGIN_ENDPOINT, login, password],
  )
  if (!answer.ok) {
    // The site's words may name the account: not printed.
    console.error(`login: the site refused (${answer.message ? 'see the site' : 'no reason given'})`)
    process.exitCode = 1
  } else {
    await page.goto(`${SITE}/continue/`, { waitUntil: 'domcontentloaded' })
    const premium = await page.evaluate(() => /b-premium_user/.test(document.body.className))
    console.log(`signed in${premium ? ' (Premium)' : ' (no Premium)'}`)
  }
} finally {
  await page.close()
  await browser.close()
}

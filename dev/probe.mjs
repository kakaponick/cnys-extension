// Probe the running dev browser (dev/browser.mjs) over CDP.
// Usage: npm run probe -- [--url <url>] [--new] [--eval <file.js>] [--shot <file.png>] [--wait <ms>]
//   --url   navigate the page (with --new: open it in a new tab)
//   --eval  run the file's code as an async function body in the page, print the result as JSON
//   --shot  save a screenshot of the viewport
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const args = {}
for (let i = 2; i < process.argv.length; i++) {
  const key = process.argv[i].replace(/^--/, '')
  const next = process.argv[i + 1]
  args[key] = next && !next.startsWith('--') ? (i++, next) : true
}

const port = process.env.CNYS_CDP_PORT || '9333'
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
const context = browser.contexts()[0]
const pages = context.pages().filter(p => !p.url().startsWith('chrome-extension://'))

let page = args.new ? await context.newPage() : pages[pages.length - 1] || await context.newPage()
if (args.url) await page.goto(args.url, { waitUntil: 'domcontentloaded' })
if (args.wait) await page.waitForTimeout(Number(args.wait))

console.log(JSON.stringify({ url: page.url(), title: await page.title() }))
if (args.eval) {
  const body = readFileSync(args.eval, 'utf8')
  const result = await page.evaluate(code => new Function(`return (async () => {${code}})()`)(), body)
  console.log(JSON.stringify(result, null, 2))
}
if (args.shot) {
  await page.screenshot({ path: args.shot })
  console.log(`screenshot: ${args.shot}`)
}

// Disconnect without closing the dev browser.
await browser.close()

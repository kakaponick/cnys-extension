// The test bench for watching together: the sync server run locally (wrangler dev, from the server's repo,
// ../cnys or CNYS_SERVER_DIR), a page server for the fixture, and viewers — each a browser context of its
// own, as different people are. room.js is served with its server pointed at the local one.
import { createServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const serverDir = resolve(process.env.CNYS_SERVER_DIR || join(root, '..', 'cnys'))
const SYNC_LINE = /const SYNC_SERVER = '[^']*'/
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
// A port nothing listens on: the server «down».
const DEAD_PORT = 9
// room.js's heartbeat, which a viewer may run faster (viewer's heartbeat option): the same code on a
// shorter clock, so a test of a silent link waits seconds instead of the real 40.
// The whole value is taken (30_000 too), so a respelled number is swapped whole, not cut in two.
const HEARTBEAT_LINE = /const HEARTBEAT_MS = [^\s;]+/
const PONG_LINE = /const PONG_WAIT_MS = [^\s;]+/

// A port free right now: two runs at once (two sessions, two terminals) each take their own.
const freePort = () =>
  new Promise((ok, fail) => {
    const probe = createNetServer()
    probe.on('error', fail)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => ok(port))
    })
  })

// A line of room.js put in place of its own; a line that is gone fails loudly, not as a test on the real clock.
function swap(source, line, replacement) {
  if (!line.test(source)) throw new Error(`room.js has no line ${line}: the harness's swap is stale`)
  return source.replace(line, replacement)
}

// Ports are free ones unless given.
export async function bench({ syncPort = 0, pagePort = 0 } = {}) {
  const devServerFile = join(serverDir, 'test', 'dev-server.mjs')
  if (!existsSync(devServerFile)) throw new Error(`The sync server's repo is not at ${serverDir}: clone kakaponick/cnys there or set CNYS_SERVER_DIR`)
  const { devServer } = await import(pathToFileURL(devServerFile).href)
  let sync = null

  const pages = createServer((req, res) => {
    const url = new URL(req.url, origin)
    let file
    let body
    if (url.pathname.startsWith('/series/')) file = join(root, 'test', 'fixture', 'title.html')
    else if (url.pathname.startsWith('/fixture/')) file = join(root, 'test', url.pathname)
    else if (url.pathname.startsWith('/hdrezka/')) file = join(root, url.pathname)
    if (!file || !existsSync(file)) {
      res.writeHead(404).end()
      return
    }
    body = readFileSync(file)
    if (url.pathname === '/hdrezka/room.js') {
      // ?server=dead: a page whose sync server cannot be reached.
      // ?heartbeat=<ms>&pong=<ms>: the heartbeat's ping interval and the wait for its answer.
      const server = url.searchParams.get('server') === 'dead' ? `ws://127.0.0.1:${DEAD_PORT}/ws` : `${sync.wsUrl}`
      try {
        body = swap(body.toString('utf8'), SYNC_LINE, `const SYNC_SERVER = '${server}'`)
        const heartbeat = Number(url.searchParams.get('heartbeat'))
        const pong = Number(url.searchParams.get('pong'))
        if (heartbeat) body = swap(body, HEARTBEAT_LINE, `const HEARTBEAT_MS = ${heartbeat}`)
        if (pong) body = swap(body, PONG_LINE, `const PONG_WAIT_MS = ${pong}`)
      } catch (error) {
        // The page gets a script that throws: its test fails on the page error, with the reason.
        body = `throw new Error(${JSON.stringify(error.message)})`
      }
    }
    res.writeHead(200, { 'Content-Type': TYPES[file.slice(file.lastIndexOf('.'))] || 'application/octet-stream', 'Cache-Control': 'no-store' })
    res.end(body)
  })
  await new Promise(ok => pages.listen(pagePort, '127.0.0.1', ok))
  const origin = `http://127.0.0.1:${pages.address().port}`
  // The sync server takes seconds to start; the browser starts meanwhile.
  let browser
  ;[sync, browser] = await Promise.all([
    freePort().then(port => devServer({ port: syncPort || port, devOrigin: origin })),
    chromium.launch({ headless: process.env.CNYS_HEADED !== '1' }),
  ])

  // A viewer: a browser context with its own storage, and a page of the fixture. The clipboard is one for
  // the whole browser, shared by every context: tests running side by side read the link from the sheet.
  // Every message room.js sends is kept in window.__sent; every line it shows in window.__toasts.
  //   heartbeat  { ms, pong }: room.js's heartbeat on a shorter clock (see HEARTBEAT_LINE)
  async function viewer(path, { clipboard = true, deadServer = false, heartbeat = null } = {}) {
    const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
    // The viewer's network, between the page and the sync server: a test drops the connection and keeps
    // new ones out for a while, as a lost Wi-Fi would.
    //   block(true)   new connections are refused; drop() closes the current one
    //   dropOnJoin    the next «join» the page sends closes the connection instead of reaching the server
    //   silence()     the current connection stays open and carries nothing either way (a dead Wi-Fi)
    //   open          how many connections the page holds
    const links = new Set()
    const net = { blocked: false, current: null, dropOnJoin: false, get open() { return links.size } }
    await context.routeWebSocket(/\/ws\?/, ws => {
      if (net.blocked) return ws.close({ code: 1006, reason: 'offline' }).catch(() => {})
      const server = ws.connectToServer()
      const link = { ws, server, silent: false }
      net.current = link
      links.add(link)
      ws.onClose((code, reason) => {
        links.delete(link)
        server.close({ code, reason }).catch(() => {})
      })
      ws.onMessage(message => {
        if (link.silent) return
        if (net.dropOnJoin && String(message).includes('"e":"join"')) {
          net.dropOnJoin = false
          server.close().catch(() => {})
          ws.close({ code: 1006, reason: 'dropped' }).catch(() => {})
          return
        }
        server.send(message)
      })
      server.onMessage(message => !link.silent && ws.send(message))
    })
    net.silence = () => net.current && (net.current.silent = true)
    net.drop = async () => {
      const current = net.current
      net.current = null
      await current?.server.close().catch(() => {})
      await current?.ws.close({ code: 1006, reason: 'dropped' }).catch(() => {})
    }
    net.block = value => (net.blocked = value)
    if (clipboard) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    await context.addInitScript(() => {
      window.__sent = []
      window.__toasts = []
      const send = WebSocket.prototype.send
      WebSocket.prototype.send = function (data) {
        try {
          if (data !== 'ping') window.__sent.push({ ...JSON.parse(data), at: Date.now() })
        } catch {}
        return send.call(this, data)
      }
      // A line is written down as it is shown: room.js puts is-shown back on the line for every message.
      // One batch of records is one showing (the class comes off and on again in one go).
      new MutationObserver(records => {
        const shown = new Set()
        for (const record of records) {
          const node = record.target
          if (!node.classList?.contains('cnys-room-toast') || !node.classList.contains('is-shown')) continue
          if (!(record.oldValue || '').includes('is-shown')) shown.add(node)
        }
        shown.forEach(node => window.__toasts.push(node.textContent))
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true })
    })
    const roomQuery = new URLSearchParams()
    if (deadServer) roomQuery.set('server', 'dead')
    if (heartbeat) {
      roomQuery.set('heartbeat', heartbeat.ms)
      roomQuery.set('pong', heartbeat.pong)
    }
    if (roomQuery.size) {
      await context.route('**/hdrezka/room.js', route => route.continue({ url: `${route.request().url()}?${roomQuery}` }))
    }
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error))
    await page.goto(origin + path)
    const v = wrap(page, context, errors)
    v.net = net
    return v
  }

  return {
    origin,
    viewer,
    async close() {
      await browser.close().catch(() => {})
      await new Promise(ok => pages.close(ok))
      sync.stop()
    },
  }
}

// What a test reads and does with a viewer.
function wrap(page, context, errors) {
  const v = {
    page,
    context,
    errors,
    state: () => page.evaluate(() => document.querySelector('.cnys-room')?.dataset.state),
    waitState: (states, timeout = 10000) =>
      page.waitForFunction(list => list.includes(document.querySelector('.cnys-room')?.dataset.state), [].concat(states), { timeout }),
    count: () => page.evaluate(() => document.querySelector('.cnys-room__count')?.textContent || ''),
    player: () => page.evaluate(() => ({ ...window.__fake.state, ...window.__fake.choice() })),
    time: () => page.evaluate(() => window.__fake.state.time),
    playing: () => page.evaluate(() => window.__fake.state.playing),
    // As the viewer would: through the player's API, which fires the player's events.
    api: (command, value) => page.evaluate(([c, x]) => window.CDNPlayer.api(c, x), [command, value]),
    setRate: rate => page.evaluate(r => window.__fake.setRate(r), rate),
    sent: () => page.evaluate(() => window.__sent),
    clearSent: () => page.evaluate(() => (window.__sent.length = 0)),
    toasts: () => page.evaluate(() => window.__toasts),
    clearToasts: () => page.evaluate(() => (window.__toasts.length = 0)),
    waitToast: async (text, timeout = 8000) => {
      try {
        await page.waitForFunction(t => window.__toasts.some(line => line.includes(t)), text, { timeout })
      } catch {
        const seen = await page.evaluate(() => window.__toasts).catch(() => [])
        const player = await page.evaluate(() => ({ ...window.__fake.state, ...window.__fake.choice() })).catch(() => ({}))
        throw new Error(`no line «${text}» in ${timeout} ms; lines: ${JSON.stringify(seen)}; player: ${JSON.stringify(player)}`)
      }
    },
    panelOpen: () => page.evaluate(() => !document.querySelector('.cnys-room__panel').hidden),
    // What the room asks of the viewer on the player's big button: '', 'invite' or 'blocked'; and its line.
    ask: () => page.evaluate(() => document.querySelector('.cnys-room')?.dataset.ask || ''),
    askLine: () => page.evaluate(() => document.querySelector('.cnys-room')?.dataset.askLine || ''),
    // The viewer's press on the big button.
    press: () => page.click('.cnys-pl__big'),
    pill: () => page.locator('.cnys-room__pill'),
    clipboard: () => page.evaluate(() => navigator.clipboard.readText()),
    waitFor: async (fn, arg, timeout = 10000) => {
      try {
        await page.waitForFunction(fn, arg, { timeout })
      } catch {
        const seen = await page.evaluate(() => window.__toasts).catch(() => [])
        const player = await page.evaluate(() => ({ ...window.__fake.state, ...window.__fake.choice() })).catch(() => ({}))
        const room = await page.evaluate(() => document.querySelector('.cnys-room')?.dataset.state).catch(() => '')
        throw new Error(`waited ${timeout} ms for ${String(fn).slice(0, 140)}; room: ${room}; lines: ${JSON.stringify(seen)}; player: ${JSON.stringify(player)}`)
      }
    },
    close: () => context.close(),
  }
  return v
}

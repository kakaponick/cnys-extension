// Watching together, end to end: room.js in real Chromium pages against the sync server run locally.
// Each test is one trap that has bitten, or would bite, people watching together.
// Run: npm test (needs the server's repo next to this one, ../cnys, or CNYS_SERVER_DIR).
//
// The tests wait on the room's own clocks (its ticks, echoes and graces), not on the machine, so they run
// side by side, CONCURRENCY at a time: each in a room of its own, each viewer a browser context of its own.
// test() below queues a test for that run (the describe at the end); a test that reads the browser's one
// shared clipboard is an aloneTest and runs before them.
// CNYS_TEST_CONCURRENCY=1 runs them one by one, as before, to tell a load-made failure from a real one.
// One test by its title: npm test -- --test-name-pattern="heartbeat".
import { test as nodeTest, describe, before, after } from 'node:test'
import { AsyncLocalStorage } from 'node:async_hooks'
import assert from 'node:assert/strict'
import { bench } from './harness.mjs'

const CONCURRENCY = Number(process.env.CNYS_TEST_CONCURRENCY) || 8
const sideBySide = []
const test = (name, fn) => sideBySide.push([name, guarded(fn)])
const aloneTest = (name, fn) => nodeTest(name, guarded(fn))

// The viewers a test opened. Each test ends by closing them, passed or failed, so a failed test leaves no
// pages running beside the others; and it passes only if none of its pages threw. A test that failed
// otherwise names its pages' errors too: they are often the cause (a stale harness swap is one).
const opened = new AsyncLocalStorage()
function guarded(fn) {
  return () =>
    opened.run([], async () => {
      const viewers = opened.getStore()
      const pageErrors = () => viewers.flatMap(v => v.errors.map(String))
      try {
        await fn()
        assert.deepEqual(pageErrors(), [], 'an error on the page')
      } catch (error) {
        if (!pageErrors().length || error.message === 'an error on the page') throw error
        throw new Error(`${error.message}\nerrors on the page: ${pageErrors().join(' | ')}`, { cause: error })
      } finally {
        await Promise.all(viewers.map(v => v.close().catch(() => {})))
      }
    })
}

let b
let seq = 0
// A title page of the site's shape (the server takes no other), a new one for each test.
const freshPath = (query = '') => `/series/test/${++seq}-run-${Date.now()}.html${query}`
const sleep = ms => new Promise(r => setTimeout(r, ms))
const near = (a, b, within) => Math.abs(a - b) <= within

before(async () => {
  b = await bench()
  const open = b.viewer
  b.viewer = async (...args) => {
    const v = await open(...args)
    opened.getStore()?.push(v)
    return v
  }
})
after(async () => {
  await b?.close()
})

// The host opens a room with a press; the link of its sheet (the one it copied: see «opening a room»)
// takes the guest to the invitation; the guest accepts.
async function pair({ hostQuery = '?started=1', guestQuery = '', guestOptions = {} } = {}) {
  const path = freshPath(hostQuery)
  const host = await b.viewer(path)
  await host.pill().click()
  await host.waitState('waiting')
  const link = await host.page.inputValue('.cnys-room__url')
  const url = new URL(link)
  const guest = await b.viewer(url.pathname + (guestQuery || '') + url.hash, guestOptions)
  return { host, guest, link }
}
// From the pill: it joins without a play of the guest's own, so the film starts by the room's state alone
// (the big button's press, which plays first, has its own tests).
async function accept(guest) {
  await guest.waitFor(() => document.querySelector('.cnys-room')?.dataset.ask === 'invite')
  await guest.pill().click()
  await guest.waitState('live')
}
// The sheet, open whatever it was before.
async function openSheet(v) {
  if (!(await v.panelOpen())) await v.pill().click()
  await v.waitFor(() => !document.querySelector('.cnys-room__panel').hidden)
}
const closeAll = (...viewers) => Promise.all(viewers.map(v => v.close()))

test('a page merely looked at opens no connection to the server', async () => {
  const v = await b.viewer(freshPath())
  await sleep(800)
  assert.equal(await v.state(), 'off')
  // With no room the pill is the logo alone: a screen reader hears what it does.
  assert.equal(await v.page.getAttribute('.cnys-room__pill', 'aria-label'), 'Смотреть вместе')
  assert.equal((await v.sent()).length, 0)
  const sockets = await v.page.evaluate(() => performance.getEntriesByType('resource').filter(e => e.name.startsWith('ws')).length)
  assert.equal(sockets, 0)
  await v.close()
})

aloneTest('opening a room: one press opens it, copies the invitation and shows the sheet with the link', async () => {
  const host = await b.viewer(freshPath())
  // A signed-in account whose picture shell.js has kept: the viewer's seat shows it.
  await host.page.evaluate(() => {
    localStorage.setItem('cnys-me', JSON.stringify({ id: '7', avatar: '/fixture/ava.png' }))
    document.body.insertAdjacentHTML('beforeend', '<input type="hidden" id="member_user_id" value="7">')
  })
  await host.pill().click()
  await host.waitState('waiting')
  assert.equal(await host.panelOpen(), true)
  const link = await host.clipboard()
  assert.match(link, /\/series\/test\/.+\.html#cnys=[0-9a-f]{32}$/)
  assert.equal(await host.page.inputValue('.cnys-room__url'), link)
  assert.match(await host.page.textContent('.cnys-room__copy'), /Ссылка скопирована/)
  assert.equal(await host.page.textContent('.cnys-room__title'), 'Только вы')
  assert.match(await host.page.getAttribute('.cnys-room__seat.is-me img', 'src'), /\/fixture\/ava\.png$/)
  assert.equal(await host.page.evaluate(() => !!document.activeElement?.matches('.cnys-room__copy.is-done')), true)
  assert.equal(await host.page.getAttribute('.cnys-room__pill', 'aria-expanded'), 'true')
  await host.close()
})

test('an invitation: the guest is asked first; accepting joins both, clears the address and syncs', async () => {
  const { host, guest } = await pair()
  await host.api('seek', 754)
  await host.api('play')
  assert.equal(await guest.state(), 'invite')
  assert.equal(await guest.ask(), 'invite')
  // Before the press the big button's line says where the room's film is: the host's seek and play, heard
  // while only peeking, move it along. The episode is the page's own, so it goes unnamed.
  await guest.waitFor(() => /^Присоединиться · 12:[34]\d$/.test(document.querySelector('.cnys-room').dataset.askLine))
  // An invitation has a quiet way out under the line.
  assert.equal(await guest.page.getAttribute('.cnys-room', 'data-ask-skip'), 'Не сейчас')
  // Not in the room before the press: the host is still alone.
  await sleep(500)
  assert.equal(await host.state(), 'waiting')

  // The press on the big button plays, and that play takes the invitation.
  await guest.press()
  await guest.waitState('live')
  assert.equal(await guest.ask(), '')
  await host.waitState('live')
  // The button counts the others, not the one who looks at it, and its tooltip says so.
  assert.equal(await host.count(), '1')
  assert.equal(await host.page.getAttribute('.cnys-room__pill', 'title'), 'В комнате вы и ещё 1 участник')
  // The sheet seats the other one, and says the film goes in step.
  assert.equal(await host.page.locator('.cnys-room__seat.is-other').count(), 1)
  assert.equal(await host.page.textContent('.cnys-room__text'), 'Просмотр синхронизирован')
  await host.waitToast('Участник присоединился')
  await guest.waitToast('Просмотр синхронизирован · ')
  assert.equal(new URL(guest.page.url()).hash, '')
  await guest.waitFor(() => window.__fake.state.playing && window.__fake.state.time > 754)
  assert.ok(near(await guest.time(), await host.time(), 1.5))
  await closeAll(host, guest)
})

test('a newcomer takes a paused room as it is: the time, and no play', async () => {
  const { host, guest } = await pair()
  await host.api('seek', 300)
  await accept(guest)
  await guest.waitFor(() => window.__fake.state.time >= 299 && window.__fake.state.time <= 301)
  await sleep(500)
  assert.equal(await guest.playing(), false)
  assert.equal(await host.playing(), false)
  // Nobody was paused or moved for the newcomer.
  assert.equal(await host.time(), 300)
  await closeAll(host, guest)
})

test('a pause meets the frame: the paused players stand at the same second', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await host.api('play')
  await guest.waitFor(() => window.__fake.state.playing && window.__fake.state.time > 3)
  // The guest runs a second and a half behind (a slow buffer), under DRIFT_MAX_S; then pauses.
  await guest.page.evaluate(() => (window.__fake.state.time -= 1.5))
  await guest.api('pause')
  await host.waitFor(() => !window.__fake.state.playing)
  await sleep(500)
  assert.ok(near(await host.time(), await guest.time(), 0.8), `host ${(await host.time()).toFixed(1)}, guest ${(await guest.time()).toFixed(1)}`)
  await closeAll(host, guest)
})

test('play, pause and seek reach the other viewer, both ways, and come back to nobody', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await guest.waitToast('Просмотр синхронизирован · ')
  await host.clearSent()
  await guest.clearSent()

  await host.api('play')
  await guest.waitFor(() => window.__fake.state.playing)
  await guest.waitToast('Воспроизведение')
  await guest.api('pause')
  await host.waitFor(() => !window.__fake.state.playing)
  await host.waitToast('Пауза')
  await host.api('seek', 1500)
  await guest.waitFor(() => Math.abs(window.__fake.state.time - 1500) < 1)
  await guest.waitToast('Перемотка на 25:00')
  await sleep(1500)

  const actions = list => list.filter(m => m.e === 'state').map(m => m.d.action)
  assert.deepEqual(actions(await host.sent()), ['play', 'seek'])
  assert.deepEqual(actions(await guest.sent()), ['pause'])
  await closeAll(host, guest)
})

test('the room\'s play on a player already playing does not swallow the next press of one\'s own', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await guest.api('play')
  await host.waitFor(() => window.__fake.state.playing)
  await sleep(300)
  // Both play; the host presses play once more (no event on the guest), then the guest pauses at once.
  await host.page.evaluate(() => window.PlayerjsEvents('play', 'cdnplayer'))
  await sleep(100)
  await guest.api('pause')
  await host.waitFor(() => !window.__fake.state.playing, null, 4000)
  await closeAll(host, guest)
})

test('a drag on the track sends a few seeks, and the other viewer ends where the drag ended', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await guest.waitToast('Просмотр синхронизирован · ')
  await host.clearSent()
  await host.page.evaluate(async () => {
    for (let t = 100; t <= 600; t += 10) {
      window.CDNPlayer.api('seek', t)
      await new Promise(r => setTimeout(r, 10))
    }
  })
  await guest.waitFor(() => Math.abs(window.__fake.state.time - 600) < 1)
  const seeks = (await host.sent()).filter(m => m.d?.action === 'seek').length
  assert.ok(seeks >= 1 && seeks <= 10, `${seeks} seeks sent for one drag`)
  await closeAll(host, guest)
})

// The site's player reports a seek only once the frame at the new time has loaded (up to 2 s, more on a
// slow network); the leader ticks every 5 s.
const seeksSent = v => v.sent().then(list => list.filter(m => m.d?.action === 'seek').length)

test('a seek whose frame loads slowly is not undone by the leader\'s tick, and reaches the room', async () => {
  const { host, guest } = await pair({ guestQuery: '?seekLoad=6000' })
  await accept(guest)
  await host.api('play')
  await guest.waitFor(() => window.__fake.state.playing)
  await guest.clearSent()
  // The follower seeks; the leader's tick comes while the frame there still loads.
  await guest.api('seek', 2000)
  await host.waitFor(() => window.__fake.state.time > 1990, null, 12000)
  const [h, g] = [await host.time(), await guest.time()]
  assert.ok(g > 1990 && near(h, g, 1.5), `host ${h.toFixed(1)}, guest ${g.toFixed(1)}`)
  assert.equal(await seeksSent(guest), 1)
  await closeAll(host, guest)
})

test('a seek goes to the room before the frame here has loaded, and its late report goes back to nobody', async () => {
  const { host, guest } = await pair({ hostQuery: '?started=1&seekLoad=3000', guestQuery: '?seekLoad=2500' })
  await accept(guest)
  await guest.waitToast('Просмотр синхронизирован · ')
  await host.clearSent()
  await guest.clearSent()
  const seekAt = await host.page.evaluate(() => {
    const at = Date.now()
    window.CDNPlayer.api('seek', 1500)
    return at
  })
  await guest.waitToast('Перемотка на 25:00')
  await sleep(4000)
  assert.equal(await seeksSent(guest), 0)
  const seeks = (await host.sent()).filter(m => m.d?.action === 'seek')
  assert.equal(seeks.length, 1)
  // Sent well within the 3 s the host's own frame takes (the page's own clock: load does not skew it).
  assert.ok(seeks[0].at - seekAt < 1500, `sent ${seeks[0].at - seekAt} ms after the seek`)
  assert.equal(await host.time(), 1500)
  // Playerjs's own seek to where the video stands (its start at 0:00, the same place again after a stall)
  // is not the viewer's.
  await host.api('seek', 1500.4)
  await sleep(500)
  assert.equal((await host.sent()).filter(m => m.d?.action === 'seek').length, 1)
  // A new quality's file sought back to its place by Playerjs itself, while player.js holds the page quiet
  // (window.cnysQuiet), is not the viewer's seek.
  await host.page.evaluate(() => {
    window.cnysQuiet = () => true
    window.CDNPlayer.api('seek', 900)
  })
  await sleep(500)
  assert.equal((await host.sent()).filter(m => m.d?.action === 'seek').length, 1)
  await closeAll(host, guest)
})

test('a stall of anyone\'s film, a newcomer\'s too, pauses the room until its data came, then all play on together', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await host.api('play')
  await guest.waitFor(() => window.__fake.state.playing)
  await sleep(1500)
  // The newcomer's network stalls for 3 s: the creator's film stops while it lasts, not after.
  await guest.page.evaluate(() => window.__fake.stall(3000))
  await host.waitFor(() => !window.__fake.state.playing, null, 2500)
  // The pause says why: the creator did not press it.
  await host.waitToast('Участник загружает видео')
  const held = await host.time()
  await sleep(500)
  assert.ok(Math.abs((await host.time()) - held) < 0.05, 'the paused film moved')
  // Once the data came, both play on from the same frame.
  await host.waitFor(() => window.__fake.state.playing, null, 5000)
  await guest.waitFor(() => window.__fake.state.playing)
  await sleep(500)
  assert.ok(near(await host.time(), await guest.time(), 0.8), `host ${(await host.time()).toFixed(1)}, guest ${(await guest.time()).toFixed(1)}`)
  // A stall shorter than STALL_PAUSE_MS pauses nobody.
  await guest.page.evaluate(() => window.__fake.stall(400))
  await sleep(1500)
  assert.equal(await host.playing(), true)
  await closeAll(host, guest)
})

test('drift: a follower whose film runs fast or slow is pulled back by the leader', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await host.api('play')
  await guest.waitFor(() => window.__fake.state.playing)
  await guest.waitToast('Воспроизведение')
  // The follower's film jumps 8 s ahead without a word (a stall, a skip): the leader's next tick brings
  // it back, in silence.
  await guest.clearToasts()
  await guest.page.evaluate(() => (window.__fake.state.time += 8))
  await sleep(7000)
  const [h, g] = [await host.time(), await guest.time()]
  assert.ok(near(h, g, 1), `host ${h.toFixed(1)}, guest ${g.toFixed(1)}`)
  assert.deepEqual(await guest.toasts(), [])
  // A drift under DRIFT_MAX_S is left alone: no seek every few seconds for a fraction of a second.
  await guest.clearSent()
  await guest.page.evaluate(() => (window.__fake.state.time += 1))
  await sleep(6000)
  const g2 = await guest.time()
  const h2 = await host.time()
  assert.ok(g2 - h2 > 0.6, `a small drift was corrected: host ${h2.toFixed(1)}, guest ${g2.toFixed(1)}`)
  await closeAll(host, guest)
})

test('an episode switched by one is switched for the other, both ways, and the room plays on when the slowest has its file', async () => {
  // The guest's files take 3 s to come, the host's 0.3 s.
  const { host, guest } = await pair({ guestQuery: '?fileLoad=3000' })
  await accept(guest)
  await guest.waitToast('Просмотр синхронизирован · ')
  await host.api('play')
  await guest.waitFor(() => window.__fake.state.playing)

  await host.page.evaluate(() => addEventListener('pointerdown', () => (window.__pressAt = Date.now()), { capture: true, once: true }))
  await host.page.click('.b-simple_episode__item[data-season_id="1"][data-episode_id="3"]')
  await guest.waitFor(() => window.__fake.choice().episode === '3')
  await guest.waitToast('3 серия')
  // An episode picked goes from its click, before the site marks it chosen (200 ms later in the fake, as on
  // the site), not after CHOICE_SETTLE_MS and the next poll (the page's own clock).
  const [picked] = (await host.sent()).filter(m => m.d?.action === 'switch')
  const pressAt = await host.page.evaluate(() => window.__pressAt)
  assert.ok(picked.at - pressAt < 150, `sent ${picked.at - pressAt} ms after the press`)
  assert.deepEqual([picked.d.season, picked.d.episode], ['1', '3'])
  // The host has the new file first, and stands at its start while the guest's comes; then both play, from
  // the same second.
  await sleep(1500)
  const held = await host.time()
  await sleep(1000)
  await host.waitToast('Участник загружает видео')
  assert.ok(held < 1 && (await host.time()) - held < 0.05, `the host ran on alone: ${held.toFixed(1)} → ${(await host.time()).toFixed(1)}`)
  await host.waitFor(() => window.__fake.state.playing, null, 3000)
  await guest.waitFor(() => window.__fake.state.playing && !window.__fake.state.loading)
  await sleep(500)
  assert.ok(near(await host.time(), await guest.time(), 0.5), `host ${(await host.time()).toFixed(1)}, guest ${(await guest.time()).toFixed(1)}`)

  await guest.page.click('.b-simple_season__item[data-tab_id="2"]')
  await guest.page.click('.b-simple_episode__item[data-season_id="2"][data-episode_id="2"]')
  await host.waitFor(() => window.__fake.choice().season === '2' && window.__fake.choice().episode === '2')
  await host.waitToast('2 сезон, 2 серия')
  // No switch bounced back and forth.
  await sleep(2500)
  assert.deepEqual(await host.page.evaluate(() => window.__fake.choice()), { translator: '56', season: '2', episode: '2' })
  assert.deepEqual(await guest.page.evaluate(() => window.__fake.choice()), { translator: '56', season: '2', episode: '2' })
  const switches = v => v.sent().then(list => list.filter(m => m.d?.action === 'switch').length)
  assert.equal(await switches(host), 1)
  assert.equal(await switches(guest), 1)
  // The new file's own seek to 0 went to nobody.
  const seeks = v => v.sent().then(list => list.filter(m => m.d?.action === 'seek').length)
  assert.equal(await seeks(host), 0)
  assert.equal(await seeks(guest), 0)
  assert.equal((await guest.toasts()).some(line => line.includes('Перемотка')), false)
  await closeAll(host, guest)
})

test('a viewer whose new file does not come lets the room play on, and is brought back in step once it comes', async () => {
  // The guest's file of the new episode is said to have failed 1.5 s after it was put in, and comes at 5 s.
  const { host, guest } = await pair({ guestQuery: '?fileLoad=5000&fileFail=1500' })
  await accept(guest)
  await guest.waitToast('Просмотр синхронизирован · ')
  await host.api('play')
  await guest.waitFor(() => window.__fake.state.playing)
  await host.page.click('.b-simple_episode__item[data-season_id="1"][data-episode_id="3"]')
  // Held while the guest's file comes, let go once it is said to have failed.
  await host.waitFor(() => !window.__fake.state.playing, null, 2000)
  await guest.waitFor(() => document.documentElement.classList.contains('cnys-switch-failed'), null, 3000)
  await host.waitFor(() => window.__fake.state.playing, null, 1500)
  // The file comes after all: the guest goes to where the room stands, not the room back to its start.
  await guest.waitFor(() => !window.__fake.state.loading, null, 5000)
  await sleep(800)
  const [h, g] = [await host.time(), await guest.time()]
  assert.ok(h > 2 && near(h, g, 1), `host ${h.toFixed(1)}, guest ${g.toFixed(1)}`)
  await closeAll(host, guest)
})

test('a voice-over switched by one is switched for the other, the season and episode kept', async () => {
  const { host, guest } = await pair({ hostQuery: '?started=1&s=1&e=4', guestQuery: '?s=1&e=4' })
  await accept(guest)
  await guest.waitToast('Просмотр синхронизирован · ')
  await host.page.evaluate(() => addEventListener('pointerdown', () => (window.__pressAt = Date.now()), { capture: true, once: true }))
  await host.page.click('.b-translator__item[data-translator_id="111"]')
  await guest.waitFor(() => window.__fake.choice().translator === '111')
  await guest.waitToast('Озвучка «LostFilm»')
  await sleep(1500)
  assert.deepEqual(await guest.page.evaluate(() => window.__fake.choice()), { translator: '111', season: '1', episode: '4' })
  // The voice-over goes from its click, with the season and episode on screen, not once the site has passed
  // through its first episode and CHOICE_SETTLE_MS (1.2 s) has gone by; and only once.
  const picks = (await host.sent()).filter(m => m.d?.action === 'switch')
  const pressAt = await host.page.evaluate(() => window.__pressAt)
  assert.equal(picks.length, 1)
  assert.ok(picks[0].at - pressAt < 150, `sent ${picks[0].at - pressAt} ms after the press`)
  assert.deepEqual([picks[0].d.translator, picks[0].d.season, picks[0].d.episode], ['111', '1', '4'])
  const switches = (await guest.sent()).filter(m => m.d?.action === 'switch').length
  assert.equal(switches, 0, 'the follower told the room of a switch it was told to make')
  // The room's season and episode, put on the page for the switch, do not stay on the voice-over.
  const left = await guest.page.evaluate(() => document.querySelectorAll('[data-cnys_season], [data-cnys_episode]').length)
  assert.equal(left, 0)
  await closeAll(host, guest)
})

test('a newcomer on another episode is taken to the room\'s episode and time', async () => {
  const { host, guest } = await pair({ hostQuery: '?started=1&s=2&e=3', guestQuery: '?s=1&e=1' })
  await host.api('seek', 200)
  await accept(guest)
  await guest.waitFor(() => window.__fake.choice().season === '2' && window.__fake.choice().episode === '3')
  await guest.waitFor(() => Math.abs(window.__fake.state.time - 200) < 1.5, null, 12000)
  assert.equal(await host.page.evaluate(() => window.__fake.choice().episode), '3')
  await closeAll(host, guest)
})

test('a voice-over the other viewer does not have: said once, the viewer stays on their own, nothing bounces', async () => {
  const { host, guest } = await pair({ hostQuery: '?started=1&voices=56,111,999' })
  await accept(guest)
  await guest.waitToast('Просмотр синхронизирован · ')
  await host.page.click('.b-translator__item[data-translator_id="999"]')
  await guest.waitToast('озвучка недоступна')
  await host.api('play')
  // Ticks come and go: no second word, no switch either way.
  await sleep(11000)
  const said = (await guest.toasts()).filter(line => line.includes('озвучка недоступна'))
  assert.equal(said.length, 1)
  assert.equal(await guest.page.evaluate(() => window.__fake.choice().translator), '56')
  assert.equal(await host.page.evaluate(() => window.__fake.choice().translator), '999')
  assert.equal((await guest.sent()).filter(m => m.d?.action === 'switch').length, 0)
  // Play and time still go together.
  assert.equal(await guest.playing(), true)
  assert.ok(near(await guest.time(), await host.time(), 2.5))
  await closeAll(host, guest)
})

test('rooms are private: a viewer of the same page without the invitation is in a room of their own', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  const stranger = await b.viewer(new URL(guest.page.url()).pathname)
  await stranger.pill().click()
  await stranger.waitState('waiting')
  await host.api('seek', 999)
  await guest.waitFor(() => Math.abs(window.__fake.state.time - 999) < 1)
  await sleep(800)
  assert.equal(await stranger.time(), 0)
  assert.equal(await stranger.state(), 'waiting')
  await closeAll(host, guest, stranger)
})

test('leaving: the sheet\'s button leaves, the other hears it, and nothing reaches the one who left', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await openSheet(guest)
  await guest.page.click('.cnys-room__leave')
  await guest.waitState('off')
  await host.waitState('waiting')
  await host.waitToast('Участник вышел')
  await host.api('seek', 1234)
  await sleep(800)
  assert.ok((await guest.time()) < 1234)
  assert.equal(await guest.panelOpen(), false)
  await closeAll(host, guest)
})

test('a reload brings the viewer back into the room and in step', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await host.api('seek', 640)
  await guest.waitFor(() => Math.abs(window.__fake.state.time - 640) < 1)
  await guest.page.reload()
  await guest.waitState('live')
  // The fresh page started at 0 and never played: the room's time reaches it all the same.
  await guest.waitFor(() => Math.abs(window.__fake.state.time - 640) < 1.5, null, 12000)
  assert.equal(await guest.ask(), '')
  await closeAll(host, guest)
})

test('a lost connection: the pill says so, the room is entered again, and the player catches up', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await host.api('play')
  await guest.waitFor(() => window.__fake.state.playing)
  await host.waitToast('Участник присоединился')
  await host.clearToasts()
  // The guest's network goes for a few seconds; the host seeks meanwhile.
  guest.net.block(true)
  await guest.net.drop()
  await guest.waitState('lost')
  assert.equal(await guest.page.textContent('.cnys-room__status'), 'Нет связи')
  await host.api('seek', 900)
  await sleep(3000)
  guest.net.block(false)
  // Tried again with a growing pause: the next try comes within a few seconds.
  await guest.waitState('live', 20000)
  await guest.waitFor(() => window.__fake.state.time > 899, null, 8000)
  assert.ok(near(await guest.time(), await host.time(), 1.5))
  await guest.waitToast('Подключение к комнате восстановлено')
  // For the host the guest was away and came back: neither is said.
  await sleep(1000)
  const said = await host.toasts()
  assert.equal(said.some(t => t.includes('Участник вышел') || t.includes('Участник присоединился')), false, said.join(' | '))
  await closeAll(host, guest)
})

test('a viewer whose page closed is reported as gone once the wait for a return is over', async () => {
  const { host, guest } = await pair()
  await accept(guest)
  await host.waitToast('Участник присоединился')
  await host.clearToasts()
  await guest.close()
  await host.waitState('waiting')
  await sleep(2000)
  assert.deepEqual(await host.toasts(), [])
  await host.waitToast('Участник вышел', 12000)
  await host.close()
})

test('a play the browser refuses: the big button asks for the press, and the press starts the film in step', async () => {
  const { host, guest } = await pair({ guestQuery: '?block=1' })
  await accept(guest)
  await host.api('play')
  await guest.waitFor(() => window.__fake.state.playing)
  // Reloaded, the page has no press of the viewer: its play is refused.
  await guest.page.reload()
  await guest.waitState('live')
  await guest.waitFor(() => document.querySelector('.cnys-room')?.dataset.ask === 'blocked', null, 12000)
  assert.equal(await guest.playing(), false)
  // In the room already there is nothing to put off: the big button is the one press.
  assert.equal(await guest.page.getAttribute('.cnys-room', 'data-ask-skip'), null)
  // The room's sheet does not call the film in step: its line says the film waits for the press.
  assert.equal(await guest.page.textContent('.cnys-room__text'), 'Просмотр уже идёт')
  // The button's line: where the room's film is, running on, the room's light lit.
  await guest.waitFor(() => /^Присоединиться · \d+:\d\d$/.test(document.querySelector('.cnys-room').dataset.askLine))
  assert.equal(await guest.page.getAttribute('.cnys-room', 'data-ask-light'), 'on')
  await guest.press()
  await guest.waitFor(() => window.__fake.state.playing)
  await sleep(1500)
  assert.ok(near(await guest.time(), await host.time(), 1.5), 'the guest started in step')
  assert.equal(await guest.ask(), '')
  // The press did not send the guest's old position to the room.
  assert.ok((await host.time()) > 3)
  await closeAll(host, guest)
})

test('the server down: the pill says so, the sheet offers to try again', async () => {
  const v = await b.viewer(freshPath(), { deadServer: true })
  await v.pill().click()
  await v.waitState('failed', 15000)
  assert.equal(await v.panelOpen(), true)
  assert.equal(await v.page.isVisible('.cnys-room__retry'), true)
  assert.equal(await v.page.textContent('.cnys-room__title'), 'Не удалось открыть комнату')
  // The link is ready all the same: it can be sent while the server comes back, a step behind the retry.
  assert.match(await v.page.inputValue('.cnys-room__url'), /#cnys=/)
  assert.equal(await v.page.isVisible('.cnys-room__copy.is-second'), true)
  await v.page.click('.cnys-room__leave')
  await v.waitState('off')
  await v.close()
})

test('no clipboard: opening still works, the copy button selects the link and says how', async () => {
  const v = await b.viewer(freshPath(), { clipboard: false })
  await v.page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('denied'))
  })
  await v.pill().click()
  await v.waitState('waiting')
  assert.match(await v.page.textContent('.cnys-room__copy'), /Копировать/)
  // The link's field is out only once the clipboard refused.
  assert.equal(await v.page.isHidden('.cnys-room__url'), true)
  await v.page.click('.cnys-room__copy')
  await v.waitToast('Ссылка выделена')
  const selected = await v.page.evaluate(() => {
    const input = document.querySelector('.cnys-room__url')
    return document.activeElement === input && input.selectionEnd - input.selectionStart === input.value.length
  })
  assert.equal(selected, true)
  await v.close()
})

test('the sheet: Escape closes it and gives the focus back to the pill; a press outside closes it', async () => {
  const v = await b.viewer(freshPath())
  await v.pill().click()
  await v.waitState('waiting')
  await v.page.keyboard.press('Escape')
  assert.equal(await v.panelOpen(), false)
  assert.equal(await v.page.evaluate(() => document.activeElement?.classList.contains('cnys-room__pill')), true)
  await v.pill().click()
  assert.equal(await v.panelOpen(), true)
  await v.page.mouse.click(40, 40)
  assert.equal(await v.panelOpen(), false)
  await v.close()
})

test('the leader leaves a room of three: the next one leads, and keeps the last one in step', async () => {
  const { host, guest, link } = await pair()
  await accept(guest)
  const url = new URL(link)
  const third = await b.viewer(url.pathname + url.hash)
  await accept(third)
  await host.waitFor(() => document.querySelector('.cnys-room__count').textContent === '2')
  await host.api('play')
  await third.waitFor(() => window.__fake.state.playing)
  await openSheet(host)
  await host.page.click('.cnys-room__leave')
  await guest.waitFor(() => document.querySelector('.cnys-room__count').textContent === '1')
  await third.page.evaluate(() => (window.__fake.state.time += 8))
  await sleep(7000)
  const [g, t] = [await guest.time(), await third.time()]
  assert.ok(near(g, t, 1), `guest ${g.toFixed(1)}, third ${t.toFixed(1)}`)
  await closeAll(host, guest, third)
})

test('a bare #cnys (the home page\'s button) opens a room of one\'s own with its sheet', async () => {
  const v = await b.viewer(freshPath() + '#cnys')
  await v.waitState('waiting')
  assert.equal(await v.panelOpen(), true)
  assert.equal(new URL(v.page.url()).hash, '')
  await v.close()
})

test('the title\'s «Смотреть вместе» (a message from title.js) opens the room', async () => {
  const v = await b.viewer(freshPath())
  await v.page.evaluate(() => window.postMessage({ cnys: 'room-on' }, location.origin))
  await v.waitState('waiting')
  assert.equal(await v.panelOpen(), true)
  await v.close()
})

test('declining an invitation keeps the page as it was, with no connection open, and the pill still offers to join', async () => {
  const { host, guest } = await pair()
  await guest.waitFor(() => document.querySelector('.cnys-room')?.dataset.ask === 'invite')
  // «Не сейчас» under the big button (player.js sends its press as this event).
  await guest.page.evaluate(() => document.dispatchEvent(new Event('cnys-ask-skip')))
  assert.equal(await guest.ask(), '')
  assert.equal(await guest.state(), 'invite')
  // The play is the viewer's own again: it takes no invitation.
  await guest.press()
  await guest.waitFor(() => window.__fake.state.playing)
  await sleep(800)
  assert.equal(await host.state(), 'waiting')
  assert.equal(guest.net.open, 0)
  // Joining later opens one.
  await guest.pill().click()
  await guest.waitState('live')
  await closeAll(host, guest)
})

test('an invitation whose sender left: the big button\'s line says the room is empty before the press, and the room says so after it', async () => {
  const { host, guest } = await pair()
  await guest.waitFor(() => document.querySelector('.cnys-room')?.dataset.ask === 'invite')
  await openSheet(host)
  await host.page.click('.cnys-room__leave')
  await host.waitState('off')
  await guest.waitFor(() => document.querySelector('.cnys-room').dataset.askLine === 'Присоединиться · комната пуста')
  assert.equal(await guest.page.getAttribute('.cnys-room', 'data-ask-light'), 'off')
  await guest.press()
  await guest.waitState('waiting')
  await guest.waitToast('В комнате только вы')
  await closeAll(host, guest)
})

// ---------- Traps found by review ----------

test('a third viewer joining: the leader answers the newcomer only, the others hear just «joined»', async () => {
  const { host, guest, link } = await pair()
  await accept(guest)
  await guest.waitToast('Просмотр синхронизирован · ')
  await guest.clearToasts()
  const url = new URL(link)
  const third = await b.viewer(url.pathname + url.hash)
  // Taken with a play of the viewer's own (the bar's button, a key), not the big button: it joins them,
  // and is no news for the room.
  await third.waitFor(() => document.querySelector('.cnys-room')?.dataset.ask === 'invite')
  await third.api('play')
  await third.waitState('live')
  await third.waitToast('Просмотр синхронизирован · ')
  await sleep(1500)
  assert.deepEqual(await guest.toasts(), ['Участник присоединился'])
  await closeAll(host, guest, third)
})

test('a follower\'s voice-over the leader lacks is not undone by the leader\'s ticks', async () => {
  const { host, guest } = await pair({ guestQuery: '?voices=56,111,999' })
  await accept(guest)
  await guest.waitToast('Просмотр синхронизирован · ')
  await host.api('play')
  await guest.page.click('.b-translator__item[data-translator_id="999"]')
  await host.waitToast('озвучка недоступна')
  await sleep(12000)
  assert.equal(await guest.page.evaluate(() => window.__fake.choice().translator), '999')
  assert.equal(await host.page.evaluate(() => window.__fake.choice().translator), '56')
  await closeAll(host, guest)
})

test('the connection lost between «join» and the server\'s answer: the room is entered when it comes back', async () => {
  const { host, guest } = await pair()
  await guest.waitFor(() => document.querySelector('.cnys-room')?.dataset.ask === 'invite')
  // The invitee's socket is already open; its «join» never reaches the server.
  guest.net.dropOnJoin = true
  await guest.press()
  await guest.waitState('live', 15000)
  await host.waitState('live')
  await closeAll(host, guest)
})

test('leaving and opening the room again at once does not hang in «Подключение»', async () => {
  const v = await b.viewer(freshPath())
  await v.pill().click()
  await v.waitState('waiting')
  await v.page.click('.cnys-room__leave')
  await v.pill().click()
  await v.waitState('waiting', 8000)
  await v.close()
})

test('a newer state wins over an older one still waiting for the first frame', async () => {
  const { host, guest } = await pair({ guestQuery: '?startDelay=2500' })
  await host.api('seek', 300)
  await host.api('play')
  await guest.waitFor(() => document.querySelector('.cnys-room')?.dataset.ask === 'invite')
  await guest.press()
  await guest.waitState('live')
  // The sync (playing) waits for the slow first frame; the host pauses meanwhile.
  await sleep(600)
  await host.api('pause')
  await sleep(4500)
  assert.equal(await guest.playing(), false, 'the old sync started the film after the room paused')
  assert.equal(await host.playing(), false)
  await closeAll(host, guest)
})

test('a paused room and a refused start: the big button\'s line says so and the press brings the film to the room\'s second', async () => {
  const { host, guest } = await pair({ guestQuery: '?block=1' })
  await accept(guest)
  await host.api('seek', 777)
  await guest.waitFor(() => Math.abs(window.__fake.state.time - 777) < 1)
  await guest.page.reload()
  await guest.waitState('live')
  await guest.waitFor(() => document.querySelector('.cnys-room')?.dataset.ask === 'blocked', null, 12000)
  assert.equal(await guest.askLine(), 'Присоединиться · 12:57, пауза')
  assert.equal(await guest.page.getAttribute('.cnys-room', 'data-ask-light'), 'off')
  assert.equal(await guest.page.textContent('.cnys-room__text'), 'Просмотр на паузе')
  await guest.press()
  await guest.waitFor(() => Math.abs(window.__fake.state.time - 777) < 1.5)
  await sleep(800)
  assert.equal(await guest.playing(), false)
  assert.equal(await guest.ask(), '')
  await closeAll(host, guest)
})

// The guest's heartbeat runs on a shorter clock (the harness's heartbeat option): a ping every 3 s, its
// answer awaited 2 s, where the real ones are 30 s and 10 s. The same code, seconds instead of 40.
const FAST_HEARTBEAT = { ms: 3000, pong: 2000 }

test('a link that dies without a word (no close, no answer) is noticed by the heartbeat and replaced', async () => {
  const { host, guest } = await pair({ guestOptions: { heartbeat: FAST_HEARTBEAT } })
  await accept(guest)
  guest.net.silence()
  // Within one ping and its wait the guest knows, and comes back.
  await guest.waitState('lost', FAST_HEARTBEAT.ms + FAST_HEARTBEAT.pong + 3000)
  await guest.waitState('live', 20000)
  await host.api('seek', 1111)
  await guest.waitFor(() => Math.abs(window.__fake.state.time - 1111) < 1)
  await closeAll(host, guest)
})

describe('watching together, side by side', { concurrency: CONCURRENCY }, () => {
  for (const [name, fn] of sideBySide) nodeTest(name, fn)
})

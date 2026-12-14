// Checks the room pill and the sync between two viewers without the site's player.
// The player is refused in some regions («видео не доступно в вашем регионе»); then content.js never loads
// hdrezka/room.js and the room cannot be tried by hand. This script puts a stand-in player on the page:
// an #oframecdnplayer node, window.CDNPlayer with the api() calls room.js uses, and PlayerjsEvents.
//
// Usage: npm run browser (in another terminal), then npm run room-check -- <title page url>
// Prints the state of the button for both viewers and exits with 1 when the sync did not happen.
import { chromium } from 'playwright'

const url = process.argv[2]
if (!url) {
  console.error('usage: npm run room-check -- <title page url>')
  process.exit(2)
}

const port = process.env.CNYS_CDP_PORT || '9333'
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
const context = browser.contexts()[0]

// Runs in the page before its own scripts.
function standInPlayer(startTime) {
  document.addEventListener('DOMContentLoaded', () => {
    const holder = document.querySelector('#videoplayer')
    if (!holder || !holder.querySelector('.b-player__restricted')) return

    holder.innerHTML = '<div id="oframecdnplayer" style="width:100%;height:100%;background:#000"></div>'
    const state = { playing: false, time: startTime }
    const emit = (event, time) => setTimeout(() => window.PlayerjsEvents(event, 'cdnplayer', time))
    window.CDNPlayer = {
      api(command, value) {
        if (command === 'play') { state.playing = true; emit('play') }
        if (command === 'pause') { state.playing = false; emit('pause') }
        if (command === 'seek') { state.time = value; emit('seek', value) }
        return { playing: state.playing, time: state.time, duration: 3600, started: true, isfullscreen: false }[command]
      },
    }
    window.PlayerjsEvents = function () {}
    window.__standIn = state
  }, true)
}

async function viewer(address, startTime) {
  const page = await context.newPage()
  await page.addInitScript(standInPlayer, startTime)
  await page.goto(address, { waitUntil: 'domcontentloaded' })
  return page
}

const bar = page =>
  page.evaluate(() => ({
    state: document.querySelector('.cnys-room')?.dataset.state,
    status: document.querySelector('.cnys-room__status')?.textContent,
    count: document.querySelector('.cnys-room__count')?.textContent,
    line: document.querySelector('.cnys-room-toast')?.textContent,
    time: window.__standIn?.time,
  }))
const waitState = (page, states) =>
  page.waitForFunction(list => list.includes(document.querySelector('.cnys-room')?.dataset.state), states, { timeout: 90000 })

let failed = false
const expect = (label, ok) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`)
  if (!ok) failed = true
}

const first = await viewer(url, 754)
await waitState(first, ['off', 'invite'])
console.log('первый зритель, один на странице:', await bar(first))

await first.click('.cnys-room__pill')
await waitState(first, ['waiting', 'live'])
console.log('первый открыл комнату:', await bar(first))

// A viewer of the same page without the invitation opens a room of their own (a bare #cnys does that).
const outsider = await viewer(`${url}#cnys`, 99)
await waitState(outsider, ['waiting', 'live'])
expect('зритель без приглашения остался в своей комнате один', (await bar(outsider)).state === 'waiting')

// The second viewer comes by the link the bar copies: it ends with #cnys=<code>, and the room asks for
// the press that joins (the player's big button words it; the pill joins as well).
const code = await first.evaluate(() => sessionStorage.getItem(`cnys-room:${location.pathname}`))
const second = await viewer(`${url}#cnys=${code}`, 10)
await second.waitForSelector('.cnys-room[data-ask="invite"]', { state: 'attached', timeout: 60000 })
expect('второму зрителю предложено присоединиться', (await bar(second)).state === 'invite')
await second.click('.cnys-room__pill')
await waitState(second, ['live'])
await second.waitForTimeout(2500)
const joined = await bar(second)
console.log('второй пришёл по ссылке:', joined)
expect('второй зритель получил позицию первого (12:34)', joined.time === 754)
expect('у первого зрителя комната стала общей', (await bar(first)).state === 'live')

await first.evaluate(() => window.CDNPlayer.api('seek', 2467))
await second.waitForTimeout(2000)
const afterSeek = await bar(second)
console.log('первый перемотал на 41:07:', afterSeek)
expect('перемотка дошла до второго зрителя', afterSeek.time === 2467)
expect('до зрителя без приглашения перемотка не дошла', (await bar(outsider)).time === 99)

await outsider.close()
await first.close()
await second.close()
await browser.close()
process.exit(failed ? 1 : 0)

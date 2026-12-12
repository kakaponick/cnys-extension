// Runs in the page's own world (injected by content.js): it needs the site's player object.
// Room = the page path. Everyone with the extension on this page is in the room;
// the room button turns on the exchange of play, pause and seek for this viewer.
const socketUrl = 'https://cnys.fly.dev/'
const logging = true

const player = window.CDNPlayer
const playerEvents = ['play', 'pause', 'seek', 'cnys-him', 'cnys-player']
const playerEl = document.querySelector('#player')

let isSocketEvent = false
let isCnysConnected = false
// The server reports how many other viewers are on this page: 0 when alone. There is no upper limit.
let roomOthers = 0
let lastEvent = ''
let connectFailed = false

// ---------- Room button ----------
// A glass pill in the player's bar, with a slowly turning aurora behind it: the number of viewers on this
// page, a state light and one word for the state. A press opens the room, joins it or leaves it.
// Everything longer than a word lives in the tooltip. Until the player's bar is there the button waits
// in the lower right corner of the window (hidden on a page that has a player: cnys.css).

const icon = (body, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
const togetherIcon = icon('<circle cx="9" cy="8" r="3.25"/><path d="M2.75 19.5c.6-3.4 3.1-5.25 6.25-5.25s5.65 1.85 6.25 5.25"/><circle cx="17.25" cy="9" r="2.5"/><path d="M17.5 14.3c2.1.35 3.4 1.85 3.75 4.2"/>')
const linkIcon = icon('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>', 16)

// The outline of the aurora: a five-armed blot, 100 × 100.
const blobClip = `
<svg width="0" height="0" style="position: absolute" aria-hidden="true">
  <defs>
    <clipPath id="cnys-blob">
      <path d="M51.9952 0.624025C64.7244 0.624024 68.6052 42.0559 82.6784 23.3454C96.7517 4.6349 103.788 35.5881 99.2562 47.3688C94.7242 59.1494 77.5501 49.6787 82.6784 63.7693C87.8068 77.8599 89.7151 110.892 72.2159 97.4873C54.7166 84.0826 56.0906 72.3824 44.2793 91.5217C32.468 110.661 20.303 88.4857 26.5386 70.8406C32.7741 53.1956 0.738132 76.981 0.6243 56.6085C0.541804 41.8443 18.6333 41.5939 14.0396 29.1429C9.44599 16.6918 13.0278 -8.76274 29.7451 17.3105C46.4624 43.3837 39.2661 0.624026 51.9952 0.624025Z" />
    </clipPath>
  </defs>
</svg>
`

const roomBar = document.createElement('div')
roomBar.className = 'cnys-room'
roomBar.dataset.state = 'connecting'
// The tile comes first for the keyboard; cnys.css puts the link to its left and the note above it.
roomBar.innerHTML = `
  <button class="cnys-room__tile" type="button">
    ${blobClip}
    <span class="cnys-room__row">${togetherIcon}<b class="cnys-room__count"></b></span>
    <span class="cnys-room__row"><i class="cnys-room__dot"></i><span class="cnys-room__status"></span></span>
    <span class="cnys-room__aura" aria-hidden="true"><i class="cnys-room__blob"></i></span>
  </button>
  <button class="cnys-room__copy" type="button" title="Скопировать ссылку-приглашение" aria-label="Скопировать ссылку-приглашение">${linkIcon}</button>
  <p class="cnys-room__note" aria-live="polite" hidden></p>
  <span class="cnys-room__live" aria-live="polite"></span>
`
document.body.append(roomBar)

// Into the player's bar (player.js leaves a slot), and back to the corner if the player is rebuilt.
const placeRoom = () => {
  const slot = document.querySelector('#oframecdnplayer .cnys-pl__room')
  if (slot) {
    if (roomBar.parentNode !== slot) slot.append(roomBar)
  } else if (!roomBar.isConnected) {
    document.body.append(roomBar)
  }
}
placeRoom()
document.addEventListener('cnys-player-ready', placeRoom)
const playerHolder = document.querySelector('#cdnplayer')
if (playerHolder) new MutationObserver(placeRoom).observe(playerHolder, { childList: true })

const roomNote = roomBar.querySelector('.cnys-room__note')
const roomLive = roomBar.querySelector('.cnys-room__live')
const roomCount = roomBar.querySelector('.cnys-room__count')
const roomStatus = roomBar.querySelector('.cnys-room__status')
const roomToggle = roomBar.querySelector('.cnys-room__tile')
const roomCopy = roomBar.querySelector('.cnys-room__copy')

const plural = (n, one, few, many) => {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

const clock = seconds => {
  const total = Math.max(0, Math.floor(seconds))
  const hrs = Math.floor(total / 3600)
  const min = Math.floor((total % 3600) / 60)
  const pad = n => String(n).padStart(2, '0')
  return hrs ? `${hrs}:${pad(min)}:${pad(total % 60)}` : `${min}:${pad(total % 60)}`
}

// One-shot motion: the class is taken off and put back, so the animation starts again.
function replay(node, name) {
  node.classList.remove(name)
  void node.offsetWidth
  node.classList.add(name)
}

function renderRoom() {
  const others = roomOthers
  // status: the word on the tile. tip: the sentence behind it, in the tooltip and for a screen reader.
  let state, status, tip

  if (!socket.connected && !connectFailed) {
    state = 'connecting'
    status = 'Подключение'
    tip = 'Подключаемся к комнате: сервер отвечает не сразу, до полминуты'
  } else if (!socket.connected) {
    state = 'offline'
    status = 'Нет связи'
    tip = 'Нет связи с сервером комнаты. Нажмите, чтобы подключиться снова'
  } else if (!isCnysConnected) {
    state = others ? 'invite' : 'off'
    status = others ? 'Присоединиться' : 'Смотреть вместе'
    tip = others
      ? `Здесь ещё ${others} ${plural(others, 'зритель', 'зрителя', 'зрителей')}. Нажмите: пауза, запуск и перемотка станут общими`
      : 'Смотреть вместе: откройте комнату и отправьте ссылку тому, у кого установлен CNYS. Пауза, запуск и перемотка станут общими'
  } else {
    state = others ? 'live' : 'waiting'
    status = others ? 'Вместе' : 'Комната открыта'
    tip = others
      ? 'Пауза, запуск и перемотка общие. Нажмите, чтобы выйти из комнаты'
      : 'Комната открыта, вы в ней одни: отправьте ссылку. Нажмите, чтобы закрыть комнату'
  }

  const count = socket.connected ? String(others + 1) : ''
  const was = roomBar.dataset.state
  roomBar.dataset.state = state
  roomStatus.textContent = status
  roomToggle.title = tip
  roomToggle.setAttribute('aria-label', tip)
  roomToggle.setAttribute('aria-pressed', String(isCnysConnected))
  // A viewer came or left: the number answers. You are no longer alone in the room: the tile answers once.
  if (roomCount.textContent !== count) {
    const first = !roomCount.textContent || !count
    roomCount.textContent = count
    if (!first) replay(roomCount, 'is-changed')
  }
  if (state === 'live' && was !== 'live') replay(roomToggle, 'is-joined')
}

// A line above the tile for a moment.
let noteTimer = 0
function note(message) {
  roomNote.textContent = message
  roomNote.hidden = false
  replay(roomNote, 'is-shown')
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => (roomNote.hidden = true), 2600)
}

// What another viewer just did. In the player: a line over the top of the picture, which is seen while
// the bar is hidden too, and said to a screen reader by a line nobody sees (the toast is not read).
// In the corner: the line above the tile, and over the video in full screen.
let liveTimer = 0
function announce(message) {
  lastEvent = message
  renderRoom()
  const frame = roomBar.closest('#oframecdnplayer')
  if (!frame) note(message)
  else {
    // Emptied first, so the same words twice are said twice.
    roomLive.textContent = ''
    clearTimeout(liveTimer)
    liveTimer = setTimeout(() => (roomLive.textContent = message), 50)
  }

  const host = document.fullscreenElement || frame
  if (!host) return
  const toast = document.createElement('div')
  toast.className = 'cnys-room-toast'
  toast.textContent = message
  host.append(toast)
  setTimeout(() => toast.remove(), 2200)
}

const socket = io(socketUrl)
const roomName = location.pathname

socket.onAny(event => {
  if (playerEvents.includes(event) && isCnysConnected) {
    isSocketEvent = true
  }
  log(`Socket Event: ${event}`)
})

var ping = () => socket.emit('ping', Date.now())

socket.on('connect', () => {
  console.log('%c🦄 CNYS connected', 'font-size: 20px')
  socket.emit('join', roomName)
  connectFailed = false
  renderRoom()
  // A link copied from the bar ends with #cnys: its recipient joins at once.
  if (location.hash === '#cnys' && !isCnysConnected) enableSocketEvents()
})

socket.on('disconnect', () => {
  connectFailed = true
  renderRoom()
})
socket.on('connect_error', () => {
  connectFailed = true
  renderRoom()
})

// The back/forward cache keeps a page only without open connections: the room's socket closes as the
// page is left and opens again if the page comes back from the cache (the 'connect' handler rejoins).
window.addEventListener('pagehide', () => socket.disconnect())
window.addEventListener('pageshow', event => event.persisted && socket.connect())

socket.on('room-count-changed', count => {
  roomOthers = Math.max(0, Number(count) || 0)
  renderRoom()
})
socket.on('pong', timestamp => console.log(`Ping - ${Date.now() - timestamp}ms`))

roomToggle.addEventListener('click', () => {
  if (!socket.connected) return socket.connect()
  !isCnysConnected ? enableSocketEvents() : disableSocketEvents()
})

roomCopy.addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}#cnys`
  try {
    await navigator.clipboard.writeText(url)
    note('Ссылка скопирована')
    roomCopy.classList.add('is-done')
    setTimeout(() => roomCopy.classList.remove('is-done'), 2000)
  } catch {
    note('Не удалось скопировать ссылку')
  }
})

// Buttons on the first screen of the page (title.js, the extension's own world) talk through messages.
window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== location.origin || !event.data) return
  if (event.data.cnys === 'play') player.api('play')
  if (event.data.cnys === 'room-on' && socket.connected && !isCnysConnected) enableSocketEvents()
})

async function enableSocketEvents() {
  !player.api('started') && await playerPreload()

  isCnysConnected = true
  lastEvent = ''
  renderRoom()

  socket.on('play', () => {
    player.api('play')
    announce('Зритель включил воспроизведение')
  })
  socket.on('pause', () => {
    player.api('pause')
    announce('Зритель поставил на паузу')
  })
  socket.on('seek', time => {
    player.api('seek', time)
    announce(`Перемотка на ${clock(time)}`)
  })

  socket.on('cnys-him', socketId => {
    player.api('pause')

    const time = player.api('time')
    const playing = player.api('playing')
    const translator = document.querySelector('.b-translator__item.active')?.dataset.translator_id
    const season = document.querySelector('.b-simple_season__item.active')?.dataset.tab_id
    const episode = document.querySelector('.b-simple_episode__item.active')?.dataset.episode_id

    socket.emit('cnys-player', { socketId, time, playing, translator, season, episode })
  })

  socket.once('cnys-player', async data => {
    const { translator, season, episode } = data
    const translatorBtn = document.querySelector(`[data-translator_id="${translator}"]`)
    const activeTranslator = document.querySelector('.b-translator__item.active')

    if (translatorBtn) {
      if (translatorBtn === activeTranslator) {
        const cnysSeasonBtn = document.querySelector(`.b-simple_season__item[data-tab_id="${season}"]`)
        const cnysEpisodeBtn = document.querySelector(`.b-simple_episode__item[data-season_id="${season}"][data-episode_id="${episode}"]`)
        cnysSeasonBtn?.click()

        if (cnysEpisodeBtn) {
          await waitUntilLoads(cnysEpisodeBtn, 'disabled', false)
          cnysEpisodeBtn.click()
          await waitUntilLoads(cnysEpisodeBtn, 'active')
        }
      } else {
        season && (translatorBtn.dataset.cnys_season = season)
        episode && (translatorBtn.dataset.cnys_episode = episode)
        translatorBtn.click()
      }
    }

    isSocketEvent = false
    player.api('seek', data.time)
    playerPreload()
    announce(`Синхронизировано: ${clock(data.time)}`)
  })

  socket.emit('cnys-me', socket.id)
}

function disableSocketEvents() {
  playerEvents.forEach(event => socket.off(event))
  isCnysConnected = false
  lastEvent = ''
  renderRoom()
}

PlayerjsEvents = (oldPlayerjsEvents => (event, id, time) => {
  oldPlayerjsEvents(event, id, time)

  if (!isSocketEvent && isCnysConnected) {
    event === 'play' && socket.emit('play')
    event === 'pause' && socket.emit('pause')
    event === 'seek' && socket.emit('seek', time)
  }

  if (playerEvents.includes(event)) {
    isSocketEvent = false
    log(`Player Event(${event}): ${event}`)
  }

  // Back from full screen: to the top of the watch stage (title.js docks there).
  event === 'exitfullscreen' && playerEl.scrollIntoView({ block: 'start' })
})(PlayerjsEvents)

const preloadImage = src => new Promise(resolve => {
  const image = new Image()
  image.onload = image.onerror = resolve
  image.src = src
})

async function setPlayerPoster() {
  const playerPoster = document.querySelector('#pjsfrrscdnplayer + pjsdiv + pjsdiv')
  playerPoster?.setAttribute('id', 'player_poster')

  const poster = document.querySelector('.b-sidecover > a')
  if (!poster) return

  const lqPoster = poster.firstChild.getAttribute('src')
  player.api('poster', lqPoster)

  const hqPoster = poster.getAttribute('href')
  await preloadImage(hqPoster)
  player.api('poster', hqPoster)
}

window.addEventListener('load', event => {
  setPlayerPoster()
})

// Position for «Продолжить просмотр»: the extension's own history lives in the content script.
setInterval(() => {
  if (!player.api('playing')) return
  const active = selector => document.querySelector(selector)
  window.postMessage({
    cnys: 'progress',
    time: Number(player.api('time')) || 0,
    duration: Number(player.api('duration')) || 0,
    season: active('.b-simple_season__item.active')?.dataset.tab_id || '',
    episode: active('.b-simple_episode__item.active')?.dataset.episode_id || '',
    translator: active('.b-translator__item.active')?.getAttribute('title') || '',
  }, location.origin)
}, 15000)

// Keyboard shortcuts. Heard on the way down: the player's bar keeps the keys of its controls from the
// document (player.js), and a key let down unheard would stay pressed here.
let keysPressed = {};
document.addEventListener('keydown', async event => {
  keysPressed[event.key] = true
  if ((keysPressed['Alt'] || keysPressed['AltGraph']) && keysPressed['Enter']) {
    player.api('isfullscreen') ? player.api('exitfullscreen') : player.api('fullscreen')
  }

  if (keysPressed['Control'] && keysPressed['ArrowRight']) {
    const activeEpisodeBtn = document.querySelector('.b-simple_episode__item.active')
    const nextEpisode = activeEpisodeBtn?.nextElementSibling
    if (nextEpisode) {
      nextEpisode.click()
      await waitUntilLoads(nextEpisode, 'active')
      player.api('play')
    }
  }

  if (keysPressed['Control'] && keysPressed['ArrowLeft']) {
    const activeEpisodeBtn = document.querySelector('.b-simple_episode__item.active')
    const prevEpisode = activeEpisodeBtn?.previousElementSibling
    if (prevEpisode) {
      prevEpisode.click()
      await waitUntilLoads(prevEpisode, 'active')
      player.api('play')
    }
  }

  if (event.code.includes('Numpad')) {
    document.querySelector(`[f2id="${event.key}"]`)?.click()
  }
}, true)

document.addEventListener('keyup', event => delete keysPressed[event.key], true)

// Starts the video and pauses it on the first frame, so a seek has something to land on.
// Gives up after five seconds: the browser may refuse to play without a click.
function playerPreload() {
  return new Promise(resolve => {
    player.api('play')

    const started = Date.now()
    const pauseInterval = setInterval(() => {
      const playing = player.api('playing')
      if (playing || Date.now() - started > 5000) {
        playing && player.api('pause')
        clearInterval(pauseInterval)
        resolve()
      }
    }, 20)
  })
}

function waitUntilLoads(el, classIndicator, keeps = true, interval = 50) {
  return new Promise(resolve => {
    const started = Date.now()
    const id = setInterval(() => {
      if (el.classList.contains(classIndicator) === keeps || Date.now() - started > 5000) {
        clearInterval(id)
        resolve()
      }
    }, interval)
  })
}

function log(text) {
  const time = new Date().toLocaleTimeString('ru')
  logging && console.log(time + ' | ' + text)
}

renderRoom()

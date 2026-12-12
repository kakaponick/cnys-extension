// Runs in the page's own world (injected by content.js): it needs the site's player object.
// Room = the page path. Everyone with the extension on this page is in the room;
// «Смотреть вместе» turns on the exchange of play, pause and seek for this viewer.
const socketUrl = 'https://cnys.fly.dev/'
const logging = true

const player = window.CDNPlayer
const playerEvents = ['play', 'pause', 'seek', 'cnys-him', 'cnys-player']
const playerEl = document.querySelector('#player')

let isSocketEvent = false
let isCnysConnected = false
// The server reports how many other viewers are on this page: 0 when alone, 1 with a second one.
let roomOthers = 0
let lastEvent = ''
let connectFailed = false

// ---------- Room bar ----------

const icon = body =>
  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
const togetherIcon = icon('<circle cx="9" cy="8" r="3.25"/><path d="M2.75 19.5c.6-3.4 3.1-5.25 6.25-5.25s5.65 1.85 6.25 5.25"/><circle cx="17.25" cy="9" r="2.5"/><path d="M17.5 14.3c2.1.35 3.4 1.85 3.75 4.2"/>')
const linkIcon = icon('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>')

const roomBar = document.createElement('div')
roomBar.className = 'cnys-room'
roomBar.dataset.state = 'offline'
roomBar.innerHTML = `
  <span class="cnys-room__icon">${togetherIcon}<i class="cnys-room__dot"></i></span>
  <div class="cnys-room__text">
    <b class="cnys-room__title"></b>
    <span class="cnys-room__hint" aria-live="polite"></span>
  </div>
  <div class="cnys-room__actions">
    <button class="cnys-btn cnys-btn--small cnys-btn--ghost cnys-room__copy" type="button">${linkIcon}<span>Скопировать ссылку</span></button>
    <button class="cnys-btn cnys-btn--small cnys-room__toggle" type="button"></button>
  </div>
`

// The video holder is #cdnplayer-container; #ownplayer exists only around the site's region stub.
const videoHolder = document.querySelector('.b-player > #cdnplayer-container, .b-player > #ownplayer')
if (videoHolder) videoHolder.after(roomBar)
else (playerEl || document.body).append(roomBar)

const roomTitle = roomBar.querySelector('.cnys-room__title')
const roomHint = roomBar.querySelector('.cnys-room__hint')
const roomToggle = roomBar.querySelector('.cnys-room__toggle')
const roomCopy = roomBar.querySelector('.cnys-room__copy')

// Shortcuts the extension adds; nobody finds them without a line of text.
const keysHint = document.createElement('p')
keysHint.className = 'cnys-keys'
keysHint.innerHTML =
  '<span><kbd>Alt</kbd> + <kbd>Enter</kbd> — на весь экран</span>' +
  (document.querySelector('.b-simple_episode__item')
    ? '<span><kbd>Ctrl</kbd> + <kbd>→</kbd> и <kbd>Ctrl</kbd> + <kbd>←</kbd> — следующая и предыдущая серия</span>'
    : '')
roomBar.after(keysHint)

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

function renderRoom() {
  const others = roomOthers
  let state, title, hint, action

  if (!socket.connected && !connectFailed) {
    state = 'connecting'
    title = 'Подключаемся к комнате'
    hint = 'Сервер отвечает не сразу, это занимает до полминуты.'
    action = ''
  } else if (!socket.connected) {
    state = 'offline'
    title = 'Нет связи с сервером комнаты'
    hint = 'Совместный просмотр недоступен. Подключаемся снова.'
    action = 'Повторить'
  } else if (!isCnysConnected) {
    state = others ? 'invite' : 'off'
    title = others
      ? `Здесь ещё ${others} ${plural(others, 'зритель', 'зрителя', 'зрителей')}`
      : 'Смотреть вместе'
    hint = others
      ? 'Присоединяйтесь: пауза, запуск и перемотка станут общими.'
      : 'Отправьте ссылку тому, у кого установлен CNYS: пауза, запуск и перемотка станут общими.'
    action = others ? 'Присоединиться' : 'Открыть комнату'
  } else {
    state = others ? 'live' : 'waiting'
    title = others ? `Смотрите вместе: ${others + 1}` : 'Комната открыта'
    hint = others ? lastEvent || 'Пауза, запуск и перемотка общие.' : 'Ждём второго зрителя. Отправьте ему ссылку.'
    action = 'Выйти'
  }

  roomBar.dataset.state = state
  roomTitle.textContent = title
  roomHint.textContent = hint
  roomToggle.textContent = action
  roomToggle.classList.toggle('cnys-btn--primary', state === 'invite' || state === 'off')
  roomToggle.classList.toggle('cnys-btn--ghost', state !== 'invite' && state !== 'off')
  roomToggle.hidden = !action
  roomCopy.hidden = state === 'offline' || state === 'connecting'
}

// What the other viewer just did: in the bar, and over the video while it is full screen.
function announce(message) {
  lastEvent = message
  renderRoom()

  const host = document.fullscreenElement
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
  const label = roomCopy.querySelector('span')
  const url = `${location.origin}${location.pathname}#cnys`
  try {
    await navigator.clipboard.writeText(url)
    label.textContent = 'Ссылка скопирована'
  } catch {
    label.textContent = 'Не удалось скопировать'
  }
  setTimeout(() => (label.textContent = 'Скопировать ссылку'), 2000)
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
    announce('Второй зритель включил воспроизведение')
  })
  socket.on('pause', () => {
    player.api('pause')
    announce('Второй зритель поставил на паузу')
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

  event === 'exitfullscreen' && playerEl.scrollIntoView({block: 'center'})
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

// Keyboard shortcuts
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
})

document.addEventListener('keyup', event => delete keysPressed[event.key])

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

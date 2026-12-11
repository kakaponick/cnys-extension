const socketUrl = 'https://cnys.fly.dev/'
const logging = true

const player = window.CDNPlayer
const playerEvents = ['play', 'pause', 'seek', 'cnys-him', 'cnys-player']
const playerEl = document.querySelector('#player')

let isSocketEvent = false
let isCnysConnected = false

// Connect to room button
const connectBtn = document.createElement('div')
connectBtn.classList.add('connectCnys')
connectBtn.dataset.connect = 'disconnected'

const clipBlob = `
<svg width="0" height="0" style="position: absolute">
  <defs>
    <clipPath id="blob">
      <path d="M51.9952 0.624025C64.7244 0.624024 68.6052 42.0559 82.6784 23.3454C96.7517 4.6349 103.788 35.5881 99.2562 47.3688C94.7242 59.1494 77.5501 49.6787 82.6784 63.7693C87.8068 77.8599 89.7151 110.892 72.2159 97.4873C54.7166 84.0826 56.0906 72.3824 44.2793 91.5217C32.468 110.661 20.303 88.4857 26.5386 70.8406C32.7741 53.1956 0.738132 76.981 0.6243 56.6085C0.541804 41.8443 18.6333 41.5939 14.0396 29.1429C9.44599 16.6918 13.0278 -8.76274 29.7451 17.3105C46.4624 43.3837 39.2661 0.624026 51.9952 0.624025Z" />
    </clipPath>
  </defs>
</svg>
`
const usersIcon = `
<svg width="18" height="13" viewBox="0 0 18 13" fill="none" xmlns="http://www.w3.org/2000/svg">
  <g>
    <path d="M10.6667 6.70833C10.0486 6.70833 9.44441 6.52505 8.93051 6.18167C8.41661 5.83829 8.01607 5.35023 7.77954 4.77921C7.54302 4.2082 7.48113 3.57986 7.60171 2.97367C7.72229 2.36748 8.01992 1.81066 8.45696 1.37362C8.894 0.936582 9.45082 0.638954 10.057 0.518376C10.6632 0.397797 11.2915 0.459682 11.8626 0.696206C12.4336 0.93273 12.9216 1.33327 13.265 1.84717C13.6084 2.36108 13.7917 2.96526 13.7917 3.58333C13.7917 4.41213 13.4624 5.20699 12.8764 5.79304C12.2903 6.37909 11.4955 6.70833 10.6667 6.70833ZM10.6667 1.70833C10.2958 1.70833 9.93331 1.8183 9.62497 2.02432C9.31663 2.23035 9.07631 2.52319 8.93439 2.8658C8.79248 3.20841 8.75535 3.58541 8.82769 3.94912C8.90004 4.31284 9.07862 4.64693 9.34084 4.90915C9.60306 5.17138 9.93716 5.34995 10.3009 5.4223C10.6646 5.49465 11.0416 5.45752 11.3842 5.3156C11.7268 5.17369 12.0196 4.93337 12.2257 4.62502C12.4317 4.31668 12.5417 3.95417 12.5417 3.58333C12.5417 3.08605 12.3441 2.60914 11.9925 2.2575C11.6409 1.90587 11.1639 1.70833 10.6667 1.70833V1.70833ZM16.5 12.5417C16.3349 12.5395 16.1772 12.473 16.0604 12.3562C15.9437 12.2395 15.8772 12.0818 15.875 11.9167C15.875 10.2917 14.9917 9.20833 10.6667 9.20833C6.34167 9.20833 5.45833 10.2917 5.45833 11.9167C5.45833 12.0824 5.39249 12.2414 5.27528 12.3586C5.15806 12.4758 4.99909 12.5417 4.83333 12.5417C4.66757 12.5417 4.5086 12.4758 4.39139 12.3586C4.27418 12.2414 4.20833 12.0824 4.20833 11.9167C4.20833 7.95833 8.73333 7.95833 10.6667 7.95833C12.6 7.95833 17.125 7.95833 17.125 11.9167C17.1228 12.0818 17.0563 12.2395 16.9396 12.3562C16.8228 12.473 16.6651 12.5395 16.5 12.5417V12.5417ZM5.93333 7.38333H5.66667C5.00363 7.31924 4.3932 6.99437 3.96968 6.48021C3.54616 5.96605 3.34424 5.3047 3.40833 4.64166C3.47243 3.97862 3.79729 3.3682 4.31145 2.94468C4.82561 2.52116 5.48696 2.31924 6.15 2.38333C6.23502 2.38698 6.31839 2.40796 6.39501 2.44497C6.47164 2.48199 6.5399 2.53426 6.59561 2.59858C6.65132 2.6629 6.6933 2.73793 6.719 2.81905C6.74469 2.90017 6.75354 2.98569 6.74502 3.07036C6.7365 3.15502 6.71077 3.23706 6.66943 3.31143C6.62808 3.38581 6.57198 3.45095 6.50457 3.50288C6.43716 3.55481 6.35985 3.59243 6.27738 3.61343C6.19492 3.63442 6.10904 3.63836 6.025 3.625C5.86233 3.60878 5.69805 3.62551 5.54199 3.67419C5.38592 3.72287 5.24127 3.8025 5.11667 3.90833C4.99011 4.01042 4.88514 4.13668 4.80788 4.27975C4.73062 4.42282 4.68261 4.57985 4.66667 4.74166C4.64944 4.90551 4.66498 5.07115 4.7124 5.22892C4.75982 5.3867 4.83817 5.53347 4.94287 5.66066C5.04758 5.78786 5.17655 5.89295 5.32228 5.96981C5.468 6.04667 5.62756 6.09375 5.79167 6.10833C6.06295 6.13154 6.33453 6.06729 6.56667 5.925C6.70812 5.8377 6.87845 5.81016 7.0402 5.84845C7.20195 5.88674 7.34187 5.98771 7.42917 6.12916C7.51647 6.27061 7.544 6.44095 7.50571 6.6027C7.46742 6.76445 7.36645 6.90436 7.225 6.99166C6.8385 7.23818 6.39165 7.37367 5.93333 7.38333V7.38333ZM1.5 11.9167C1.33491 11.9145 1.17719 11.848 1.06044 11.7312C0.943699 11.6145 0.877158 11.4568 0.875 11.2917C0.875 9.04166 1.475 7.54166 4.41667 7.54166C4.58243 7.54166 4.7414 7.60751 4.85861 7.72472C4.97582 7.84193 5.04167 8.0009 5.04167 8.16666C5.04167 8.33242 4.97582 8.49139 4.85861 8.6086C4.7414 8.72581 4.58243 8.79166 4.41667 8.79166C2.45833 8.79166 2.125 9.41666 2.125 11.2917C2.12284 11.4568 2.0563 11.6145 1.93956 11.7312C1.82281 11.848 1.66509 11.9145 1.5 11.9167V11.9167Z" />
  </g>
</svg>
`
connectBtn.innerHTML = `
  ${clipBlob}
  <div class="flex-center">${usersIcon} <span class="connectCnys-user-count">0</span></div>
  <div class="flex-center"><span class="connectCnys-indicator"></span><span class="connectCnys-status">disconnected</span></div>
  <div class="blur-wrap"><div class="blur-blob"></div></div>
`

document.body.appendChild(connectBtn)
const connectBtnCount = document.querySelector('.connectCnys-user-count')
const connectBtnStatus = document.querySelector('.connectCnys-status')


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
})

socket.on('room-count-changed', roomCount => connectBtnCount.textContent = roomCount)
socket.on('pong', timestamp => console.log(`Ping - ${Date.now() - timestamp}ms`))


connectBtn.addEventListener('click', event => {
  !isCnysConnected ? enableSocketEvents() : disableSocketEvents()
})

async function enableSocketEvents() {
  !player.api('started') && await playerPreload()

  isCnysConnected = true
  connectBtn.dataset.connect = connectBtnStatus.textContent = 'connected'

  socket.on('play', () => player.api('play'))
  socket.on('pause', () => player.api('pause'))
  socket.on('seek', time => player.api('seek', time))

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
          setTimeout(() => cnysEpisodeBtn.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' }), 100)
        }
      } else {
        season && (translatorBtn.dataset.cnys_season = season)
        episode && (translatorBtn.dataset.cnys_episode = episode)
        translatorBtn.click()
      }
    }

    /* if (data.playing) {
      const interval = 250
      let timeShift = 3000
      player.api('seek', data.time + timeShift / 1000)
      playerPreload()
      const checkBufferId = setInterval(() => {
        timeShift -= interval
        console.log('im trying ', timeShift)
        const buffered = player.api('buffered') - player.api('time')
        if (buffered > 15) {
          const currentPlayerTime = data.time - (timeShift / 1000 * -1)
          player.api('seek', currentPlayerTime)
          player.api('play')
          clearInterval(checkBufferId)
          playerLoaded = true
        }
      }, interval)
    } else { */
      isSocketEvent = false
      player.api('seek', data.time)
      playerPreload()
    /* } */
  })

  socket.emit('cnys-me', socket.id)
}

function disableSocketEvents() {
  playerEvents.forEach(event => socket.off(event))
  isCnysConnected = false
  connectBtn.dataset.connect = connectBtnStatus.textContent = 'disconnected'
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

  /* console.log(event, id, time) */
  
  event === 'exitfullscreen' && playerEl.scrollIntoView({block: 'center'})
})(PlayerjsEvents)

const preloadImage = src => new Promise(resolve => {
  const image = new Image()
  image.onload = image.onerror = resolve
  image.src = src
})

async function setPlayerPoster() {
  const playerPoster = document.querySelector('#pjsfrrscdnplayer + pjsdiv + pjsdiv')
  playerPoster.setAttribute('id', 'player_poster')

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

function playerPreload() {
  return new Promise(resolve => {
    player.api('play')
  
    const pauseInterval = setInterval(() => {
      if (player.api('playing')) {
        player.api('pause')
        clearInterval(pauseInterval)
        resolve()
      }
    }, 20)
  })
}

function waitUntilLoads(el, classIndicator, keeps = true, interval = 50) {
  return new Promise(resolve => {
    const id = setInterval(() => {
      /* console.log('im trying dude') */
      if (el.classList.contains(classIndicator) === keeps) {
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
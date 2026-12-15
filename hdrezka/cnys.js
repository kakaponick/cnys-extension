// Runs in the page's own world (injected by content.js): it needs the site's player object.
// The player's keys (Alt + Enter, Ctrl + arrows, the numpad), its poster, and the position the history of
// «Продолжить просмотр» keeps. Watching together lives in room.js.
const player = window.CDNPlayer
const playerEl = document.querySelector('#player')

// The «Смотреть» button on the first screen of the page (title.js, the extension's own world) and the
// deck's switches ask for a play through a message.
window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== location.origin || event.data?.cnys !== 'play') return
  player.api('play')
})

PlayerjsEvents = (previous => (event, id, data) => {
  previous(event, id, data)
  // Back from full screen: to the top of the watch stage, where title.js docks. Not scrollIntoView: it keeps
  // the page's scroll-padding-top (title.css, the header's room for a jump to a section) and stopped 80px
  // short of the stage, a strip of the description over a cut player. In the next frame, after the browser
  // has put back the page it had before the full screen.
  if (event === 'exitfullscreen')
    requestAnimationFrame(() =>
      window.scrollTo({ top: Math.round(playerEl.getBoundingClientRect().top + window.scrollY), behavior: 'instant' }),
    )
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

// Position for «Продолжить просмотр»: the extension's own history lives in the content script. A link
// pasted into the player is not the episode's: player.js answers window.cnysForeign() while one plays.
setInterval(() => {
  if (!player.api('playing') || window.cnysForeign?.()) return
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

  // Ctrl + ← → press the deck's own arrows (title.js): they show the switch and play only once the new
  // file is ready. A held key does not run through the episodes. Without the deck, the old way.
  if (keysPressed['Control'] && (keysPressed['ArrowRight'] || keysPressed['ArrowLeft'])) {
    if (event.repeat) return
    const arrow = document.querySelector(`.cnys-pick__step[aria-label="${keysPressed['ArrowRight'] ? 'Следующая' : 'Предыдущая'} серия"]`)
    if (arrow) {
      if (!arrow.disabled) arrow.click()
      return
    }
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


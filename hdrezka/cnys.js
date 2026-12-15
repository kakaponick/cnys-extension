// Runs in the page's own world (injected by content.js): it needs the site's player object.
// The player's keys (Alt + Enter, Ctrl + arrows, the numpad), its poster, and the position the history of
// «Продолжить просмотр» keeps. Watching together lives in room.js.
const player = window.CDNPlayer

// The «Смотреть» button on the first screen of the page (title.js, the extension's own world) and the
// deck's switches ask for a play through a message.
window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== location.origin || event.data?.cnys !== 'play') return
  player.api('play')
})

// The player's poster: the page's cover, small, then large once it is in. Set at the page's load, it came
// seconds after the player was built (load waits for every picture and review below), over a black box.
// POSTER_LOADING_ON sets it as soon as this file runs, the player being built by then: the small cover is
// the one the first screen shows, mostly in already. Until a picture is in, the box breathes
// (POSTER_WAIT_CLASS, player.css), and the picture fades in (POSTER_IN_CLASS). false sets the posters at
// the page's load, with no state of their own.
const POSTER_LOADING_ON = true
const POSTER_BOX = '#pjsfrrscdnplayer + pjsdiv + pjsdiv'
const POSTER_WAIT_CLASS = 'cnys-poster-wait'
const POSTER_IN_CLASS = 'cnys-poster-in'

// Resolves true once the picture is in, false if it cannot be had.
const preloadImage = src => new Promise(resolve => {
  const image = new Image()
  image.onload = () => resolve(true)
  image.onerror = () => resolve(false)
  image.src = src
})

async function setPlayerPoster() {
  const box = document.querySelector(POSTER_BOX)
  box?.setAttribute('id', 'player_poster')

  const cover = document.querySelector('.b-sidecover > a')
  const small = cover?.firstElementChild?.getAttribute('src')
  const large = cover?.getAttribute('href')
  if (!cover) return

  if (!POSTER_LOADING_ON) {
    if (small) player.api('poster', small)
    if (large && (await preloadImage(large))) player.api('poster', large)
    return
  }

  box?.classList.add(POSTER_WAIT_CLASS)
  const shown = (small && (await preloadImage(small)) && small) || (large && (await preloadImage(large)) && large)
  box?.classList.remove(POSTER_WAIT_CLASS)
  if (!shown) return
  player.api('poster', shown)
  box?.classList.add(POSTER_IN_CLASS)
  if (shown !== large && large && (await preloadImage(large))) player.api('poster', large)
}

if (POSTER_LOADING_ON) setPlayerPoster()
else window.addEventListener('load', () => setPlayerPoster())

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


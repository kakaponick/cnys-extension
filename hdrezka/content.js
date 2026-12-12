// Runs at document_idle: by then the site has built the player.
// Layout and page furniture live in shell.js, cards.js, home.js, title.js and account.js.

// Title page with Playerjs
if ($('#oframecdnplayer')) {
  run('player scripts', initCnysScripts)
  run('player styles', fixPlayerStyles)
}

run('controls', fixMovieControls)
run('year navigation', initYearNavigation)

function initCnysScripts() {
  const scripts = ['socket.io.min.js', 'hdrezka/cnys.js']

  scripts.forEach(script => {
    const s = document.createElement('script')
    s.src = chrome.runtime.getURL(script)
    s.async = false
    document.head.appendChild(s)
  })
}

function fixPlayerStyles() {
  const pjs = document.querySelectorAll('pjsdiv')
  pjs.forEach(el => {
    const {backgroundColor, color, opacity, fontFamily, width, height, transform } = el.style
    const isMiddlePlayBg = backgroundColor == 'rgb(29, 174, 236)' && width == '42px'
    const isControlsBg = backgroundColor == 'rgb(23, 35, 34)' && height == '36px'

    // controls bg/middle play bg
    if (isMiddlePlayBg || isControlsBg) {
      el.style.backgroundColor = 'var(--player-bg)'
      el.style.borderRadius = '8px'
    }

    backgroundColor == 'rgb(23, 35, 34)' && opacity === '0.3' && el.classList.add('player-track-border')
    backgroundColor == 'rgb(0, 173, 239)' && height == '9px' && el.classList.add('player-track-current')
    backgroundColor == 'rgb(102, 102, 102)' && el.classList.add('player-track-buffered')
    width == '20px' && height == '20px' && transform == 'scale(0)' && el.classList.add('player-track-point')
    width == '160px' && height == '90px' && el.nextElementSibling?.classList.add('player-track-preview-time')

    // video duration text
    if (color == 'rgb(255, 255, 255)' && fontFamily == 'Verdana') { el.style.color = 'var(--player-color)' }

    // bottom play button bg/icons
    if (width == '20px' && height == '20px' && transform == 'scale(1.6)') { el.setAttribute('class', 'play-pause-btn') }
    if (backgroundColor == 'rgb(23, 35, 34)' && width == '40px') { el.setAttribute('class', 'play-pause-bg') }
  })

  const subtitles = document.querySelector('#cdnplayer_control_cc')
  const settings = subtitles?.nextSibling
  settings?.setAttribute?.('id', 'cdnplayer_control_settings')
  const fullscreen = settings?.nextSibling?.nextSibling
  fullscreen?.setAttribute?.('id', 'cdnplayer_control_fullscreen')
}

// Keeps the season and the episode when the voice-over changes (the site resets them),
// and applies the pair a room sent through cnys.js.
function fixMovieControls() {
  const translatorList = document.querySelector('#translators-list')
  const translatorBtns = translatorList?.querySelectorAll('.b-translator__item')
  let activeTranslator = translatorList?.querySelector('.b-translator__item.active')
  let activeEpisodeBtn, activeSeasonBtn

  translatorBtns?.forEach(btn => {
    btn.addEventListener('click', event => {
      activeTranslator = event.currentTarget
    })
  })

  const seasonTabs = document.getElementById('simple-seasons-tabs')
  if (!seasonTabs) return

  initFixControls()

  // The site rebuilds the season tabs after a voice-over switch: rebind then.
  new MutationObserver(initFixControls).observe(seasonTabs, { childList: true })

  async function initFixControls() {
    const isCnysPlayer = !!activeTranslator?.dataset.cnys_season

    if ((activeSeasonBtn && activeEpisodeBtn) || isCnysPlayer) {
      const season = isCnysPlayer ? activeTranslator.dataset.cnys_season : activeSeasonBtn.dataset.tab_id
      const episode = isCnysPlayer ? activeTranslator.dataset.cnys_episode : activeEpisodeBtn.dataset.episode_id
      const currentSeasonBtn = document.querySelector(`.b-simple_season__item[data-tab_id="${season}"]`)
      const currentEpisodeBtn = document.querySelector(`.b-simple_episode__item[data-season_id="${season}"][data-episode_id="${episode}"]`)
      currentSeasonBtn?.click()

      if (currentEpisodeBtn) {
        await waitUntilLoads(currentEpisodeBtn, 'disabled', false)
        currentEpisodeBtn.click()
        await waitUntilLoads(currentEpisodeBtn, 'active')
      }
    } else {
      activeEpisodeBtn = document.querySelector('.b-simple_episode__item.active')
      activeSeasonBtn = document.querySelector('.b-simple_season__item.active')
    }

    document.querySelectorAll('.b-simple_season__item').forEach(btn => {
      btn.addEventListener('click', event => {
        activeSeasonBtn = event.currentTarget
        const list = document.querySelector(`#simple-episodes-list-${activeSeasonBtn.dataset.tab_id}`)
        activeEpisodeBtn = list?.querySelector('.b-simple_episode__item') || activeEpisodeBtn
      })
    })

    document.querySelectorAll('#simple-episodes-tabs li').forEach(btn => {
      btn.addEventListener('click', event => {
        activeEpisodeBtn = event.currentTarget
      })
    })
  }
}

// /year/2014/ and the like: links to the neighbouring years next to the page title.
function initYearNavigation() {
  const yearRegex = /\/[0-9]{4}\//
  if (!yearRegex.test(location.pathname)) return

  const titleContainer = document.querySelector('.b-content__htitle')
  if (!titleContainer) return

  const year = Number(location.pathname.match(yearRegex)[0].replaceAll('/', ''))
  const currentYear = new Date().getFullYear()
  const link = (target, className) => {
    const a = document.createElement('a')
    a.href = location.href.replace(year, target)
    a.className = className
    a.textContent = `${target} год`
    return a
  }

  titleContainer.style.display = 'flex'
  titleContainer.append(link(year - 1, 'prev-year'))
  if (year <= currentYear) titleContainer.append(link(year + 1, 'next-year'))
}

// Resolves when the element has (or, with keeps = false, no longer has) the class. Gives up after five seconds.
function waitUntilLoads(el, indicator, keeps = true, interval = 50) {
  return new Promise(resolve => {
    const started = Date.now()
    const id = setInterval(() => {
      if (el.classList.contains(indicator) === keeps || Date.now() - started > 5000) {
        clearInterval(id)
        resolve()
      }
    }, interval)
  })
}

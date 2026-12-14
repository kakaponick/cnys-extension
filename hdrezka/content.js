// Runs at document_idle: by then the site has built the player.
// Layout and page furniture live in shell.js, cards.js, home.js, title.js and account.js.

// The site's ids of a voice-over, a season and an episode (the same form room.js accepts from a room).
const PLAYER_ID = /^\d{1,6}$/
// An invitation to watch together (room.js): #cnys=<code>, or a bare #cnys.
const INVITE_HASH = /^#cnys(=|$)/
const INVITE_NOTE_MS = 9000
// The player on a title the site refuses in this region (refused.js): built in the stub's place, without a
// file, for a stream's link pasted (player.js's STREAM_ON) or handed over by the room (room.js's
// LINK_SHARE_ON). false leaves the site's stub.
const REFUSED_ON = true

// Title page with Playerjs
if ($('#oframecdnplayer')) {
  run('player scripts', initCnysScripts)
} else if (REFUSED_ON && $('.b-player > #ownplayer .b-player__restricted')) {
  run('player on a refused title', initRefusedPlayer)
} else if (INVITE_HASH.test(location.hash)) {
  run('invitation without a player', noteInviteWithoutPlayer)
}

run('controls', fixMovieControls)
run('year navigation', initYearNavigation)

function initCnysScripts() {
  // cnys.js: the player's keys, poster and position; room.js: watching together; player.js: the
  // player's controls (player.css). In this order: room.js hears the player after cnys.js, and is ready
  // for the bar player.js builds.
  injectScripts(['hdrezka/cnys.js', 'hdrezka/room.js', 'hdrezka/player.js'])
}

// A refused title: refused.js builds the site's player without a file first, then the same scripts as on a
// playable title. The room hands this page the link of what the others play (room.js).
function initRefusedPlayer() {
  injectScripts(['hdrezka/refused.js', 'hdrezka/cnys.js', 'hdrezka/room.js', 'hdrezka/player.js'])
}

function injectScripts(scripts) {
  scripts.forEach(script => {
    const s = document.createElement('script')
    s.src = chrome.runtime.getURL(script)
    s.async = false
    document.head.appendChild(s)
  })
}

// An invitation opened where the site gives no player (the region's stub): watching together cannot
// start, and the viewer is told why instead of waiting for a room that never comes.
function noteInviteWithoutPlayer() {
  const restricted = $('.b-player__restricted')
  const text = restricted
    ? 'Вас пригласили посмотреть вместе, но в вашем регионе сайт не показывает это видео.'
    : 'Вас пригласили посмотреть вместе, но на этой странице нет плеера.'
  const note = h('div', { class: 'cnys-room-notice', role: 'status', text })
  document.body.append(note)
  setTimeout(() => note.remove(), INVITE_NOTE_MS)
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
    // The pair a room sent is another viewer's data: taken only as the site's numeric ids.
    const roomId = value => (PLAYER_ID.test(value || '') ? value : '')
    const isCnysPlayer = !!roomId(activeTranslator?.dataset.cnys_season)

    if ((activeSeasonBtn && activeEpisodeBtn) || isCnysPlayer) {
      const season = isCnysPlayer ? roomId(activeTranslator.dataset.cnys_season) : activeSeasonBtn.dataset.tab_id
      const episode = isCnysPlayer ? roomId(activeTranslator.dataset.cnys_episode) : activeEpisodeBtn.dataset.episode_id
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

// Sticky header
const topNav = document.querySelector('#top-nav')
window.addEventListener('scroll', function(event) {
  topNav.classList.toggle('top-nav-sticky', this.oldScroll > this.scrollY)
  this.oldScroll = this.scrollY
})

// Colored ratings
const easeInOutCubic = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
const rates = document.querySelectorAll('.b-post__info_rates > span')
if (rates.length) {
  rates.forEach(rate => {
    const percent = easeInOutCubic(parseFloat(rate.textContent) / 10)
    const deg = parseInt(110 * percent) - 20
    rate.style.cssText = `color: hsl(${deg}deg 70% 40%) !important; text-shadow: 0 0 10px hsl(${deg}deg 70% 40% / 30%);`
  })
}

// History page improvements
if (location.pathname.includes('continue')) {
  const items = document.querySelectorAll('.b-videosaves__list_item')
  items.length && items.forEach(item => item.addEventListener('click', event => {
    if (!event.target.classList.contains('i-sprt')) {
      const link = item.querySelector('.title > a').getAttribute('href')
      location.href = link
    }
  }))
}

// If it movie page with Playerjs
if (document.querySelector('#oframecdnplayer')) {
  fixTitle()
  initCnysScripts()
  fixPlayerStyles()
  fixMovieControls()
}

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
    width == '160px' && height == '90px' && el.nextElementSibling.classList.add('player-track-preview-time')

    // video duration text
    if (color == 'rgb(255, 255, 255)' && fontFamily == 'Verdana') { el.style.color = 'var(--player-color)' }

    // bottom play button bg/icons
    if (width == '20px' && height == '20px' && transform == 'scale(1.6)') { el.setAttribute('class', 'play-pause-btn') }
    if (backgroundColor == 'rgb(23, 35, 34)' && width == '40px') { el.setAttribute('class', 'play-pause-bg') }
  })

  const subtitles = document.querySelector('#cdnplayer_control_cc')
  const settings = subtitles.nextSibling
  settings?.setAttribute('id', 'cdnplayer_control_settings')
  const fullscreen = settings.nextSibling.nextSibling
  fullscreen?.setAttribute('id', 'cdnplayer_control_fullscreen')
}

function fixTitle() {
  const title = document.querySelector('.b-post__title > h1')
  const subTitle = document.querySelector('.b-post__origtitle')
  const movieInfo = document.querySelector('.b-post__infotable_right')
  const titleHeight = title?.offsetHeight
  const subTitleHeight = subTitle?.offsetHeight

  if (titleHeight > 60 || subTitleHeight > 50) { // two or more lines
    subTitle.style.top = titleHeight + 'px'
    movieInfo.style.marginTop = titleHeight + subTitleHeight + 10 + 'px'
  }

  if (!subTitle) {
    movieInfo.style.marginTop = titleHeight + 15 + 'px'
  }
}

function fixMovieControls() {
  const scrollOptions = { behavior: 'smooth', inline: 'start', block: 'nearest' }
  const translatorList = document.querySelector('#translators-list')
  const translatorBtns = translatorList?.querySelectorAll('.b-translator__item')
  let activeTranslator = translatorList?.querySelector('.b-translator__item.active')
  let activeEpisodeBtn, activeSeasonBtn, episodeList, seasonBtns, episodeBtns

  if (translatorList) {
    translatorList.scrollLeft = activeTranslator.offsetLeft - 1
    initHorizontalDrag(translatorList)
  }

  translatorBtns?.forEach(btn => {
    btn.addEventListener('click', async event => {
      activeTranslator = event.target
      await waitUntilLoads(btn, 'active')
      // Bug: Ajax somehow interrupts scroll animation
      setTimeout(() => btn.scrollIntoView(scrollOptions), 100)
    })
  })

  initFixControls()

  // Observe dom mutations in season tabs & rebind listeners
  const seasonTabs = document.getElementById('simple-seasons-tabs')
  const observer = new MutationObserver(initFixControls)
  seasonTabs && observer.observe(seasonTabs, { childList: true })

  async function initFixControls() {

    // Save season and episode while switching translators & cnys player
    const isCnysPlayer = !!activeTranslator?.dataset.cnys_season

    if ((activeSeasonBtn && activeEpisodeBtn) || isCnysPlayer) {
      const season = isCnysPlayer ? activeTranslator.dataset.cnys_season : activeSeasonBtn.dataset.tab_id
      const episode = isCnysPlayer ? activeTranslator.dataset.cnys_episode : activeEpisodeBtn.dataset.episode_id
      const currentSeasonBtn = document.querySelector(`.b-simple_season__item[data-tab_id="${season}"]`)
      const currenEpisodeBtn = document.querySelector(`.b-simple_episode__item[data-season_id="${season}"][data-episode_id="${episode}"]`)
      currentSeasonBtn?.click()

      if (currenEpisodeBtn) {
        await waitUntilLoads(currenEpisodeBtn, 'disabled', false)
        currenEpisodeBtn.click()
        await waitUntilLoads(currenEpisodeBtn, 'active')
        setTimeout(() => currenEpisodeBtn.scrollIntoView(scrollOptions), 100)
      }
      
    } else {
      activeEpisodeBtn = document.querySelector('.b-simple_episode__item.active')
      activeSeasonBtn = document.querySelector('.b-simple_season__item.active')
    }
    
    // Scroll & drag to scroll
    episodeList = document.querySelector(`#simple-episodes-list-${activeSeasonBtn?.dataset.tab_id}`)
    seasonBtns = document.querySelectorAll('.b-simple_season__item')
    episodeBtns = document.querySelectorAll('#simple-episodes-tabs li')

    if (episodeList) {
      episodeList.scrollLeft = activeEpisodeBtn.offsetLeft - 10
      initHorizontalDrag(episodeList)
    }

    seasonBtns?.forEach(btn => {
      btn.addEventListener('click', async event => {
        activeSeasonBtn = event.target
        const season = activeSeasonBtn.dataset.tab_id
        const currentList = document.querySelector(`#simple-episodes-list-${season}`)
        activeEpisodeBtn = currentList.querySelector('.b-simple_episode__item')
        await waitUntilLoads(activeEpisodeBtn, 'disabled', false)
        currentList.scrollLeft = 0
        initHorizontalDrag(currentList)
      })
    })

    episodeBtns?.forEach(btn => {
      btn.addEventListener('click', event => {
        activeEpisodeBtn = event.target
        btn.scrollIntoView(scrollOptions)
      })
    })
  }
}

const yearRegex = /\/[0-9]{4}\//

if (yearRegex.test(location.pathname)) {
  const yearMatch = location.pathname.match(yearRegex)
  const year = Number(yearMatch[0].replaceAll('/', ''))
  const currentYear = new Date().getFullYear()
  const titleContainer = document.querySelector('.b-content__htitle')
  const title = titleContainer?.innerHTML
  titleContainer.style.cssText = 'display: flex; justify-content: space-between;'
  titleContainer.innerHTML = `
    <a href="${location.href.replace(year, year - 1)}" class="prev-year">${year - 1} год</a>
    ${title}
    ${year <= currentYear ? `<a href="${location.href.replace(year, year + 1)}" class="next-year">${year + 1} год</a>` : '<div style="width: 100px"></div>'}
  `
}

function initHorizontalDrag(list) {
  const dragInitialized = list.dataset.dragInitialized
  if (!(list.scrollWidth > list.clientWidth) || dragInitialized) return
  
  let pos = {}

  const mouseMoveHandler = event => {
    list.classList.add('moving')
    const dx = event.clientX - pos.x
    list.scrollLeft = pos.left - dx
  }

  const mouseUpHandler = event => {
    list.style.cursor = ''
    list.classList.remove('moving')
    list.removeEventListener('mousemove', mouseMoveHandler)
  }
  
  const mouseDownHandler = event => {
    list.style.cursor = 'grabbing'
    pos.left = list.scrollLeft
    pos.x = event.clientX

    list.addEventListener('mousemove', mouseMoveHandler)
    document.addEventListener('mouseup', mouseUpHandler)
  }
  
  list.addEventListener('mousedown', mouseDownHandler)
  list.dataset.dragInitialized = true
}

function waitUntilLoads(el, indicator, keeps = true, interval = 50) {
  return new Promise(resolve => {
    const id = setInterval(() => {
      /* console.log('IM TRYING BRO 🔥') */
      if (el.classList.contains(indicator) === keeps) {
        clearInterval(id)
        resolve()
      } 
    }, interval)
  })
}
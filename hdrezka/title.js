// Title page (film, series): first screen with the poster, the facts and the actions; watch zone; reviews.

const TITLE = {
  name: () => text($('.b-post__title h1')),
  poster: () => $('.b-sidecover img')?.getAttribute('src') || '',
}

// The watch stage: #player, one window tall, with the choice rows and the video (title.css).
const stageNode = () => $('#player.b-player')

// Where the page stops for watching: the top of the stage at the top of the window.
function watchScrollTop() {
  const stage = stageNode()
  return stage ? Math.round(stage.getBoundingClientRect().top + window.scrollY) : null
}

function scrollToPlayer() {
  const top = watchScrollTop()
  if (top == null) return
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top, behavior: calm ? 'auto' : 'smooth' })
}

function infoRows() {
  const rows = {}
  for (const row of $$('.b-post__info > tbody > tr')) {
    const label = text($('h2', row)).toLowerCase()
    if (label) rows[label] = row
  }
  return rows
}

// The value cell of an info row: the second cell, or the row itself for the cast (label and names share a cell).
const valueCell = row => $('td:nth-child(2)', row) || row

function buildFirstScreen() {
  const anchors = need('title', {
    title: '.b-post__title',
    table: '.b-post__infotable',
    cover: '.b-sidecover',
    info: '.b-post__info',
  })
  if (!anchors) return

  const poster = TITLE.poster()
  const rows = infoRows()
  const used = []
  const take = label => {
    const row = rows[label]
    if (row) used.push(row)
    return row ? valueCell(row) : null
  }

  // Facts line: year · country · genres · duration · age · quality · status
  const facts = h('p', { class: 'cnys-title__facts' })
  const addFact = node => node && facts.append(node)
  const linksOf = (cell, limit = 3) =>
    cell && $$('a', cell).length ? h('span', {}, joinNodes($$('a', cell).slice(0, limit).map(a => a.cloneNode(true)))) : null

  const date = take('дата выхода')
  const yearLink = date && $('a', date)
  if (yearLink) {
    const year = yearLink.cloneNode(true)
    year.textContent = text(yearLink).replace(/\s*года?$/, '')
    addFact(year)
  } else if (date) {
    addFact(h('span', { text: text(date) }))
  }
  addFact(linksOf(take('страна'), 2))
  addFact(linksOf(take('жанр'), 3))
  const duration = take('время')
  if (duration) addFact(h('span', { text: text(duration) }))
  const age = take('возраст')
  if (age) addFact(h('span', { class: 'cnys-title__age', text: text($('.bold', age) || age), title: text(age) }))
  const quality = take('в качестве')
  if (quality) addFact(h('span', { text: text(quality) }))
  const status = $('.b-post__infolast')
  if (status && text(status)) addFact(h('span', { text: text(status) }))

  // Ratings
  const rates = h('div', { class: 'cnys-title__rates' })
  const ratings = take('рейтинги')
  for (const item of ratings ? $$('.b-post__info_rates', ratings) : []) {
    const value = text($('.bold', item))
    const source = $('a', item)
    if (!value) continue
    rates.append(
      h(source ? 'a' : 'span', {
        class: 'cnys-rate cnys-rate--chip',
        'data-tone': rateTone(value),
        href: source?.getAttribute('href'),
        target: source ? '_blank' : null,
        rel: source ? 'nofollow noopener' : null,
        title: `Голосов: ${text($('i', item)).replace(/[()]/g, '')}`,
      }, [h('span', { text: text(source) || 'Оценка' }), h('b', { text: value })]),
    )
  }
  const siteRating = text($('.b-post__rating .num'))
  if (siteRating) {
    rates.append(
      h('span', {
        class: 'cnys-rate cnys-rate--chip',
        'data-tone': rateTone(siteRating),
        title: `Оценка зрителей HDRezka. Голосов: ${text($('.b-post__rating .votes')).replace(/[()]/g, '')}`,
      }, [h('span', { text: 'HDRezka' }), h('b', { text: siteRating })]),
    )
  }

  // Actions
  const watch = h('button', { class: 'cnys-btn cnys-btn--primary', type: 'button', html: `${ICON.play}<span>Смотреть</span>` })
  watch.addEventListener('click', () => {
    scrollToPlayer()
    window.postMessage({ cnys: 'play' }, location.origin)
  })

  // The page that carries the player's holder gets the room button at once, so the buttons after it do
  // not move when the player starts; the region stub has no holder and keeps the button hidden.
  const playable = $('.b-player > #cdnplayer-container') && !$('.b-player__restricted')
  const together = h('button', {
    class: 'cnys-btn cnys-btn--ghost cnys-title__together',
    type: 'button',
    hidden: playable ? null : '',
    html: `${ICON.together}<span>Смотреть вместе</span>`,
  })
  together.addEventListener('click', () => {
    scrollToPlayer()
    window.postMessage({ cnys: 'room-on' }, location.origin)
  })

  const actions = h('div', { class: 'cnys-title__actions' }, [watch, together])

  const trailer = $('.b-sidelinks__link.show-trailer')
  if (trailer) {
    trailer.classList.add('cnys-btn', 'cnys-btn--ghost')
    trailer.innerHTML = `${ICON.trailer}<span>Трейлер</span>`
    actions.append(trailer)
  }

  // «В закладки» needs an account: the site renders a template placeholder for guests.
  const favourite = $('.b-sideactions__fav')
  if (favourite && isSignedIn()) {
    favourite.classList.add('cnys-title__fav')
    const button = $('.add-favorite', favourite)
    if (button) {
      button.classList.add('cnys-btn', 'cnys-btn--ghost')
      if (/^Добавить/.test(text(button))) button.innerHTML = `${ICON.bookmark}<span>В закладки</span>`
    }
    actions.append(favourite)
  }

  // Assemble. Site nodes are moved, so their listeners and ids stay.
  const description = $('.b-post__description')
  const main = h('div', { class: 'cnys-title__main' }, [
    anchors.title,
    $('.b-post__origtitle'),
    facts.childNodes.length ? facts : null,
    rates.childNodes.length ? rates : null,
    actions,
    description,
  ])

  const hero = h('section', { class: 'cnys-title' }, [
    h('div', { class: 'cnys-title__poster' }, [anchors.cover]),
    main,
  ])
  if (poster) hero.style.setProperty('--poster', `url("${poster}")`)

  anchors.table.before(hero)
  used.forEach(row => row.classList.add('cnys-used'))
  document.documentElement.classList.add('cnys-title-ready')

  // The room button appears once the player exists: without it there is nothing to sync.
  const reveal = () => {
    if (!$('#oframecdnplayer')) return false
    together.hidden = false
    return true
  }
  if (!playable && !reveal()) {
    const zone = $('#player')
    if (zone) {
      const observer = new MutationObserver(() => reveal() && observer.disconnect())
      observer.observe(zone, { childList: true, subtree: true })
      setTimeout(() => observer.disconnect(), 15000)
    }
  }

  // Resume label from the extension's own record.
  History.get(pagePath()).then(record => {
    if (!record) return
    const label = record.season
      ? `Продолжить: ${record.season} сезон, ${record.episode} серия`
      : record.time > 60
        ? `Продолжить с ${formatTime(record.time)}`
        : ''
    if (label) $('span', watch).textContent = label
  })
}

function joinNodes(nodes, separator = ', ') {
  const out = []
  nodes.forEach((node, index) => {
    if (index) out.push(separator)
    out.push(node)
  })
  return out
}

// Voice-over, season, episode: labelled rows at the top of the stage. The site keeps the voice-over block
// outside #player; it is moved in, so the stage is one box. Long voice-over lists fold to two rows; a long
// list of episodes scrolls inside its two rows, with the current episode kept in view.
function setupWatchZone() {
  const stage = stageNode()
  const block = $('.b-translators__block')
  if (stage && block && block.parentElement !== stage) stage.prepend(block)

  const list = $('#translators-list')
  if (list) {
    const fold = () => {
      const chips = $$('.b-translator__item', list)
      const rows = new Set(chips.map(chip => chip.offsetTop)).size
      if (rows <= 2 || $('.cnys-fold', list.parentElement)) return

      list.classList.add('is-folded')
      const toggle = h('button', { class: 'cnys-chip cnys-fold', type: 'button', text: `Все озвучки: ${chips.length}` })
      toggle.addEventListener('click', () => {
        const folded = list.classList.toggle('is-folded')
        toggle.textContent = folded ? `Все озвучки: ${chips.length}` : 'Свернуть'
      })
      list.after(toggle)
    }
    // Measured at once, so the list is folded before the first paint, and again when the fonts are in:
    // they change chip widths a little.
    fold()
    document.fonts.ready.then(fold)
  }
}

// The current episode stays inside the two visible lines of its list.
function setupEpisodes() {
  const tabs = $('#simple-episodes-tabs')
  if (!tabs) return
  const reveal = () => {
    const active = $('.b-simple_episode__item.active', tabs)
    const list = active?.closest('.b-simple_episodes__list')
    if (!list || list.scrollHeight <= list.clientHeight + 1) return
    list.scrollTop = active.offsetTop - (list.clientHeight - active.offsetHeight) / 2
  }
  reveal()
  // The site redraws the lists when the voice-over or the season changes, and marks the episode on a click.
  let queued = false
  new MutationObserver(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      reveal()
    })
  }).observe(tabs, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })
}

function setupRelated() {
  const holder = $('.b-sidelist__holder')
  const heading = holder?.previousElementSibling
  if (heading?.classList.contains('b-sidetitle')) heading.textContent = 'Похожее'

  const schedule = $('.b-post__schedule .b-sidetitle')
  if (schedule) schedule.textContent = 'График выхода серий'
}

// Reviews: a readable column, the first five on screen, the rest on demand.
function setupReviews() {
  const list = $('#hd-comments-list')
  if (!list) return

  const heading = $('#addcomment-title')
  const total = text($('#comments-list-button em'))
  if (heading) heading.textContent = total ? `Отзывы: ${total}` : 'Отзывы'

  // The site fills the list after load, so the fold is set up front; the button shows itself (CSS :has)
  // once there are more than five reviews.
  list.classList.add('is-folded')
  const more = h('button', { class: 'cnys-btn cnys-btn--ghost cnys-reviews-more', type: 'button', text: 'Показать все отзывы' })
  more.addEventListener('click', () => {
    list.classList.remove('is-folded')
    more.remove()
  })
  list.after(more)
}

// Position reports from cnys.js (page world) → the extension's history.
function setupHistory() {
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return
    const data = event.data
    if (!data || data.cnys !== 'progress' || !(data.time > 0)) return

    History.put(pagePath(), {
      url: pagePath(),
      title: TITLE.name(),
      poster: TITLE.poster(),
      time: data.time,
      duration: data.duration || 0,
      season: data.season || '',
      episode: data.episode || '',
      translator: data.translator || '',
    })
  })
}

// The page has two stops, and the wheel moves between them: the description and the watch stage.
// One notch down from the description lands on the stage, one notch up on the stage goes back. Below the
// stage — related titles, reviews — the page scrolls freely; coming back up, the last half-window before
// the stage docks on it.
// A description taller than the window has a second stop at its end, so nothing of it is skipped: from
// the top the wheel first shows the end of the description, then the stage. Taller than two windows, it
// scrolls freely until the stage is one window away.
// Docked, the stage is marked with cnys-stage-on: the header is away (shell.js), the room button stands
// in the stage's corner (cnys.css). Only the wheel is taken; the keyboard and the scrollbar stay the
// browser's, and a scroll of theirs that ends near the stage is carried onto it.
function setupStage() {
  const stage = stageNode()
  if (!stage) return
  const root = document.documentElement
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const stageTop = () => Math.round(stage.getBoundingClientRect().top + window.scrollY)
  const go = top => window.scrollTo({ top, behavior: calm.matches ? 'auto' : 'smooth' })

  // An inner list that can still scroll the way the wheel turns keeps the wheel.
  const scrollsInside = (node, delta) => {
    for (let el = node; el && el !== document.body && el.nodeType === 1; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight + 1) continue
      const overflow = getComputedStyle(el).overflowY
      if (overflow !== 'auto' && overflow !== 'scroll') continue
      if (delta > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true
    }
    return false
  }

  // One gesture, one move: a trackpad keeps sending the tail of the swipe long after the page has moved.
  let held = false
  let heldUntil = 0
  let lastWheel = 0

  window.addEventListener(
    'wheel',
    event => {
      if (event.ctrlKey || event.defaultPrevented || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      if (document.fullscreenElement || scrollsInside(event.target, event.deltaY)) return

      const now = performance.now()
      if (held) {
        if (now < heldUntil || now - lastWheel < 150) {
          lastWheel = now
          event.preventDefault()
          return
        }
        held = false
      }
      lastWheel = now

      const top = stageTop()
      const y = window.scrollY
      const view = window.innerHeight
      const down = event.deltaY > 0
      let target = null

      if (down && y < top - 1) {
        // Towards the stage: straight to it when it is within a window, else to the end of the description.
        if (top - y <= view + 1) target = top
        else if (top - y <= 2 * view) target = top - view
      } else if (!down && Math.abs(y - top) <= 1) {
        target = Math.max(0, top - view)
      } else if (!down && y > top && y - top <= view / 2) {
        target = top
      } else if (!down && y > 0 && y < top && y <= view) {
        target = 0
      }
      if (target == null) return

      event.preventDefault()
      held = true
      heldUntil = now + 450
      go(target)
    },
    { passive: false },
  )

  let lastY = window.scrollY
  let direction = 0
  let queued = false
  const mark = () => {
    queued = false
    root.classList.toggle('cnys-stage-on', Math.abs(window.scrollY - stageTop()) <= 1)
  }
  const onScroll = () => {
    const y = window.scrollY
    if (y !== lastY) direction = y > lastY ? 1 : -1
    lastY = y
    if (queued) return
    queued = true
    requestAnimationFrame(mark)
  }
  // The keyboard or the scrollbar stopped a little short of the stage, moving towards it: carry it on.
  const settle = () => {
    const gap = stageTop() - window.scrollY
    const towards = (gap > 0 && direction > 0) || (gap < 0 && direction < 0)
    if (!towards || Math.abs(gap) <= 1 || Math.abs(gap) > 120) return
    direction = 0
    go(stageTop())
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('scrollend', settle, { passive: true })
  window.addEventListener('resize', onScroll, { passive: true })
  mark()
}

// Entry point, kept at the end: the steps read the constants above.
// The first screen and the watch zone are rebuilt while the page is still being parsed, as soon as the
// blocks they read are complete, so the page is painted once and in its final shape. The rest waits for
// the whole page. Every step runs once; the late pass picks up what the early one did not reach.
const titleSteps = new Set()

function titleStep(name, fn) {
  if (titleSteps.has(name) || !isTitlePage()) return
  titleSteps.add(name)
  document.documentElement.classList.add('cnys-title-page')
  run(`title: ${name}`, fn)
}

if (document.documentElement.classList.contains('cnys')) {
  // .b-post__actions (bookmarks) is the last block the first screen reads; a sibling after it means it is whole.
  whenParsed('.b-post__actions ~ *', () => titleStep('первый экран', buildFirstScreen))
  // #player comes after the voice-over block: once its start is parsed, the block can move into it.
  whenParsed('#player.b-player', () => titleStep('зона просмотра', setupWatchZone))

  const finish = () => {
    titleStep('первый экран', buildFirstScreen)
    titleStep('зона просмотра', setupWatchZone)
    titleStep('похожее', setupRelated)
    titleStep('отзывы', setupReviews)
    titleStep('история', setupHistory)
    titleStep('серии', setupEpisodes)
    titleStep('сцена', setupStage)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', finish, { once: true })
  else finish()
}

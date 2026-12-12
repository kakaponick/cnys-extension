// Title page (film, series): first screen with the poster, the facts and the actions; watch zone; reviews.

const TITLE = {
  name: () => text($('.b-post__title h1')),
  poster: () => $('.b-sidecover img')?.getAttribute('src') || '',
  playerZone: () => $('.b-translators__block') || $('#player'),
}

// Where the page stops for watching: the watch zone right under the header. When the choice rows and the
// video together are taller than the window, the page goes further, until the bottom of the video is in
// view — the rows above it give way, the video never does.
function watchScrollTop() {
  const zone = TITLE.playerZone()
  if (!zone) return null

  const line = ($('#top-nav')?.getBoundingClientRect().height || 56) + 12
  const zoneTop = zone.getBoundingClientRect().top
  const video = ($('#cdnplayer-container') || $('#ownplayer') || zone).getBoundingClientRect()
  const overflow = line + (video.bottom - zoneTop) + 12 - window.innerHeight
  const rows = video.top - zoneTop
  return window.scrollY + zoneTop - line + Math.max(0, Math.min(overflow, rows))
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

// Voice-over, season, episode: labelled rows above the player. Long voice-over lists fold to two rows.
function setupWatchZone() {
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

// Sections of the page, in the header. Once the title has scrolled away, the site menu gives its place to
// the name of the title and its sections — «Описание», «Плеер», … — so every part of a long page is one
// click away and the current one is marked. Back at the top the menu returns.
// The watch zone also docks: a scroll that ends a little short of it is carried on, so the choice rows and
// the whole video stand in the window. Only a scroll moving towards the zone is carried — one that leaves
// it is left alone, so the page never holds the viewer. (CSS scroll snap was tried first: with a mouse
// wheel its «proximity» mode would not let go of the zone.)
function setupSections() {
  const nav = $('#top-nav nav.b-topnav')
  const menu = $('#topnav-menu')
  const heading = $('.b-post__title')
  if (!nav || !menu || !heading) return

  const related = $('.b-sidelist__holder')?.previousElementSibling
  const sections = [
    { label: 'Описание', node: $('.cnys-title') || heading, top: true },
    { label: 'Плеер', node: TITLE.playerZone(), dock: true },
    { label: 'График', node: $('.b-post__schedule') },
    { label: 'Похожее', node: related?.classList.contains('b-sidetitle') ? related : null },
    { label: 'Отзывы', node: $('#addcomment-title') },
  ].filter(section => section.node)
  if (sections.length < 2) return

  for (const section of sections) {
    section.link = h('button', {
      class: 'cnys-sections__link',
      type: 'button',
      text: section.label,
      onclick: () => {
        if (section.top) window.scrollTo({ top: 0, behavior: 'smooth' })
        else if (section.dock) scrollToPlayer()
        else section.node.scrollIntoView({ behavior: 'smooth', block: 'start' })
      },
    })
  }

  menu.after(
    h('div', { class: 'cnys-sections' }, [
      h('span', { class: 'cnys-sections__title', text: TITLE.name() }),
      ...sections.map(section => section.link),
    ]),
  )

  const root = document.documentElement
  const headerHeight = nav.getBoundingClientRect().height || 56
  let shown = false
  let queued = false

  const update = () => {
    queued = false
    const show = heading.getBoundingClientRect().bottom < headerHeight
    if (show !== shown) {
      shown = show
      root.classList.toggle('cnys-sections-on', show)
      root.classList.toggle('cnys-sections-off', !show)
    }

    // The current section is the last one whose top has passed the upper third of the window.
    const line = headerHeight + (window.innerHeight - headerHeight) / 3
    let current = sections[0]
    for (const section of sections) {
      if (section.node.getBoundingClientRect().top <= line) current = section
    }
    for (const section of sections) section.link.classList.toggle('is-current', section === current)
  }

  const dockReach = 120
  let lastY = window.scrollY
  let direction = 0

  const settle = () => {
    const stop = watchScrollTop()
    if (stop == null) return
    const gap = stop - window.scrollY
    const towards = (gap > 0 && direction > 0) || (gap < 0 && direction < 0)
    if (!towards || Math.abs(gap) < 1 || Math.abs(gap) > dockReach) return
    direction = 0
    scrollToPlayer()
  }

  const schedule = () => {
    const y = window.scrollY
    if (y !== lastY) direction = y > lastY ? 1 : -1
    lastY = y
    if (queued) return
    queued = true
    requestAnimationFrame(update)
  }
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('scrollend', settle, { passive: true })
  window.addEventListener('resize', schedule, { passive: true })
  update()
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
  whenParsed('.b-translators__block ~ *', () => titleStep('зона просмотра', setupWatchZone))

  const finish = () => {
    titleStep('первый экран', buildFirstScreen)
    titleStep('зона просмотра', setupWatchZone)
    titleStep('похожее', setupRelated)
    titleStep('отзывы', setupReviews)
    titleStep('история', setupHistory)
    titleStep('разделы', setupSections)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', finish, { once: true })
  else finish()
}

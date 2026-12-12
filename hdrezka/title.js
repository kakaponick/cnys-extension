// Title page (film, series): first screen with the poster, the facts and the actions; watch zone; reviews.

const TITLE = {
  name: () => text($('.b-post__title h1')),
  poster: () => $('.b-sidecover img')?.getAttribute('src') || '',
  playerZone: () => $('.b-translators__block') || $('#player'),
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
    TITLE.playerZone()?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    window.postMessage({ cnys: 'play' }, location.origin)
  })

  const together = h('button', {
    class: 'cnys-btn cnys-btn--ghost cnys-title__together',
    type: 'button',
    hidden: '',
    html: `${ICON.together}<span>Смотреть вместе</span>`,
  })
  together.addEventListener('click', () => {
    TITLE.playerZone()?.scrollIntoView({ behavior: 'smooth', block: 'start' })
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
  if (!reveal()) {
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
    // Fonts change chip widths; measure after they are in.
    document.fonts.ready.then(fold)
  }

  const sideTitle = $('.b-post__schedule .b-sidetitle')
  if (sideTitle) sideTitle.textContent = 'График выхода серий'
}

function setupRelated() {
  const holder = $('.b-sidelist__holder')
  const heading = holder?.previousElementSibling
  if (heading?.classList.contains('b-sidetitle')) heading.textContent = 'Похожее'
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

run('title', () => {
  if (!isTitlePage()) return
  document.documentElement.classList.add('cnys-title-page')

  run('title: первый экран', buildFirstScreen)
  run('title: зона просмотра', setupWatchZone)
  run('title: похожее', setupRelated)
  run('title: отзывы', setupReviews)
  run('title: история', setupHistory)
})

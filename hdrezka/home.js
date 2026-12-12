// Home page: «Продолжить просмотр», the hero for an empty history, the row of new titles, the updates panel.

run('home', () => {
  if (!isHome()) {
    $(`#${FIRST_SCREEN_ID}`)?.remove()
    return
  }
  document.documentElement.classList.add('cnys-home')
  // The site has no <main>; the catalogue is the page's main content.
  $('.b-content__inline_inner_main')?.setAttribute('role', 'main')

  // early.js rebuilds the heading of the new titles while the page is parsed; this is the late fallback.
  if (!$('.cnys-row-filters')) run('home: новинки', setupNewest)
  run('home: ряд новинок', setupSlider)
  run('home: обновления', setupUpdates)
  setupFirstScreen().catch(error => console.warn('[CNYS] home: первый экран', error))
})

// The row of new titles scrolls natively (home.css). The site's carousel wraps around through copies of
// the last window put before the list and of the first window put after it; the copies are hidden, and
// the arrows scroll the list by one window instead of moving it by its margin.
function setupSlider() {
  const list = $('#newest-slider-content')
  if (!list) return

  const arrows = [
    [$('.b-newest_slider .cntrl.prev'), -1],
    [$('.b-newest_slider .cntrl.next'), 1],
  ]

  // The arrows are spans of the site: they are made reachable and pressable from the keyboard.
  for (const [arrow, direction] of arrows) {
    if (!arrow) continue
    arrow.tabIndex = 0
    arrow.setAttribute('role', 'button')
    arrow.setAttribute('aria-label', direction < 0 ? 'Назад' : 'Вперёд')
    arrow.addEventListener('keydown', pressOnKey)
  }

  const tidy = () => {
    const items = [...list.children]
    const ids = items.map(item => item.dataset.id)
    const extra = items.length - new Set(ids).size
    const half = extra / 2
    // [copy of the last window][the titles][copy of the first window]
    const framed =
      extra > 0 &&
      Number.isInteger(half) &&
      ids.slice(0, half).join() === ids.slice(-2 * half, -half).join() &&
      ids.slice(-half).join() === ids.slice(half, 2 * half).join()
    const seen = new Set()
    items.forEach((item, index) => {
      const copy = framed ? index < half || index >= items.length - half : seen.has(ids[index])
      seen.add(ids[index])
      item.classList.toggle('cnys-clone', copy)
    })
    // In this row the site breaks the status in two lines («1 сезон<br>8 серия»); on the card it is one
    // line, as in the catalogue below: «1 сезон, 8 серия», «Завершен (все серии)».
    for (const line of $$('.info br', list)) {
      line.replaceWith(/^\s*\(/.test(line.nextSibling?.textContent || '') ? ' ' : ', ')
    }
  }

  const mark = () => {
    const end = list.scrollWidth - list.clientWidth
    for (const [arrow, direction] of arrows) {
      const off = direction < 0 ? list.scrollLeft < 2 : list.scrollLeft > end - 2
      arrow?.classList.toggle('is-off', off)
      arrow?.setAttribute('aria-disabled', String(off))
    }
  }

  for (const [arrow, direction] of arrows) {
    arrow?.addEventListener(
      'click',
      event => {
        event.preventDefault()
        event.stopImmediatePropagation()
        const gap = parseFloat(getComputedStyle(list).columnGap) || 0
        list.scrollBy({ left: direction * (list.clientWidth + gap), behavior: 'smooth' })
      },
      true,
    )
  }

  // The filter chips replace the titles; the row starts over.
  let first = list.firstElementChild
  new MutationObserver(() => {
    tidy()
    if (list.firstElementChild !== first && !list.firstElementChild?.classList.contains('cnys-clone')) list.scrollLeft = 0
    first = list.firstElementChild
    mark()
  }).observe(list, { childList: true })
  list.addEventListener('scroll', mark, { passive: true })
  window.addEventListener('resize', mark)

  tidy()
  mark()
}

function setupUpdates() {
  const panel = $('.b-content__inline_sidebar')
  if (!panel) return

  const heading = $('.b-content__htitle', panel)
  if (heading) {
    heading.textContent = 'Обновления сериалов'
    heading.setAttribute('role', 'heading')
    heading.setAttribute('aria-level', '2')
  }

  // «(1 сезон)», «(AniBaza)», «(12 декабря 2026)»: the brackets go, the place in the row says what it is.
  const bare = node => (node.textContent = text(node).replace(/^\(|\)$/g, ''))
  $$('.season, .cell-2 > i', panel).forEach(bare)
  for (const date of $$('.b-seriesupdate__block_date small', panel)) {
    bare(date)
    date.textContent = date.textContent.replace(/\s+\d{4}$/, '')
  }
  // A folded day names its date in its own text («10 декабря 2026»); every day reads without the year.
  for (const date of $$('.b-seriesupdate__block_date', panel)) {
    const first = date.firstChild
    if (first?.nodeType === Node.TEXT_NODE) first.textContent = first.textContent.replace(/\s+\d{4}(\s*)$/, '$1')
  }

  // Folded days open on a click of the site's divs; they are made reachable and pressable from the keyboard.
  for (const date of $$('.b-seriesupdate__block_date.collapsible', panel)) {
    const block = date.parentElement
    // The day's episodes follow its date.
    const list = date.nextElementSibling?.matches('.b-seriesupdate__block_list') ? date.nextElementSibling : null
    date.tabIndex = 0
    date.setAttribute('role', 'button')
    date.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      // As a pointer on «развернуть»: the click reaches the site's handler whether it listens there or on the day.
      const target = $('.act', date) || date
      target.click()
    })
    if (!list) continue
    const expanded = () => date.setAttribute('aria-expanded', String(getComputedStyle(list).display !== 'none'))
    expanded()
    new MutationObserver(expanded).observe(block, { attributes: true, subtree: true, attributeFilter: ['class', 'style'] })
  }
  // Titles are cut to one line; the full one stays a hover away.
  for (const link of $$('.b-seriesupdate__block_list_link', panel)) link.title = text(link)
}

const CONTINUE_KEY = 'cnys-continue'
const CONTINUE_TTL = 10 * 60 * 1000

// The first screen takes the slot early.js reserved before the first paint (or the place above the row of
// new titles when there is none) and remembers its kind for the next visit.
function placeFirstScreen(node, kind) {
  const slot = $(`#${FIRST_SCREEN_ID}`)
  if (node) {
    node.id = FIRST_SCREEN_ID
    if (slot) slot.replaceWith(node)
    else $('.b-newest_slider_wrapper')?.before(node)
  } else {
    slot?.remove()
  }
  try {
    localStorage.setItem(FIRST_SCREEN_KEY, kind)
  } catch {}
}

// Titles to resume. Signed-in users: the site's own history page. Guests: what the extension recorded.
// The extension's record adds the position inside the episode, which the site's page does not have.
async function setupFirstScreen() {
  if (!$('.b-newest_slider_wrapper')) return

  const own = await History.all()
  const showRow = items => placeFirstScreen(continueRow(withProgress(items, own)), 'row')

  let items = []
  if (isSignedIn()) {
    // The history page is 600+ KB, so the last answer is shown at once and refreshed behind it.
    const cached = await Store.get(CONTINUE_KEY)
    items = cached?.items || []
    if (items.length) showRow(items)

    if (!cached || Date.now() - cached.at > CONTINUE_TTL) {
      const fresh = await siteHistory().catch(() => null)
      if (fresh) {
        Store.set(CONTINUE_KEY, { at: Date.now(), items: fresh })
        if (fresh.length && JSON.stringify(fresh) !== JSON.stringify(items)) showRow(fresh)
        items = fresh
      }
    }
  } else {
    Store.remove(CONTINUE_KEY)
  }

  if (!items.length) {
    items = ownItems(own)
    if (items.length) showRow(items)
  }
  if (items.length) return

  const hero = await heroBlock()
  placeFirstScreen(hero, hero ? 'hero' : 'none')
}

function ownItems(own) {
  return Object.entries(own)
    .map(([path, entry]) => ({ path, ...entry }))
    .filter(entry => entry.title)
    .sort((a, b) => b.at - a.at)
    .slice(0, 20)
    .map(entry => ({
      url: entry.url || entry.path,
      path: entry.path,
      title: entry.title,
      poster: entry.poster,
      info: [entry.season && `${entry.season} сезон`, entry.episode && `${entry.episode} серия`, entry.translator]
        .filter(Boolean)
        .join(' · '),
    }))
}

function withProgress(items, own) {
  return items.map(item => {
    const record = own[item.path]
    const progress = record?.duration ? Math.min(1, record.time / record.duration) : 0
    return { ...item, progress, time: record?.time || 0, duration: record?.duration || 0 }
  })
}

// null when the page could not be read, so a failed request does not wipe the row.
async function siteHistory() {
  const response = await fetch('/continue/', { credentials: 'same-origin' })
  if (!response.ok) return null
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html')

  return $$('.b-videosaves__list_item', doc)
    .map(row => {
      const link = $('.td.title > a', row)
      if (!link) return null
      const info = $('.td.info', row)
      const fresh = $('.new-episode:not(.own)', info || row)
      const infoText = text(info?.firstChild?.nodeType === Node.TEXT_NODE ? info.firstChild : info)
      const url = new URL(link.getAttribute('href'), location.origin)
      return {
        url: url.pathname,
        path: url.pathname,
        title: text(link),
        poster: link.dataset.cover_url || '',
        info: infoText.replace(/\s*\(([^()]+(\([^()]*\))?)\)\s*$/, ' · $1').replace(/(\d+ сезон) (\d+ серия)/, '$1, $2'),
        fresh: fresh ? text(fresh) : '',
      }
    })
    .filter(Boolean)
    .slice(0, 20)
}

// «осталось 1 ч 36 мин»: what an evening is planned by, in the units a viewer thinks in.
function timeLeft(seconds) {
  const minutes = Math.round(seconds / 60)
  if (minutes < 1) return 'меньше минуты'
  const parts = [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} ч`, minutes % 60 && `${minutes % 60} мин`]
  return `осталось ${parts.filter(Boolean).join(' ')}`
}

function continueRow(items) {
  const cards = items.map(item =>
    h('a', { class: 'cnys-resume', href: item.url }, [
      h('span', { class: 'cnys-resume__poster' }, [
        item.poster ? h('img', { src: item.poster, alt: '', loading: 'lazy' }) : null,
        h('span', { class: 'cnys-resume__play', html: ICON.play }),
      ]),
      h('span', { class: 'cnys-resume__body' }, [
        h('span', { class: 'cnys-resume__title', text: item.title }),
        item.info ? h('span', { class: 'cnys-resume__info', text: item.info }) : null,
        item.fresh ? h('span', { class: 'cnys-resume__fresh', text: item.fresh }) : null,
        item.progress
          ? h('span', { class: 'cnys-resume__when' }, [
              h('span', { text: formatTime(item.time) }),
              h('span', { text: timeLeft(item.duration - item.time) }),
            ])
          : null,
        item.progress
          ? h('span', { class: 'cnys-resume__progress' }, [
              h('i', { style: `width: ${Math.round(item.progress * 100)}%` }),
            ])
          : null,
      ]),
    ]),
  )

  const track = h('div', { class: 'cnys-row__track' }, cards)
  const step = direction => () => track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: 'smooth' })
  const signedIn = isSignedIn()
  const back = h('button', { class: 'cnys-arrow', type: 'button', title: 'Назад', html: ICON.left, onclick: step(-1) })
  const fwd = h('button', { class: 'cnys-arrow', type: 'button', title: 'Вперёд', html: ICON.right, onclick: step(1) })

  // An arrow with nowhere to go is off. The track is observed rather than the window, so this also
  // runs once the row is put in the page and laid out.
  const mark = () => {
    back.disabled = track.scrollLeft < 2
    fwd.disabled = track.scrollLeft > track.scrollWidth - track.clientWidth - 2
  }
  track.addEventListener('scroll', mark, { passive: true })
  new ResizeObserver(mark).observe(track)

  return h('section', { class: 'cnys-row cnys-continue b-wrapper' }, [
    h('div', { class: 'cnys-row__head' }, [
      h('h2', { class: 'cnys-row-title', text: 'Продолжить просмотр' }),
      signedIn ? h('a', { class: 'cnys-row__more', href: '/continue/', text: 'Вся история' }) : null,
      h('div', { class: 'cnys-row__arrows' }, [back, fwd]),
    ]),
    track,
  ])
}

// Hero for a visitor with no history: the first new title, with facts from the quick-content endpoint
// and the large poster from the title page.
async function heroBlock() {
  const first = $('#newest-slider-content .b-content__inline_item[data-id]')
  const link = first && $('.b-content__inline_item-link a', first)
  if (!link) return null

  const id = first.dataset.id
  const href = link.getAttribute('href')
  const [facts, poster] = await Promise.all([QuickContent.get(id), largePoster(id, href)])
  if (!poster) return null

  const rating = parseFloat(facts.rating)
  const meta = text($('.misc', first))

  return h('section', { class: 'cnys-hero b-wrapper' }, [
    h('div', { class: 'cnys-hero__inner', style: `--poster: url("${poster}")` }, [
      h('div', { class: 'cnys-hero__text' }, [
        h('h2', { class: 'cnys-hero__title', text: text(link) }),
        h('p', { class: 'cnys-hero__meta' }, [
          !(rating > 0)
            ? null
            : h('span', { class: 'cnys-rate', 'data-tone': rateTone(rating) }, [h('b', { text: rating.toFixed(1) })]),
          h('span', { text: meta }),
        ]),
        facts.description ? h('p', { class: 'cnys-hero__about', text: facts.description }) : null,
        h('div', { class: 'cnys-hero__actions' }, [
          h('a', { class: 'cnys-btn cnys-btn--primary', href, html: `${ICON.play}<span>Смотреть</span>` }),
          h('a', { class: 'cnys-btn cnys-btn--ghost', href: `${href}#cnys`, html: `${ICON.together}<span>Смотреть вместе</span>` }),
        ]),
      ]),
      h('a', { class: 'cnys-hero__poster', href }, [h('img', { src: poster, alt: '' })]),
    ]),
  ])
}

async function largePoster(id, href) {
  const key = `cnys-poster-${id}`
  const cached = sessionStorage.getItem(key)
  if (cached) return cached

  try {
    const response = await fetch(href, { credentials: 'same-origin' })
    if (!response.ok) return ''
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html')
    const poster = $('.b-sidecover > a', doc)?.getAttribute('href') || $('.b-sidecover img', doc)?.getAttribute('src') || ''
    if (poster) sessionStorage.setItem(key, poster)
    return poster
  } catch {
    return ''
  }
}

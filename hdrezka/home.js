// Home page: «Продолжить просмотр», the hero for an empty history, the row of new titles, the updates panel.

run('home', () => {
  if (!isHome()) return
  document.documentElement.classList.add('cnys-home')

  run('home: новинки', setupNewest)
  run('home: обновления', setupUpdates)
  setupFirstScreen().catch(error => console.warn('[CNYS] home: первый экран', error))
})

// «Новые фильмы, сериалы, мультфильмы и аниме (отобразить все новинки)» → a heading and filter chips.
// The spans stay where they are, so the site's click handlers keep working.
function setupNewest() {
  const title = $('.b-newest_slider__title')
  if (!title) return

  const all = $('.show-all span[data-id]', title)
  const filters = $$(':scope > span[data-id]', title)
  if (!all || !filters.length) return

  const labels = { 1: 'Фильмы', 2: 'Сериалы', 3: 'Мультфильмы', 82: 'Аниме' }
  const chips = h('div', { class: 'cnys-row-filters' })
  all.textContent = 'Все'
  chips.append(all)
  for (const span of filters) {
    span.textContent = labels[span.dataset.id] || span.textContent
    chips.append(span)
  }

  title.textContent = ''
  title.append(h('h2', { class: 'cnys-row-title', text: 'Новинки' }), chips)

  const mark = () => {
    const active = $$('span[data-id]', chips).some(span => span.classList.contains('active'))
    all.classList.toggle('cnys-active', !active)
  }
  mark()
  new MutationObserver(mark).observe(chips, { attributes: true, subtree: true, attributeFilter: ['class'] })
}

function setupUpdates() {
  const panel = $('.b-content__inline_sidebar')
  if (!panel) return

  const heading = $('.b-content__htitle', panel)
  if (heading) heading.textContent = 'Обновления сериалов'
}

async function setupFirstScreen() {
  const slider = $('.b-newest_slider_wrapper')
  if (!slider) return

  const items = await continueItems()
  if (items.length) {
    slider.before(continueRow(items))
    return
  }

  const hero = await heroBlock()
  if (hero) slider.before(hero)
}

// Titles to resume. Signed-in users: the site's own history page. Guests: what the extension recorded.
// The extension's record adds the position inside the episode, which the site's page does not have.
async function continueItems() {
  const own = await History.all()
  const signedIn = isSignedIn()

  let items = []
  if (signedIn) items = await siteHistory().catch(() => [])
  if (!items.length) {
    items = Object.entries(own)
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

  return items.map(item => {
    const record = own[item.path]
    const progress = record?.duration ? Math.min(1, record.time / record.duration) : 0
    return { ...item, progress, time: record?.time || 0 }
  })
}

async function siteHistory() {
  const cacheKey = 'cnys-continue'
  const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null')
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.items

  const response = await fetch('/continue/', { credentials: 'same-origin' })
  if (!response.ok) return []
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html')

  const items = $$('.b-videosaves__list_item', doc)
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

  try {
    sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), items }))
  } catch {}
  return items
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
          ? h('span', { class: 'cnys-resume__progress', title: `Остановлено на ${formatTime(item.time)}` }, [
              h('i', { style: `width: ${Math.round(item.progress * 100)}%` }),
            ])
          : null,
      ]),
    ]),
  )

  const track = h('div', { class: 'cnys-row__track' }, cards)
  const step = direction => () => track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: 'smooth' })
  const signedIn = isSignedIn()

  return h('section', { class: 'cnys-row cnys-continue b-wrapper' }, [
    h('div', { class: 'cnys-row__head' }, [
      h('h2', { class: 'cnys-row-title', text: 'Продолжить просмотр' }),
      signedIn ? h('a', { class: 'cnys-row__more', href: '/continue/', text: 'Вся история' }) : null,
      h('div', { class: 'cnys-row__arrows' }, [
        h('button', { class: 'cnys-arrow', type: 'button', title: 'Назад', html: ICON.left, onclick: step(-1) }),
        h('button', { class: 'cnys-arrow', type: 'button', title: 'Вперёд', html: ICON.right, onclick: step(1) }),
      ]),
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
          Number.isNaN(rating)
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

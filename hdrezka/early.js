// Runs at document_start, before the page paints.
// Marks the document so the extension's rules outrank the site's, and keeps the site in its night theme:
// the extension ships one dark theme and builds on the site's night styles.

// Sign-in, registration and payment pages have a layout of their own and stay as the site made them.
const STANDALONE = /^\/(login|register|lostpassword|payments|premium)(\/|$)/
const NIGHT = 'b-theme__template__night'
const FIRST_SCREEN_ID = 'cnys-first'
// 'row' | 'hero' | 'none' — what home.js showed on the last visit.
const FIRST_SCREEN_KEY = 'cnys-first-screen'
// The watch history page (account.js) builds its shelf from the extension's records. Asked for here, they
// are in before the page is parsed, and the shelf comes with the rows in one frame instead of the next.
const HISTORY_PAGE = /^\/continue\//
const HISTORY_RECORDS = HISTORY_PAGE.test(location.pathname) ? History.all() : null
// The address of a title page: «…/12345-slug.html» (read here and by morph.js).
const TITLE_URL = /\/\d+-[^/]+\.html$/

function keepNight(body) {
  body.classList.add(NIGHT)
  // The site's own script may toggle the class later (theme switcher, cookie sync).
  new MutationObserver(() => {
    if (!body.classList.contains(NIGHT)) body.classList.add(NIGHT)
  }).observe(body, { attributes: true, attributeFilter: ['class'] })
}

if (!STANDALONE.test(location.pathname)) {
  // cnys-loading lasts while the page is being parsed: rules under it hold the place of blocks that the
  // parser has not reached yet.
  document.documentElement.classList.add('cnys', 'cnys-loading')
  // The catalogue takes the whole window; a title or a text page (their addresses end in .html) keeps
  // a column that is comfortable to read. Decided by the address, so the width is right at first paint.
  if (!/\.html$/.test(location.pathname)) document.documentElement.classList.add('cnys-wide')
  // A title's address («…/12345-slug.html»): title.css keeps its first screen out of sight until title.js
  // has built it.
  else if (TITLE_URL.test(location.pathname)) document.documentElement.classList.add('cnys-title-url')
  // The watch history keeps its heading out of sight until account.js has put it in its place and words.
  if (HISTORY_PAGE.test(location.pathname)) document.documentElement.classList.add('cnys-history-page')
  const loaded = () => document.documentElement.classList.remove('cnys-loading')
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loaded, { once: true })
  else loaded()

  // The fonts are not preloaded from here: a <link rel=preload> put in by a content script is fetched for
  // the extension's world, while the @font-face of tokens.css asks for the page's, so Chrome threw the
  // preload away ("cross-world extension resource mismatch") and the file came down twice.

  if (document.body) {
    keepNight(document.body)
  } else {
    const waitBody = new MutationObserver(() => {
      if (!document.body) return
      waitBody.disconnect()
      keepNight(document.body)
    })
    waitBody.observe(document.documentElement, { childList: true })
  }

  // Home page. home.js fills the first screen («Продолжить просмотр» or the hero) once the page is parsed
  // and the history is read. Its place is taken here, before the first paint, at the size it will have,
  // so the rows below do not jump. The kind shown last time is the best guess for this time.
  whenParsed('.b-newest_slider_wrapper', slider => {
    const kind = firstScreenKind()
    if (kind !== 'none') slider.before(firstScreenSlot(kind))
  })

  // The heading of the row of new titles is rebuilt as soon as it is parsed in full (its next sibling exists).
  whenParsed('.b-newest_slider__title ~ *', () => setupNewest())

  // The «Отображать» kinds of a catalogue are put in reading order once their list is parsed in full.
  whenParsed('.b-content__main_filters ~ *', orderFilterTypes, orderFilterTypes)
}

// «Новые фильмы, сериалы, мультфильмы и аниме (отобразить все новинки)» → a heading and filter chips.
// The spans stay the site's own nodes, so its click handlers keep working.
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

  // The site's chips are spans: they are made reachable and pressable from the keyboard.
  const spans = $$('span[data-id]', chips)
  for (const span of spans) {
    span.tabIndex = 0
    span.setAttribute('role', 'button')
    span.addEventListener('keydown', pressOnKey)
  }

  const mark = () => {
    const active = spans.some(span => span.classList.contains('active'))
    all.classList.toggle('cnys-active', !active)
    for (const span of spans) {
      const pressed = span.classList.contains('active') || span.classList.contains('cnys-active')
      span.setAttribute('aria-pressed', String(pressed))
    }
  }
  mark()
  new MutationObserver(mark).observe(chips, { attributes: true, subtree: true, attributeFilter: ['class'] })
}

// Enter and Space press a control the site made of a span or a div, as they press a button.
function pressOnKey(event) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  event.currentTarget.click()
}

// «Отображать: Аниме Мультфильмы … Все»: the site writes the kinds backwards and floats them right. Put in
// reading order, they lay out left to right without reversing the row, and Tab follows what the eye reads.
function orderFilterTypes() {
  for (const box of $$('.b-content__filters_types:not([data-cnys-ordered])')) {
    for (const child of [...box.children].reverse()) box.append(child)
    box.dataset.cnysOrdered = ''
  }
}

function firstScreenKind() {
  try {
    return localStorage.getItem(FIRST_SCREEN_KEY) || 'row'
  } catch {
    return 'row'
  }
}

function firstScreenSlot(kind) {
  if (kind === 'hero') {
    return h('section', { id: FIRST_SCREEN_ID, class: 'cnys-hero b-wrapper' }, [
      h('div', { class: 'cnys-hero__inner is-ghost' }),
    ])
  }
  return h('section', { id: FIRST_SCREEN_ID, class: 'cnys-row cnys-continue b-wrapper' }, [
    h('div', { class: 'cnys-row__head' }, [h('h2', { class: 'cnys-row-title', text: 'Продолжить просмотр' })]),
    h(
      'div',
      { class: 'cnys-row__track is-ghost' },
      Array.from({ length: 8 }, () => h('div', { class: 'cnys-resume is-ghost' })),
    ),
  ])
}

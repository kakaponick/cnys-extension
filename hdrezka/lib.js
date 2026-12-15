// Shared helpers for the content scripts. All content scripts of the extension run in one isolated world,
// so these top-level names are visible to the files listed after this one in manifest.json.

const $ = (selector, root = document) => root.querySelector(selector)
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]

// Anchors the site must provide for a module to run. A module that misses one stays off
// and the page keeps the site's own markup.
function need(module, selectors) {
  const found = {}
  for (const [name, selector] of Object.entries(selectors)) {
    const node = $(selector)
    if (!node) {
      console.info(`[CNYS] ${module}: «${selector}» не найден, блок выключен`)
      return null
    }
    found[name] = node
  }
  return found
}

// How far from the top of the window the header ends when it is shown: its gap above and its height
// (--header-room). The header floats and may be away while this is asked, so its box is not measured.
function headerRoom() {
  const bar = $('#top-nav')
  if (!bar) return 0
  return bar.offsetHeight + (parseFloat(getComputedStyle(bar).top) || 0)
}

function run(module, fn) {
  try {
    fn()
  } catch (error) {
    console.warn(`[CNYS] ${module}:`, error)
  }
}

// Runs fn with the node as soon as the parser has produced it. Called at document_start this is before
// the first paint, so the page never shows the state before the change. miss() runs when the page
// finished parsing without the node.
const parsedWaiters = []
let parsedObserver = null

function checkParsed() {
  for (const waiter of [...parsedWaiters]) {
    const node = document.querySelector(waiter.selector)
    if (!node) continue
    parsedWaiters.splice(parsedWaiters.indexOf(waiter), 1)
    run(`whenParsed ${waiter.selector}`, () => waiter.fn(node))
  }
  if (!parsedWaiters.length) parsedObserver?.disconnect()
}

function whenParsed(selector, fn, miss) {
  const node = document.querySelector(selector)
  if (node) return fn(node)
  if (document.readyState !== 'loading') return miss?.()

  parsedWaiters.push({ selector, fn, miss })
  if (parsedObserver) return
  parsedObserver = new MutationObserver(checkParsed)
  parsedObserver.observe(document.documentElement, { childList: true, subtree: true })
  document.addEventListener(
    'DOMContentLoaded',
    () => {
      checkParsed()
      parsedObserver.disconnect()
      for (const waiter of parsedWaiters.splice(0)) run(`whenParsed ${waiter.selector}`, () => waiter.miss?.())
    },
    { once: true },
  )
}

function h(tag, props = {}, children = []) {
  const node = document.createElement(tag)
  // An image is told it may wait before it is told its address: given src first, Chrome may start the
  // fetch at once whatever loading says after (the history's 750 posters all came down on every visit).
  if (props.loading) node.setAttribute('loading', props.loading)
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false || key === 'loading') continue
    if (key === 'class') node.className = value
    else if (key === 'text') node.textContent = value
    else if (key === 'html') node.innerHTML = value
    else if (key === 'dataset') Object.assign(node.dataset, value)
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value)
  }
  for (const child of [].concat(children)) {
    if (child == null || child === false) continue
    node.append(child)
  }
  return node
}

const svg = (body, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

const ICON = {
  play: svg('<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>'),
  together: svg('<circle cx="9" cy="8" r="3.25"/><path d="M2.75 19.5c.6-3.4 3.1-5.25 6.25-5.25s5.65 1.85 6.25 5.25"/><circle cx="17.25" cy="9" r="2.5"/><path d="M17.5 14.3c2.1.35 3.4 1.85 3.75 4.2"/>'),
  trailer: svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 9.5h18M8 5l-2 4.5M13 5l-2 4.5M18 5l-2 4.5"/>'),
  bookmark: svg('<path d="M6.5 4h11v16l-5.5-4-5.5 4z"/>'),
  star: svg('<path d="m12 3.75 2.55 5.3 5.8.8-4.2 4.05 1 5.75L12 16.9l-5.15 2.75 1-5.75-4.2-4.05 5.8-.8z"/>'),
  external: svg('<path d="M8 16 16.5 7.5M9.5 7.5h7v7"/>', 12),
  left: svg('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  right: svg('<path d="M9.5 5.5 16 12l-6.5 6.5"/>'),
  down: svg('<path d="M5.5 9.5 12 16l6.5-6.5"/>', 16),
  link: svg('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  bellOff: svg('<path d="M8.4 5.6A6 6 0 0 1 18 10.5v4l1.5 2.5H17"/><path d="M13 17H4.5L6 14.5v-4c0-.9.2-1.8.6-2.6"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/><path d="m4 4 16 16"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
  history: svg('<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5v4h4"/><path d="M12 7.5V12l3 2"/>'),
  user: svg('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5"/>'),
  settings: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>'),
  logout: svg('<path d="M13.5 4.5h-7v15h7"/><path d="M10.5 12H20M16.5 8.5 20 12l-3.5 3.5"/>'),
}

const text = node => (node?.textContent || '').replace(/\s+/g, ' ').trim()

// Rating → token colour. The same scale is used for the scores of the title page and on cards.
function rateTone(value) {
  const number = parseFloat(String(value).replace(',', '.'))
  if (Number.isNaN(number)) return ''
  return number >= 7 ? 'high' : number >= 5 ? 'mid' : 'low'
}

// The Russian word for a number: plural(3, 'серия', 'серии', 'серий') → «серии».
function plural(n, one, few, many) {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds))
  const hrs = Math.floor(total / 3600)
  const min = Math.floor((total % 3600) / 60)
  const sec = total % 60
  const pad = n => String(n).padStart(2, '0')
  return hrs ? `${hrs}:${pad(min)}:${pad(sec)}` : `${min}:${pad(sec)}`
}

// Watch history kept by the extension: { [pathname]: { title, poster, url, time, duration, season, episode, translator, at } }
const History = {
  key: 'cnys-history',
  async all() {
    try {
      const stored = await chrome.storage.local.get(this.key)
      return stored[this.key] || {}
    } catch {
      return {}
    }
  },
  async get(path) {
    return (await this.all())[path] || null
  },
  async put(path, entry) {
    const all = await this.all()
    all[path] = { ...all[path], ...entry, at: Date.now() }
    const paths = Object.keys(all)
    if (paths.length > 300) {
      paths.sort((a, b) => all[a].at - all[b].at).slice(0, paths.length - 300).forEach(old => delete all[old])
    }
    try {
      await chrome.storage.local.set({ [this.key]: all })
    } catch {}
  },
  async recent(limit = 20) {
    const all = await this.all()
    return Object.entries(all)
      .map(([path, entry]) => ({ path, ...entry }))
      .sort((a, b) => b.at - a.at)
      .slice(0, limit)
  },
}

// Small values kept between visits in the extension's own storage.
const Store = {
  async get(key) {
    try {
      return (await chrome.storage.local.get(key))[key] ?? null
    } catch {
      return null
    }
  },
  async set(key, value) {
    try {
      await chrome.storage.local.set({ [key]: value })
    } catch {}
  },
  async remove(key) {
    try {
      await chrome.storage.local.remove(key)
    } catch {}
  },
}

const pagePath = () => location.pathname
// The site prints the account id into a hidden field; guests get 0 or no field at all.
const isSignedIn = () => Number($('#member_user_id')?.value) > 0
const isTitlePage = () => !!$('.b-post__title') && !!$('.b-post__infotable')
const isHome = () => !!$('.b-newest_slider_wrapper') && !!$('.b-content__inline_items')

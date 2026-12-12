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

function run(module, fn) {
  try {
    fn()
  } catch (error) {
    console.warn(`[CNYS] ${module}:`, error)
  }
}

function h(tag, props = {}, children = []) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue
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
  left: svg('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  right: svg('<path d="M9.5 5.5 16 12l-6.5 6.5"/>'),
  down: svg('<path d="M5.5 9.5 12 16l6.5-6.5"/>', 16),
  link: svg('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
  history: svg('<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5v4h4"/><path d="M12 7.5V12l3 2"/>'),
}

const text = node => (node?.textContent || '').replace(/\s+/g, ' ').trim()

// Rating → token colour. The same scale is used for chips on the title page and on cards.
function rateTone(value) {
  const number = parseFloat(String(value).replace(',', '.'))
  if (Number.isNaN(number)) return ''
  return number >= 7 ? 'high' : number >= 5 ? 'mid' : 'low'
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

const pagePath = () => location.pathname
// The site prints the account id into a hidden field; guests get 0 or no field at all.
const isSignedIn = () => Number($('#member_user_id')?.value) > 0
const isTitlePage = () => !!$('.b-post__title') && !!$('.b-post__infotable')
const isHome = () => !!$('.b-newest_slider_wrapper') && !!$('.b-content__inline_items')

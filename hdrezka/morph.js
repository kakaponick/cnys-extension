// Page-to-page morph: the poster of the pressed card flies into the title page's poster, and the card's
// name into the page's heading; going back, they fly into the card again. Chrome's cross-document view
// transitions do the flight (base.css turns them on); this file names the pair on both pages.
//
// A pair is two elements, one on each page, with one view-transition-name. The leaving page names its
// side in `pageswap`, the arriving one in `pagereveal`, before its first frame. Names live only for the
// transition: two live elements with one name abort it, and every card on a page links somewhere.
//
// The title page builds its first screen while it is still parsed (title.js), after the player in the
// HTML. Its first frame is held until the poster stands in place: a render-blocking
// <link rel="expect" href="#cnys-poster">, added while the body does not exist yet.

const MORPH_POSTER = 'cnys-poster'
const MORPH_NAME = 'cnys-name'
const CARD = '.b-content__inline_item'

// The site path of a title page the URL leads to, or null: same site, «…/12345-slug.html».
function titlePath(url) {
  try {
    const target = new URL(url, location.href)
    return target.origin === location.origin && /\/\d+-[^/]+\.html$/.test(target.pathname) ? target.pathname : null
  } catch {
    return null
  }
}

const onTitlePage = () => !!titlePath(location.href)

function inView(node) {
  const box = node.getBoundingClientRect()
  return box.width > 0 && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth
}

// A name flies as one picture scaled into the other: only one line of text scales cleanly into one line.
// The card's name is a clamped block, so its lines are counted by height.
function oneLine(node) {
  const line = parseFloat(getComputedStyle(node).lineHeight)
  return !line || node.getBoundingClientRect().height < line * 1.5
}

// The card of a title on this page: the one pressed, else the first one in view (not the slider's
// clones, which repeat cards for the endless loop).
let pressedLink = null
addEventListener('pointerdown', event => { pressedLink = event.target.closest?.('a[href]') || null }, true)
addEventListener('keydown', event => {
  if (event.key === 'Enter') pressedLink = event.target.closest?.('a[href]') || null
}, true)

function cardOf(path) {
  const pressed = pressedLink && titlePath(pressedLink.href) === path ? pressedLink.closest(CARD) : null
  if (pressed && inView(pressed)) return pressed
  return [...document.querySelectorAll(`${CARD}:not(.cnys-clone)`)].find(card => {
    const link = card.querySelector('a[href]')
    return link && titlePath(link.href) === path && inView(card)
  }) || null
}

function cardSide(card) {
  const cover = card?.querySelector('.b-content__inline_item-cover')
  const name = card?.querySelector('.b-content__inline_item-link a')
  return { card, poster: cover, name: name && oneLine(name) ? name : null }
}

function titleSide() {
  const poster = document.getElementById(MORPH_POSTER)
  const heading = document.querySelector('.cnys-title .b-post__title h1')
  return { poster: poster && inView(poster) ? poster : null, name: heading && oneLine(heading) ? heading : null }
}

function namePair(side, transition) {
  const named = []
  if (side.poster) named.push([side.poster, MORPH_POSTER])
  if (side.poster && side.name) named.push([side.name, MORPH_NAME])
  for (const [node, name] of named) node.style.viewTransitionName = name
  // A card leaves as a plain poster, without what the pointer that pressed it lit up (cards.css).
  if (side.poster && side.card) side.card.dataset.cnysMorph = ''
  const clear = () => {
    named.forEach(([node]) => node.style.removeProperty('view-transition-name'))
    if (side.card) delete side.card.dataset.cnysMorph
  }
  transition.finished.then(clear, clear)
}

// Leaving. A card pressed for a title names the card. A title page left for a list, or left by Back or
// Forward (which return to a page as it was, maybe to the card of this title), names its poster.
addEventListener('pageswap', event => {
  if (!event.viewTransition) return
  const to = event.activation?.entry?.url
  if (!to) return
  const path = titlePath(to)
  const traverse = event.activation.navigationType === 'traverse'
  if (onTitlePage() && (!path || traverse)) namePair(titleSide(), event.viewTransition)
  else if (path && path !== location.pathname) namePair(cardSide(cardOf(path)), event.viewTransition)
})

// Back and Forward. The site's pages come back loaded anew, not from the back/forward cache, and the
// browser gives a page its scroll only after the first frame: at the reveal it stands at the top, and the
// card in view there is not the one the reader left. So each page notes its scroll as it is left, takes
// the scroll back into its own hands for that history entry, and on the way back stands there before its
// first frame, which waits for the whole page to be parsed (#footer). A page restored from the cache has
// its scroll already and is left alone.
const scrollKey = () => `cnys-scroll:${navigation.currentEntry?.key}`

addEventListener('pageswap', () => {
  try {
    sessionStorage.setItem(scrollKey(), String(Math.round(scrollY)))
    history.scrollRestoration = 'manual'
  } catch {}
})

function savedScroll() {
  try {
    const value = sessionStorage.getItem(scrollKey())
    return value == null ? null : Number(value)
  } catch {
    return null
  }
}

// Back, Forward or a reload (the entry's scroll is the page's own now, for the reload too), loaded anew.
const freshReturn = () =>
  ['traverse', 'reload'].includes(navigation.activation?.navigationType) && document.readyState !== 'complete'

function restoreScroll() {
  const top = savedScroll()
  if (top != null && Math.abs(scrollY - top) > 1) scrollTo({ top, behavior: 'instant' })
}

// Arriving. A page reached by Back or Forward from a title names that title's card, if it shows one; a
// title page otherwise names its poster, a list nothing.
addEventListener('pagereveal', event => {
  const fresh = freshReturn()
  if (fresh) restoreScroll()
  if (!event.viewTransition) return
  const from = navigation.activation?.from?.url
  const fromTitle = from && titlePath(from)
  const traverse = navigation.activation?.navigationType === 'traverse'
  const card = fromTitle && (traverse || !onTitlePage()) ? cardOf(fromTitle) : null
  if (card) {
    // The poster goes back into its card: the shorter flight (base.css).
    event.viewTransition.types?.add('cnys-close')
    namePair(cardSide(card), event.viewTransition)
  } else if (onTitlePage()) namePair(titleSide(), event.viewTransition)
})

// The page may grow after its first frame (rows the extension builds from its storage): the scroll is set
// again once it is whole, unless the reader has moved it meanwhile.
if (freshReturn() && savedScroll() != null) {
  let moved = false
  const move = () => { moved = true }
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, move, { once: true, passive: true })
  addEventListener('load', () => moved || restoreScroll(), { once: true })
}

// Hold the first frame (see the top of the file): of a title page reached from the site until its poster
// is built; of a page reached by Back or Forward with a noted scroll until it is parsed whole.
function holdFirstFrame(id) {
  const expect = document.createElement('link')
  expect.rel = 'expect'
  expect.href = `#${id}`
  expect.setAttribute('blocking', 'render')
  document.documentElement.append(expect)
}

if (!document.body) {
  const from = navigation.activation?.from?.url
  const fromSite = !!from && new URL(from).origin === location.origin
  if (freshReturn() && savedScroll() != null) holdFirstFrame('footer')
  else if (fromSite && onTitlePage()) holdFirstFrame(MORPH_POSTER)
}

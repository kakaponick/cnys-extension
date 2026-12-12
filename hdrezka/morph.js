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

// Arriving. A page reached by Back or Forward from a title names that title's card, if it shows one; a
// title page otherwise names its poster, a list nothing.
// Back and Forward pair only a page restored whole from the back/forward cache. A page loaded anew gets
// its scroll back after its first frame: at the reveal it stands at the top, where a card or a poster
// in view is not the one the reader will see a moment later.
addEventListener('pagereveal', event => {
  if (!event.viewTransition) return
  const from = navigation.activation?.from?.url
  const fromTitle = from && titlePath(from)
  const traverse = navigation.activation?.navigationType === 'traverse'
  if (traverse && document.readyState !== 'complete') return
  const card = fromTitle && (traverse || !onTitlePage()) ? cardOf(fromTitle) : null
  if (card) namePair(cardSide(card), event.viewTransition)
  else if (onTitlePage()) namePair(titleSide(), event.viewTransition)
})

// Hold the title page's first frame until its poster is built (see the top of the file). Only for an
// arrival from the site: that is the only one with a transition to wait for.
if (onTitlePage() && !document.body && navigation.activation?.from) {
  const from = navigation.activation.from.url
  if (from && new URL(from).origin === location.origin) {
    const expect = document.createElement('link')
    expect.rel = 'expect'
    expect.href = `#${MORPH_POSTER}`
    expect.setAttribute('blocking', 'render')
    document.documentElement.append(expect)
  }
}

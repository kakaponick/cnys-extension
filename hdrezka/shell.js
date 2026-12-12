// One header bar: the logo and the account links move from #top-head into the navigation row.
// Nodes are moved, not cloned, so the site's listeners stay attached.
// Runs at document_start: the header is merged the moment the navigation row is parsed, before the first
// paint, so the page never shows two bars and nothing jumps. #top-head is hidden by shell.css from the start.

const root = document.documentElement

if (root.classList.contains('cnys')) {
  whenParsed('#top-nav nav.b-topnav', mergeHeader, headerMissing)

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => run('shell', finishHeader), { once: true })
  } else {
    run('shell', finishHeader)
  }
}

// The site's own two bars come back when an anchor is gone.
function headerMissing() {
  root.classList.add('cnys-noshell')
  console.info('[CNYS] shell: шапка сайта не найдена, блок выключен')
}

function mergeHeader(nav) {
  const logo = $('#top-head .b-tophead__logo')
  const account = $('#top-head .b-tophead-right')
  if (!logo || !account) return headerMissing()

  nav.prepend(logo)
  nav.append(account)
  root.classList.add('cnys-shell')
}

function finishHeader() {
  run('shell: подвал', setupFooter)

  const nav = $('#top-nav nav.b-topnav')
  const account = nav && $('.b-tophead-right', nav)
  if (!account) return

  // The parser kept adding the menu and the search after the account block; it goes back to the end.
  nav.append(account)

  setupProfile(account)
  setupSearch()
  run('shell: прокрутка шапки', setupHeadroom)

  const current = $$('.b-topnav__item-link', nav).find(link => {
    const href = link.getAttribute('href')
    return href && href !== '/' && location.pathname.startsWith(href)
  })
  current?.classList.add('cnys-current')
}

// The header goes away on the way down the page and comes back on any move up. It stays while the page
// is near its top, while the pointer or the keyboard is in it (an open menu), and comes back when the
// pointer reaches the top edge of the window.
// On a title docked on its watch stage (title.js, cnys-stage-on) the header is away whatever the scroll
// did, and the pointer does not call it: the top of the stage is the row of voice-overs. One notch of the
// wheel up leaves the stage and brings the header back.
// Small moves are summed until they pass a step, so a trackpad's jitter does not shake the bar.
// A script that scrolls the page on purpose may set cnys-head-away itself first: the direction of its
// scroll keeps it.
function setupHeadroom() {
  const bar = $('#top-nav')
  if (!bar) return
  const step = 8
  let last = window.scrollY
  let queued = false

  const set = away => root.classList.toggle('cnys-head-away', away)
  const held = () => bar.matches(':hover, :focus-within')
  const docked = () => root.classList.contains('cnys-stage-on')

  const update = () => {
    queued = false
    const y = window.scrollY
    const room = bar.offsetHeight * 2
    if (docked() && !held()) {
      set(true)
      last = y
      return
    }
    if (y < room || held()) {
      set(false)
      last = y
      return
    }
    const delta = y - last
    if (Math.abs(delta) < step) return
    set(delta > 0)
    last = y
  }

  window.addEventListener(
    'scroll',
    () => {
      if (queued) return
      queued = true
      requestAnimationFrame(update)
    },
    { passive: true },
  )
  document.addEventListener(
    'pointermove',
    event => {
      // A band of a page that stands at the top while the header is away (the history's) keeps its place:
      // pointing at its controls must not bring the header back over them.
      if (event.target.closest?.('[data-cnys-band]')) return
      if (event.clientY <= bar.offsetHeight && !docked() && root.classList.contains('cnys-head-away')) set(false)
    },
    { passive: true },
  )
  bar.addEventListener('focusin', () => set(false))
  bar.addEventListener('focusout', () => requestAnimationFrame(update))
  bar.addEventListener('pointerleave', () => requestAnimationFrame(update))
  // Docking may come without a scroll event of its own (a resize, a page opened on the stage).
  let wasDocked = docked()
  new MutationObserver(() => {
    if (docked() === wasDocked) return
    wasDocked = docked()
    if (wasDocked && !held()) set(true)
  }).observe(root, { attributes: true, attributeFilter: ['class'] })
}

// Profile: one round button, the account links live in its menu.
function setupProfile(account) {
  const profile = $('.b-tophead__profile', account)
  const menu = $('.b-tophead-dropdown ul', account)
  if (!profile || !menu) return

  for (const selector of ['.b-tophead__favs', '.b-tophead__contwatch']) {
    const link = $(selector, account)
    if (link && !menu.contains(link)) menu.prepend(h('li', {}, link))
  }

  const avatar = $('.b-tophead__ava', profile)
  const picture = avatar && $('img', avatar)
  // The site's stock avatar is a grey silhouette on white; a drawn mark replaces it.
  if (avatar && (!picture || /ava_default/.test(picture.getAttribute('src') || ''))) {
    avatar.classList.add('is-default')
    avatar.insertAdjacentHTML('beforeend', ICON.user)
  }
  profile.classList.add('cnys-profile')
  profile.title = 'Профиль'

  // «Досмотреть ( 748 )» → «История просмотра» with the count as a quiet number. The counter node is the
  // site's own, it keeps updating it.
  const history = $('.b-tophead__contwatch', menu)
  if (history) {
    const count = $('.count', history)
    history.replaceChildren(h('span', { text: 'История просмотра' }), ...(count ? [count] : []))
  }

  const icons = {
    '.b-tophead__contwatch': ICON.history,
    '.b-tophead__favs': ICON.bookmark,
    '.b-tophead-settings': ICON.settings,
    '.b-tophead-logout': ICON.logout,
  }
  for (const [selector, icon] of Object.entries(icons)) {
    $(selector, menu)?.prepend(h('span', { class: 'cnys-menu__icon', html: icon }))
  }
  $('.b-tophead-logout', menu)?.closest('li')?.classList.add('cnys-menu__last')

  menu.prepend(identity(menu, avatar))
}

// The head of the menu says whose account this is: picture, name, and for a subscriber the plan with
// what is left of it. The site's «Осталось N дней / Premium доступа / Продлить» goes into that line.
// Renewing is offered as a button only when the subscription is about to end; before that the plan
// line itself leads to the subscription page.
function identity(menu, avatar) {
  const face = h('span', { class: 'cnys-me__ava', html: ICON.user })
  const name = h('b', { class: 'cnys-me__name', text: 'Профиль' })
  const words = h('span', { class: 'cnys-me__text' }, [name])
  const head = h('li', { class: 'cnys-me' }, [face, words])

  const premium = $('.b-tophead-premuser', menu)
  const left = premium && text($('b', premium))
  if (left) {
    const renew = $('a', premium)
    const days = /дн|day/i.test(left) ? parseInt(left, 10) : 0
    const soon = !(days > 14)
    const plan = [h('span', { text: 'Premium' }), h('span', { class: 'cnys-me__left', text: `осталось ${left}` })]
    head.classList.add('is-premium')
    if (soon) head.classList.add('is-ending')
    // The mark is the one the site draws on the avatar in the bar.
    const mark = avatar ? getComputedStyle(avatar, '::after').backgroundImage : 'none'
    if (mark !== 'none') head.style.setProperty('--prem-mark', mark)

    if (renew && !soon) {
      renew.className = 'cnys-me__plan'
      renew.title = 'Подписка Premium'
      renew.replaceChildren(...plan)
      words.append(renew)
    } else {
      words.append(h('span', { class: 'cnys-me__plan' }, plan))
      if (renew) {
        renew.className = 'cnys-me__renew'
        renew.textContent = 'Продлить'
        head.append(renew)
      }
    }
    premium.hidden = true
  }

  const show = me => {
    if (me.name) name.textContent = me.name
    if (!me.avatar) return
    face.replaceChildren(h('img', { src: me.avatar, alt: '' }))
    // The site puts the stock picture into the bar on most pages even when the account has its own.
    const picture = avatar && $('img', avatar)
    if (picture && avatar.classList.contains('is-default')) {
      avatar.classList.remove('is-default')
      picture.src = me.avatar
    }
  }
  run('shell: профиль', () => whoAmI(show))
  return head
}

// Name and picture of the account come from its settings page: the bar itself carries neither. They are
// kept for a day in localStorage (read at once, so the menu does not change after the page is drawn),
// under the id of the account, and never leave the browser.
const ME_KEY = 'cnys-me'
const ME_AGE = 24 * 3600 * 1000

async function whoAmI(show) {
  const id = $('#member_user_id')?.value
  if (!id) return

  let me = null
  try {
    me = JSON.parse(localStorage.getItem(ME_KEY) || 'null')
  } catch {}
  if (me?.id === id) show(me)
  if (me?.id === id && Date.now() - me.at < ME_AGE) return

  const response = await fetch('/settings/', { credentials: 'same-origin' })
  if (!response.ok) return
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html')
  const group = $$('.b-profile_input-group', doc).find(node => /никнейм/i.test(text($('label', node))))
  const holder = $('#avatar-profile', doc)
  const inline = holder?.getAttribute('style') || ''
  const start = inline.indexOf('url(')
  const source =
    (holder && $('img', holder)?.getAttribute('src')) ||
    (start < 0 ? '' : inline.slice(start + 4, inline.indexOf(')', start)).replace(/["']/g, ''))
  me = {
    id,
    name: text(group && $('label ~ *', group)),
    avatar: /noavatar|ava_default/.test(source) ? '' : source,
    at: Date.now(),
  }
  if (!me.name && !me.avatar) return
  try {
    localStorage.setItem(ME_KEY, JSON.stringify(me))
  } catch {}
  show(me)
}

// The build that draws the page, next to the site's copyright: tells at a glance which version is loaded.
function setupFooter() {
  const place = $('.b-footer__right')
  if (!place || $('.cnys-version', place)) return
  place.append(h('span', { class: 'cnys-version', text: `CNYS ${chrome.runtime.getManifest().version}` }))
}

function setupSearch() {
  const field = $('#search-field')
  const form = $('#search')
  if (!field || !form) return

  // The site shows the hint as the field's value and swaps it through handlers that read data-default.
  // A real placeholder instead; on the results page the field keeps the query.
  const hint = field.dataset.default || ''
  const onResults = location.pathname.startsWith('/search')
  field.removeAttribute('onfocus')
  field.removeAttribute('onblur')
  field.setAttribute('data-default', '')
  field.placeholder = 'Поиск фильмов и сериалов'
  if (!onResults && field.value === hint) field.value = ''
  // The search window (shell.css): open while the field has focus. Closing first plays the exit where the
  // window stands, then the field goes back into the capsule. A press on the results keeps the focus in
  // the field, so the window is still there when the click lands. A press on the dimmed page, Tab out of
  // the field or Escape takes the focus away and closes it.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  let closing = 0
  const open = () => {
    clearTimeout(closing)
    root.classList.remove('cnys-search-closing')
    root.classList.add('cnys-search-open')
  }
  const close = () => {
    if (!root.classList.contains('cnys-search-open') || root.classList.contains('cnys-search-closing')) return
    const done = () => root.classList.remove('cnys-search-open', 'cnys-search-closing')
    if (calm.matches) return done()
    root.classList.add('cnys-search-closing')
    closing = setTimeout(done, 140)
  }
  field.addEventListener('focus', open)
  field.addEventListener('blur', close)
  field.addEventListener('keydown', event => {
    if (event.key === 'Escape') field.blur()
  })
  $('#search-results')?.addEventListener('mousedown', event => event.preventDefault())
  if (document.activeElement === field) open()

  // Live results: «Название (Original, сериал, 2016)» → the title and a line of facts under it.
  const results = $('#search-results')
  if (!results) return
  const tidy = () => {
    for (const link of $$('.b-search__section_list a:not(.cnys-live)', results)) {
      link.classList.add('cnys-live')
      for (const node of [...link.childNodes]) {
        if (node.nodeType !== Node.TEXT_NODE) continue
        const facts = node.textContent.trim().replace(/^\(|\)$/g, '')
        if (facts) node.replaceWith(h('span', { class: 'cnys-live__facts', text: facts }))
        else node.remove()
      }
    }
  }
  new MutationObserver(() => run('shell: поиск', tidy)).observe(results, { childList: true, subtree: true })
}

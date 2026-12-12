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

  const current = $$('.b-topnav__item-link', nav).find(link => {
    const href = link.getAttribute('href')
    return href && href !== '/' && location.pathname.startsWith(href)
  })
  current?.classList.add('cnys-current')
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
  // The wide state of the field (.focused) is left to the site's own handlers: they drop it together with
  // the list, 350 ms after the field loses focus. Dropping it at once made the form shrink while a result
  // was being pressed, the list slid from under the pointer and the click was lost.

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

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
  profile.append(h('span', { class: 'cnys-profile__chev', html: ICON.down }))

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
  field.addEventListener('focus', () => form.classList.add('focused'))
  field.addEventListener('blur', () => form.classList.remove('focused'))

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

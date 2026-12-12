// One header bar: the logo and the account links move from #top-head into the navigation row.
// Nodes are moved, not cloned, so the site's listeners stay attached.
run('shell', () => {
  const anchors = need('shell', {
    nav: '#top-nav nav.b-topnav',
    menu: '#topnav-menu',
    logo: '#top-head .b-tophead__logo',
    account: '#top-head .b-tophead-right',
  })
  if (!anchors) return

  const { nav, logo, account } = anchors
  nav.prepend(logo)
  nav.append(account)
  document.documentElement.classList.add('cnys-shell')

  // Account links go into the profile menu: the bar keeps the search and one entry point.
  const profileMenu = $('.b-tophead-dropdown ul', account)
  if (profileMenu) {
    for (const selector of ['.b-tophead__favs', '.b-tophead__contwatch']) {
      const link = $(selector, account)
      if (link) profileMenu.prepend(h('li', {}, link))
    }
  }

  // The site shows the hint as the field's value and clears it through inline handlers. A real placeholder instead.
  const field = $('#search-field')
  const form = $('#search')
  if (field && form) {
    const hint = field.dataset.default || 'Поиск фильмов и сериалов'
    field.removeAttribute('onfocus')
    field.removeAttribute('onblur')
    field.placeholder = hint
    if (field.value === hint) field.value = ''
    field.addEventListener('focus', () => form.classList.add('focused'))
    field.addEventListener('blur', () => form.classList.remove('focused'))
  }

  const current = $$('.b-topnav__item-link', nav).find(link => {
    const href = link.getAttribute('href')
    return href && href !== '/' && location.pathname.startsWith(href)
  })
  current?.classList.add('cnys-current')
})

// Signed-in pages: watch history (/continue), favourites.

run('history page', () => {
  const list = $('#videosaves-list')
  if (!list) return

  const rows = $$('.b-videosaves__list_item', list).filter(row => $('.td.title > a', row))
  if (!rows.length) return
  document.documentElement.classList.add('cnys-history')

  const kinds = { films: 'Фильмы', series: 'Сериалы', cartoons: 'Мультфильмы', animation: 'Аниме', show: 'Шоу' }
  const counts = { fresh: 0 }

  for (const row of rows) {
    const link = $('.td.title > a', row)
    const href = link.getAttribute('href')
    const kind = new URL(href, location.origin).pathname.split('/')[1]
    const fresh = !!$('.new-episode:not(.own)', row)

    row.dataset.kind = kind
    row.dataset.search = text(link).toLowerCase()
    if (fresh) row.dataset.fresh = ''
    counts[kind] = (counts[kind] || 0) + 1
    if (fresh) counts.fresh++

    // The site sends the cover address with every row and never shows it.
    const cover = link.dataset.cover_url
    row.prepend(
      h('a', { class: 'cnys-hist__poster', href, tabindex: '-1' }, cover ? [h('img', { src: cover, alt: '', loading: 'lazy' })] : []),
    )

    // The whole card opens the title; the two actions keep their own behaviour.
    row.addEventListener('click', event => {
      if (event.target.closest('a, .controls-holder')) return
      location.href = href
    })
  }

  // Search and filters work on the rows already on the page.
  let filter = 'all'
  let query = ''
  const empty = h('p', { class: 'cnys-hist__empty', hidden: '', text: 'Ничего не нашлось. Попробуйте другое название или сбросьте фильтр.' })

  const apply = () => {
    let visible = 0
    for (const row of rows) {
      const byFilter = filter === 'all' || (filter === 'fresh' ? 'fresh' in row.dataset : row.dataset.kind === filter)
      const show = byFilter && (!query || row.dataset.search.includes(query))
      row.hidden = !show
      if (show) visible++
    }
    empty.hidden = visible > 0
  }

  const chip = (key, label, count) =>
    h('button', {
      class: `cnys-chip${key === 'all' ? ' is-active' : ''}`,
      type: 'button',
      dataset: { filter: key },
      html: `${label} <small>${count}</small>`,
    })

  const chips = h('div', { class: 'cnys-hist__filters' }, [
    chip('all', 'Все', rows.length),
    counts.fresh ? chip('fresh', 'Есть новые серии', counts.fresh) : null,
    ...Object.entries(kinds).filter(([key]) => counts[key]).map(([key, label]) => chip(key, label, counts[key])),
  ])
  chips.addEventListener('click', event => {
    const button = event.target.closest('.cnys-chip')
    if (!button) return
    filter = button.dataset.filter
    $$('.cnys-chip', chips).forEach(node => node.classList.toggle('is-active', node === button))
    apply()
  })

  const search = h('input', { class: 'cnys-field cnys-hist__search', type: 'search', placeholder: 'Найти в истории' })
  search.addEventListener('input', () => {
    query = search.value.trim().toLowerCase()
    apply()
  })

  list.before(h('div', { class: 'cnys-hist__bar' }, [search, chips]))
  list.after(empty)

  const heading = $('.b-content__htitle')
  if (heading && !$('h1', heading)) heading.textContent = 'История просмотра'
})

// Settings: the Premium tab goes with the rest of the upsell. A subscriber keeps it: that is where the
// subscription is managed.
run('settings tabs', () => {
  if (document.body.classList.contains('b-premium_user__body')) return
  for (const link of $$('.b-tabs__main_link')) {
    if (/premium/i.test(text(link))) link.closest('.b-tabs__main_item')?.setAttribute('hidden', '')
  }
})

run('favourites page', () => {
  const side = $('.b-favorites_content__sidebar')
  if (!side) return
  document.documentElement.classList.add('cnys-favourites')

  const nothing = $('.b-favorites_content__cats_nolist .title', side)
  if (nothing) {
    document.documentElement.classList.add('cnys-favourites-empty')
    nothing.textContent = 'В закладках пусто'
    nothing.after(h('p', { class: 'cnys-fav__hint', text: 'Добавить фильм или сериал можно кнопкой «В закладки» на его странице.' }))
  }
})

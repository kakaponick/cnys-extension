// Signed-in pages: watch history (/continue), favourites.

// Watch history (/continue). The site sends the whole history — every title ever opened, newest first —
// as one table. Here it becomes a timeline: cards grouped by period, three views by what is left to
// watch, a filter by kind, a search, and a rail of years to jump across seven years of entries.
const HISTORY_MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const HISTORY_DAYS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const HISTORY_KINDS = { films: 'Фильмы', series: 'Сериалы', cartoons: 'Мультфильмы', animation: 'Аниме', show: 'Шоу' }

run('history page', () => {
  const list = $('#videosaves-list')
  if (!list) return
  // The list is hidden until it is built (account.css), so the table is never seen; whatever happens,
  // it is shown in the end.
  try {
    buildHistory(list)
  } finally {
    document.documentElement.classList.add('cnys-history-ready')
  }
})

// «сегодня», «вчера», «05-12-2026» → a date at midnight.
function historyDate(word) {
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  if (/сегодня/i.test(word)) return day
  if (/вчера/i.test(word)) return new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1)
  const parts = word.match(/^(\d{2})-(\d{2})-(\d{4})$/)
  return parts ? new Date(+parts[3], +parts[2] - 1, +parts[1]) : null
}

function historyGroup(date) {
  if (!date) return { key: 'none', label: 'Без даты', year: '' }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Math.round((today - date) / 86400000)
  const year = String(date.getFullYear())
  if (days === 0) return { key: 'today', label: 'Сегодня', year }
  if (days === 1) return { key: 'yesterday', label: 'Вчера', year }
  return { key: `${year}-${date.getMonth()}`, label: `${HISTORY_MONTHS[date.getMonth()]} ${year}`, year }
}

function buildHistory(list) {
  const root = document.documentElement
  const rows = $$('.b-videosaves__list_item', list).filter(row => $('.td.title > a', row))
  $$('.b-videosaves__list_item', list).filter(row => !rows.includes(row)).forEach(row => row.remove())

  const heading = $('.b-content__htitle')
  const caption = heading && ($('h1', heading) || heading)
  if (caption) caption.textContent = 'История просмотра'
  if (!rows.length) return
  root.classList.add('cnys-history')

  const post = (file, id) =>
    fetch(`/engine/ajax/${file}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
      body: `id=${encodeURIComponent(id)}`,
    }).then(response => response.json())

  // ---------- Cards ----------
  const thisYear = new Date().getFullYear()
  const items = rows.map(row => {
    const link = $('.td.title > a', row)
    const href = link.getAttribute('href')
    const path = new URL(href, location.origin).pathname
    const info = $('.td.info', row)
    const first = info?.firstChild
    const where = text(first?.nodeType === Node.TEXT_NODE ? first : null)
    const parts = where.match(/^(\d+) сезон (\d+) серия(?: \((.+)\))?$/)
    const more = $('.new-episode', row)
    const date = historyDate(text($('.td.date', row)))
    const item = {
      row,
      path,
      id: $('.delete', row)?.dataset.id || $('.view', row)?.dataset.id || '',
      kind: path.split('/')[1],
      season: parts ? parts[1] : '',
      episode: parts ? parts[2] : '',
      // «смотреть ещё 19 серий в 2 сезоне» is the user's own voice-over; «доступна 5 серия от …» is another one.
      state: !more ? 'done' : more.classList.contains('own') ? 'next' : 'fresh',
      watched: row.classList.contains('watched-row'),
      group: historyGroup(date),
      search: `${text(link)} ${text($('.td.title small', row))}`.toLowerCase(),
    }

    // The card opens the title where the viewer left it: the site's «continue» address when it has one.
    const target = item.state === 'next' ? more.getAttribute('href') : href
    const cover = link.dataset.cover_url
    const note = text($('.td.title small', row))
      .replace(/^\(|\)$/g, '')
      .replace(/,\s*проект завершен/i, '')
      .replace(/^(\d{4})\s*-\s*\.\.\.$/, 'с $1')
      .replace(/(\d)-(\d)/, '$1–$2')

    link.className = 'cnys-hist__title'
    link.setAttribute('href', target)
    if (more) {
      more.className = `cnys-hist__next${item.state === 'fresh' ? ' is-fresh' : ''}`
      const phrase = text(more).replace(/^смотреть\s+/i, '')
      more.textContent = phrase.charAt(0).toUpperCase() + phrase.slice(1)
    }

    const button = (name, title, icon) => h('button', { class: `cnys-hist__act cnys-hist__act--${name}`, type: 'button', title, html: icon })
    item.seen = button('seen', '', ICON.check)
    // Under the name of a month the card says the day; «сегодня» and «вчера» are said by the period
    // itself and show on the card only when the periods are folded (a sparse view), as does the year.
    const day = item.group.key.includes('-')
    const when = date
      ? h('span', {
          class: `cnys-hist__when${day ? '' : ' cnys-hist__when--day'}`,
          text: day ? `${date.getDate()} ${HISTORY_DAYS[date.getMonth()]}` : item.group.label.toLowerCase(),
          dataset: day && date.getFullYear() !== thisYear ? { year: ` ${date.getFullYear()}` } : {},
        })
      : null
    item.foot = h('div', { class: 'cnys-hist__foot' }, [more || null, when])
    item.poster = h('a', { class: 'cnys-hist__poster', href: target, tabindex: '-1' }, cover ? [h('img', { src: cover, alt: '', loading: 'lazy' })] : [])

    row.replaceChildren(
      item.poster,
      h('div', { class: 'cnys-hist__body' }, [
        h('div', { class: 'cnys-hist__head' }, [link, note ? h('span', { class: 'cnys-hist__year', text: note }) : null]),
        h('span', { class: 'cnys-hist__meta', text: parts ? `${parts[1]} сезон, ${parts[2]} серия${parts[3] ? ` · ${parts[3]}` : ''}` : where }),
        item.foot,
      ]),
      h('div', { class: 'cnys-hist__actions' }, [item.seen, button('drop', 'Удалить из истории', ICON.close)]),
    )

    row.addEventListener('click', event => {
      if (event.target.closest('a, button')) return
      location.href = target
    })
    return item
  })

  const showSeen = item => {
    item.row.classList.toggle('watched-row', item.watched)
    item.seen.title = item.watched
      ? 'Вернуть в непросмотренные: уведомления о новых сериях включатся'
      : 'Отметить просмотренным: уведомления о новых сериях отключатся'
  }
  items.forEach(showSeen)

  // ---------- Periods ----------
  const groups = []
  let last = null
  for (const item of items) {
    if (!last || last.key !== item.group.key) {
      const count = h('small')
      const node = h('h2', { class: 'cnys-hist__group', dataset: { year: item.group.year } }, [h('span', { text: item.group.label }), count])
      item.row.before(node)
      last = { key: item.group.key, year: item.group.year, node, count, items: [] }
      groups.push(last)
    }
    last.items.push(item)
  }

  // ---------- Bar: search, views, kinds ----------
  let state = 'all'
  let kind = ''
  let query = ''

  const search = h('input', { class: 'cnys-field cnys-hist__search', type: 'search', placeholder: 'Найти в истории' })
  const chip = (group, key, label) =>
    h('button', { class: 'cnys-chip', type: 'button', dataset: { [group]: key } }, [h('span', { text: label }), h('small')])
  const views = h('div', { class: 'cnys-hist__views' }, [
    chip('state', 'all', 'Всё'),
    chip('state', 'next', 'Досмотреть'),
    chip('state', 'fresh', 'Новые серии'),
  ])
  const present = new Set(items.map(item => item.kind))
  const kinds = h(
    'div',
    { class: 'cnys-hist__kinds' },
    Object.entries(HISTORY_KINDS).filter(([key]) => present.has(key)).map(([key, label]) => chip('kind', key, label)),
  )
  const bar = h('div', { class: 'cnys-hist__bar' }, [search, views, kinds])

  const reset = h('button', { class: 'cnys-btn cnys-btn--ghost', type: 'button', text: 'Сбросить поиск и фильтры' })
  const empty = h('div', { class: 'cnys-hist__empty', hidden: '' }, [h('p', { text: 'Под эти условия ничего не подходит.' }), reset])

  // ---------- Years ----------
  const years = [...new Set(groups.map(group => group.year).filter(Boolean))]
  const rail = h(
    'nav',
    { class: 'cnys-hist__years', hidden: years.length > 1 ? null : '' },
    years.map(year => h('button', { type: 'button', dataset: { year }, text: year })),
  )

  const main = h('div', { class: 'cnys-hist__main' })
  const layout = h('div', { class: 'cnys-hist__layout' }, [main, rail])
  list.before(bar, layout)
  main.append(list, empty)

  // Going back from a title returns to the same view at the same place; a new visit starts from the top.
  const KEY = 'cnys-history-view'
  let restore = 0
  try {
    const saved = performance.getEntriesByType('navigation')[0]?.type !== 'navigate' && JSON.parse(sessionStorage.getItem(KEY) || 'null')
    if (saved) {
      if (['all', 'next', 'fresh'].includes(saved.state)) state = saved.state
      if (present.has(saved.kind)) kind = saved.kind
      query = search.value = typeof saved.query === 'string' ? saved.query : ''
      restore = +saved.y || 0
    }
  } catch {}
  window.addEventListener('pagehide', () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ state, kind, query, y: Math.round(window.scrollY) }))
    } catch {}
  })

  const matches = (item, by) =>
    !item.gone &&
    (by.state === 'all' || (item.state === by.state && !item.watched)) &&
    (!by.kind || item.kind === by.kind) &&
    (!by.query || item.search.includes(by.query))

  const apply = () => {
    let total = 0
    let filled = 0
    for (const group of groups) {
      let visible = 0
      for (const item of group.items) {
        const show = matches(item, { state, kind, query })
        item.row.hidden = !show
        if (show) visible++
      }
      group.node.hidden = !visible
      group.count.textContent = visible
      total += visible
      if (visible) filled++
    }
    empty.hidden = total > 0
    rail.hidden = years.length < 2 || !total
    // A sparse view — a card or two to a month — reads better as one list: the periods fold, and each
    // card carries its own date.
    root.classList.toggle('cnys-history-flat', total < filled * 3)

    // A number on a chip is what the chip would show with the other conditions kept.
    for (const node of $$('.cnys-chip', bar)) {
      const by = node.dataset.state ? { state: node.dataset.state, kind, query } : { state, kind: node.dataset.kind, query }
      const count = items.filter(item => matches(item, by)).length
      $('small', node).textContent = count
      node.classList.toggle('is-active', node.dataset.state ? node.dataset.state === state : node.dataset.kind === kind)
      node.classList.toggle('is-empty', !count)
    }
    for (const node of $$('button', rail)) node.disabled = !groups.some(group => group.year === node.dataset.year && !group.node.hidden)
    spy()
  }

  bar.addEventListener('click', event => {
    const node = event.target.closest('.cnys-chip')
    if (!node) return
    if (node.dataset.state) state = node.dataset.state
    else kind = kind === node.dataset.kind ? '' : node.dataset.kind
    apply()
  })
  search.addEventListener('input', () => {
    query = search.value.trim().toLowerCase()
    apply()
  })
  reset.addEventListener('click', () => {
    state = 'all'
    kind = ''
    query = search.value = ''
    apply()
  })
  // «/» goes to the search from anywhere on the page, Escape clears it.
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !/^(input|textarea|select)$/i.test(event.target.tagName) && !event.target.isContentEditable) {
      event.preventDefault()
      search.focus()
    } else if (event.key === 'Escape' && event.target === search && search.value) {
      query = search.value = ''
      apply()
    }
  })

  // The bar stays under the header; the name of the period stays under the bar.
  const fit = () => root.style.setProperty('--hist-bar-h', `${Math.round(bar.getBoundingClientRect().height)}px`)
  new ResizeObserver(fit).observe(bar)
  fit()

  // Where a period starts on the page: its heading, or its first card when the periods are folded.
  const anchor = group =>
    root.classList.contains('cnys-history-flat') ? group.items.find(item => !item.row.hidden)?.row || group.node : group.node

  // The year in view, on the rail.
  function spy() {
    // The bar is sticky: its lower edge is where the cards start to show, with the header or without it.
    const line = Math.max(bar.getBoundingClientRect().bottom, 0) + 24
    let current = ''
    for (const group of groups) {
      if (group.node.hidden) continue
      if (!current) current = group.year
      if (anchor(group).getBoundingClientRect().top <= line) current = group.year
      else break
    }
    for (const node of $$('button', rail)) node.classList.toggle('is-active', node.dataset.year === current)
  }
  let waiting = false
  window.addEventListener(
    'scroll',
    () => {
      if (waiting) return
      waiting = true
      requestAnimationFrame(() => {
        waiting = false
        spy()
      })
    },
    { passive: true },
  )
  rail.addEventListener('click', event => {
    const year = event.target.closest('button')?.dataset.year
    const group = year && groups.find(group => group.year === year && !group.node.hidden)
    if (!group) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // The first period of the page is the top of the page itself.
    if (group === groups.find(group => !group.node.hidden)) window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    else {
      // The header leaves on the way down and comes back on the way up; the stop is counted for the
      // header as it will be when the page gets there.
      root.classList.toggle('cnys-head-away', anchor(group).getBoundingClientRect().top > 0)
      anchor(group).scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
    }
  })

  // ---------- Actions ----------
  // The site asks through the browser's own dialog. Marking as watched can be undone with the same
  // button, so it needs no question; deleting cannot, and asks on the card itself.
  const fail = (item, message) => {
    item.row.classList.remove('is-busy')
    const note = h('span', { class: 'cnys-hist__error', text: message || 'Не получилось. Попробуйте ещё раз.' })
    item.foot.append(note)
    setTimeout(() => note.remove(), 4000)
  }

  const confirmDrop = item => {
    if ($('.cnys-hist__ask', item.row)) return
    const yes = h('button', { class: 'cnys-btn cnys-hist__yes', type: 'button', text: 'Удалить' })
    const no = h('button', { class: 'cnys-btn cnys-btn--ghost', type: 'button', text: 'Оставить' })
    const ask = h('div', { class: 'cnys-hist__ask' }, [h('span', { text: 'Удалить из истории?' }), h('div', {}, [no, yes])])
    const close = () => ask.remove()
    no.addEventListener('click', close)
    item.row.addEventListener('mouseleave', close, { once: true })
    yes.addEventListener('click', () => {
      close()
      item.row.classList.add('is-busy')
      post('cdn_saves_remove.php', item.id)
        .then(answer => {
          if (answer?.success !== true) return fail(item, answer?.message)
          item.gone = true
          item.row.remove()
          // The counter of the history in the profile menu is the site's; it goes down with the entry.
          const counter = $('.b-tophead__contwatch .count')
          const left = parseInt(text(counter), 10)
          if (counter && left > 0) counter.textContent = left - 1
          apply()
        })
        .catch(() => fail(item))
    })
    item.row.append(ask)
    no.focus()
  }

  list.addEventListener('click', event => {
    const act = event.target.closest('.cnys-hist__act')
    const item = act && items.find(item => item.row.contains(act))
    if (!item || !item.id || item.row.classList.contains('is-busy')) return
    event.preventDefault()
    if (act.classList.contains('cnys-hist__act--drop')) return confirmDrop(item)

    item.row.classList.add('is-busy')
    post('cdn_saves_view.php', item.id)
      .then(answer => {
        if (answer?.success !== true) return fail(item, answer?.message)
        item.row.classList.remove('is-busy')
        item.watched = !item.watched
        showSeen(item)
        apply()
      })
      .catch(() => fail(item))
  })

  apply()
  if (restore) requestAnimationFrame(() => window.scrollTo(0, restore))

  // Where the viewer stopped inside a film or an episode: the extension's own record, when it has one
  // for this very episode.
  History.all().then(own => {
    for (const item of items) {
      const record = own[item.path]
      if (!record?.duration || !(record.time > 30)) continue
      if (item.season && (String(record.season) !== item.season || String(record.episode) !== item.episode)) continue
      const part = Math.min(1, record.time / record.duration)
      item.poster.append(h('span', { class: 'cnys-hist__progress' }, [h('i', { style: `width: ${Math.round(part * 100)}%` })]))
      if (item.state === 'done' && part < 0.95) {
        item.foot.prepend(h('span', { class: 'cnys-hist__left', text: `${formatTime(record.time)} · ${timeLeft(record.duration - record.time)}` }))
      }
    }
  })
}

// Settings: the Premium tab goes with the rest of the upsell. A subscriber keeps it: that is where the
// subscription is managed.
// On a narrow window the row of tabs scrolls sideways: the open tab is brought into it.
run('settings tabs', () => {
  if (!document.body.classList.contains('b-premium_user__body')) {
    for (const link of $$('.b-tabs__main_link')) {
      if (/premium/i.test(text(link))) link.closest('.b-tabs__main_item')?.setAttribute('hidden', '')
    }
  }
  const row = $('.b-tabs__main')
  const open = row && $('.b-tabs__main_link.active', row)
  if (open && row.scrollWidth > row.clientWidth) {
    const tab = open.getBoundingClientRect()
    const box = row.getBoundingClientRect()
    row.scrollLeft += tab.left + tab.width / 2 - (box.left + box.width / 2)
  }
})

// Security: «Еще раз» under «Новый пароль» does not say what to repeat when read on its own.
run('settings password', () => {
  const again = $('.b-user__settings label[for="password2"]')
  if (again) again.textContent = 'Новый пароль ещё раз'
})

// Payments: the columns get names from their headings, so the styles do not count cells, and the state
// of a payment becomes one element in every row (the site wraps only two of its three states).
run('payments', () => {
  const table = $('.b-payments_history_table')
  if (!table) return

  const names = { '#': 'n', id: 'id', платежка: 'gate', сумма: 'sum', дней: 'days', статус: 'status', 'дата платежа': 'date', '': 'more' }
  const heads = $$('thead th', table)
  const columns = heads.map(head => names[text(head).toLowerCase()] || 'other')
  heads.forEach((head, index) => {
    head.dataset.col = columns[index]
    if (columns[index] === 'gate') head.textContent = 'Платёжная система'
  })

  for (const row of $$('tbody tr', table)) {
    $$('td', row).forEach((cell, index) => {
      cell.dataset.col = columns[index] || 'other'
      if (columns[index] !== 'status') return
      const word = text(cell)
      const state = /успеш/i.test(word) ? 'ok' : /неудач|отмен|ошиб/i.test(word) ? 'fail' : 'wait'
      cell.replaceChildren(h('span', { class: 'cnys-pay__state', 'data-state': state, text: word }))
    })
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

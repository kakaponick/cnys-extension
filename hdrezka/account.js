// Signed-in pages: watch history (/continue), favourites.

// Watch history (/continue). The site sends the whole history — every title ever opened, newest first —
// as one table. Here it becomes a diary: one band that stays on top (search, the three views, the kind,
// the month in view, which also jumps to any other), a shelf of what is waiting to be finished, and rows
// grouped by month: the poster, what was watched, what is next, and the day at the end of the row.
const HISTORY_MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const HISTORY_DAYS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const HISTORY_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const HISTORY_WEEK = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const HISTORY_KINDS = { films: 'Фильмы', series: 'Сериалы', cartoons: 'Мультфильмы', animation: 'Аниме', show: 'Шоу' }
const HISTORY_KIND = { films: 'Фильм', series: 'Сериал', cartoons: 'Мультфильм', animation: 'Аниме', show: 'Шоу' }
const HISTORY_SHELF = 12
// Share of a film or an episode under which it counts as not begun, and from which as seen to the end.
const HISTORY_BEGUN = 0.02
const HISTORY_DONE = 0.95
// How long a failed action says so on its row.
const HISTORY_ERROR_MS = 4000

run('history page', () => {
  const list = $('#videosaves-list')
  // A history address without the list (signed out): the heading early.js hid comes back as it is.
  if (!list) return document.documentElement.classList.remove('cnys-history-page')
  // The list is hidden until it is built (account.css), so the table is never seen. It is shown once the
  // shelf above it is in place too, so the rows do not jump down under the reader; whatever happens, it
  // is shown in the end.
  let built
  try {
    built = buildHistory(list)
  } finally {
    Promise.resolve(built).finally(() => document.documentElement.classList.add('cnys-history-ready'))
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
  return { key: `${year}-${date.getMonth()}`, label: `${HISTORY_MONTHS[date.getMonth()]} ${year}`, year, month: date.getMonth() }
}

// The site's line about what is next → what the row leads to and a word under it:
// «смотреть ещё 7 серий в 1 сезоне» → «2 серия», «ещё 7 серий»; «смотреть следующий 5 сезон» → «5 сезон»;
// «доступна 25 серия от TVShows» → «25 серия», «новая · TVShows». A line of another shape is kept as it is.
function historyNext(phrase, season, episode) {
  const line = phrase.replace(/^смотреть\s+/i, '')
  let parts = line.match(/^доступ\S*\s+(\d+)\s+(серия|сезон)\s+от\s+(.+)$/i)
  if (parts) {
    const unit = parts[2].toLowerCase()
    return { go: `${parts[1]} ${unit}`, note: `${unit === 'сезон' ? 'новый' : 'новая'} · ${parts[3]}` }
  }
  parts = line.match(/^ещ[её]\s+(\d+)\s+сери\S*(?:\s+в\s+(\d+)\s+сезоне)?$/i)
  if (parts && episode && (!parts[2] || parts[2] === season)) {
    return { go: `${+episode + 1} серия`, note: `ещё ${parts[1]} ${plural(+parts[1], 'серия', 'серии', 'серий')}` }
  }
  if (parts?.[2]) return { go: `${parts[2]} сезон`, note: `ещё ${parts[1]} ${plural(+parts[1], 'серия', 'серии', 'серий')}` }
  parts = line.match(/^следующий\s+(\d+)\s+сезон$/i)
  if (parts) return { go: `${parts[1]} сезон`, note: 'следующий сезон' }
  return { go: line.charAt(0).toUpperCase() + line.slice(1), note: '' }
}

function buildHistory(list) {
  const root = document.documentElement
  const rows = []
  for (const row of $$('.b-videosaves__list_item', list)) {
    if ($('.td.title > a', row)) rows.push(row)
    else row.remove()
  }

  const heading = $('.b-content__htitle')
  const caption = heading && ($('h1', heading) || heading)
  if (caption) caption.textContent = 'История просмотра'
  if (!rows.length) return
  root.classList.add('cnys-history')
  // The extension's own records, asked for as the page started (early.js).
  const own = HISTORY_RECORDS || History.all()

  const post = (file, id) =>
    fetch(`/engine/ajax/${file}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
      body: `id=${encodeURIComponent(id)}`,
    }).then(response => response.json())

  // ---------- Rows ----------
  const thisYear = new Date().getFullYear()
  // The icons of a row are built once and copied: parsing them anew for each of hundreds of rows was a
  // tenth of the build. The first button stops the notices of new episodes, which is what marking a title
  // as watched does on the site: the bell says so where a tick would say only «seen».
  const button = (name, title, icon) => h('button', { class: `cnys-hist__act cnys-hist__act--${name}`, type: 'button', title, 'aria-label': title, html: icon })
  const seenButton = button('seen', '', ICON.bellOff)
  const dropButton = button('drop', 'Удалить из истории', ICON.close)
  const goIcon = h('span', { class: 'cnys-hist__go-icon', html: ICON.play })
  const posterPlay = h('span', { class: 'cnys-hist__play', html: ICON.play })
  const byRow = new Map()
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
      date,
      id: $('.delete', row)?.dataset.id || $('.view', row)?.dataset.id || '',
      kind: path.split('/')[1],
      title: text(link),
      season: parts ? parts[1] : '',
      episode: parts ? parts[2] : '',
      meta: parts ? `${parts[1]} сезон, ${parts[2]} серия${parts[3] ? ` · ${parts[3]}` : ''}` : where,
      voice: parts ? parts[3] || '' : where,
      // «смотреть ещё 19 серий в 2 сезоне» is the user's own voice-over; «доступна 5 серия от …» is another one.
      state: !more ? 'done' : more.classList.contains('own') ? 'next' : 'fresh',
      watched: row.classList.contains('watched-row'),
      group: historyGroup(date),
      search: `${text(link)} ${text($('.td.title small', row))}`.toLowerCase(),
      cover: link.dataset.cover_url || '',
      part: 0,
    }

    // The row opens the title where the viewer left it: the site's «continue» address when it has one.
    item.target = item.state === 'next' ? more.getAttribute('href') : href
    const note = text($('.td.title small', row))
      .replace(/^\(|\)$/g, '')
      .replace(/,\s*проект завершен/i, '')
      .replace(/^(\d{4})\s*-\s*\.\.\.$/, 'с $1')
      .replace(/(\d)-(\d)/, '$1–$2')

    link.className = 'cnys-hist__title'
    link.setAttribute('href', item.target)
    // What is next, the loudest line of the row: the episode or the season it leads to, and under it how
    // much is left or whose voice-over the new episode came out in.
    if (more) {
      const next = historyNext(text(more), item.season, item.episode)
      more.className = `cnys-hist__next${item.state === 'fresh' ? ' is-fresh' : ''}`
      more.replaceChildren(h('span', { class: 'cnys-hist__go' }, [goIcon.cloneNode(true), next.go]))
      if (next.note) more.append(h('small', { text: next.note }))
      // Where the title leads to the same place, the line is a second way there: the keyboard skips it.
      if (more.href === link.href) more.tabIndex = -1
      item.next = [next.go, next.note].filter(Boolean).join(' · ')
    }

    item.seen = seenButton.cloneNode(true)
    item.drop = dropButton.cloneNode(true)

    // The day, at the end of the row. Under a month it is said on the first row of the day only; in a
    // sparse view the months fold, and every row says its date, «сегодня» and «вчера» too. A repeated day
    // is hidden from sight and from a screen reader alike.
    const dated = item.group.month != null
    item.when = h(
      'div',
      { class: `cnys-hist__date${dated ? '' : ' is-near'}` },
      dated
        ? [
            h('span', { text: `${date.getDate()} ${HISTORY_DAYS[date.getMonth()]}${date.getFullYear() !== thisYear ? ` ${date.getFullYear()}` : ''}` }),
            h('small', { text: HISTORY_WEEK[date.getDay()] }),
          ]
        : [h('span', { text: item.group.label.toLowerCase() })],
    )
    item.status = h('div', { class: 'cnys-hist__status' }, [more || null])
    item.poster = h('a', { class: 'cnys-hist__poster', href: item.target, tabindex: '-1', 'aria-hidden': 'true' }, [
      item.cover ? h('img', { src: item.cover, alt: '', loading: 'lazy' }) : null,
      posterPlay.cloneNode(true),
    ])
    // A film has no episode: its voice-over takes the main line.
    item.info = h('div', { class: 'cnys-hist__meta' }, [
      parts || item.voice ? h('span', { class: 'cnys-hist__ep', text: parts ? `${parts[1]} сезон, ${parts[2]} серия` : item.voice }) : null,
      parts && item.voice ? h('small', { class: 'cnys-hist__voice', text: item.voice }) : null,
    ])

    row.replaceChildren(
      item.poster,
      // Columns on a wide window: the title, the episode and the voice-over, what is next.
      h('div', { class: 'cnys-hist__body' }, [
        h('div', { class: 'cnys-hist__head' }, [
          link,
          h('span', { class: 'cnys-hist__sub', text: [note, HISTORY_KIND[item.kind]].filter(Boolean).join(' · ') }),
        ]),
        item.info,
        item.status,
      ]),
      item.when,
      h('div', { class: 'cnys-hist__actions' }, [item.seen, item.drop]),
    )

    byRow.set(row, item)
    return item
  })

  const showSeen = item => {
    item.row.classList.toggle('watched-row', item.watched)
    const title = item.watched
      ? 'Вернуть в непросмотренные: уведомления о новых сериях включатся'
      : 'Отметить просмотренным: уведомления о новых сериях отключатся'
    item.seen.title = title
    item.seen.setAttribute('aria-label', title)
  }
  items.forEach(showSeen)

  // ---------- Months ----------
  const groups = []
  let last = null
  for (const item of items) {
    if (!last || last.key !== item.group.key) {
      const count = h('small')
      // A jump from the calendar leaves the keyboard on the heading of the month.
      const node = h('h2', { class: 'cnys-hist__group', tabindex: '-1' }, [h('span', { text: item.group.label }), count])
      item.row.before(node)
      last = { ...item.group, node, count, items: [] }
      groups.push(last)
    }
    last.items.push(item)
  }

  // ---------- Band: search, views, kind, month ----------
  let state = 'all'
  let kind = ''
  let query = ''

  const search = h('input', { class: 'cnys-field cnys-hist__search', type: 'search', placeholder: 'Найти в истории', 'aria-label': 'Найти в истории' })
  const chip = key => label =>
    h('button', { class: 'cnys-chip', type: 'button', dataset: { state: key } }, [h('span', { text: label }), h('small')])
  const views = h('div', { class: 'cnys-hist__views', role: 'group', 'aria-label': 'Что показать' }, [
    chip('all')('Всё'),
    chip('next')('Досмотреть'),
    chip('fresh')('Новые серии'),
  ])

  // A sheet under a control of the band (a menu or a calendar): one open at a time; a click outside, focus
  // leaving it or Escape closes it. The sheet itself takes focus from a click on its empty parts, so such a
  // click does not count as leaving.
  const pickers = []
  const picker = (name, popup, fill) => {
    const label = h('span', { class: 'cnys-hist__pick-label' })
    const button = h('button', {
      class: `cnys-hist__pick cnys-hist__pick--${name}`,
      type: 'button',
      id: `cnys-hist-pick-${name}`,
      'aria-haspopup': popup,
      'aria-expanded': 'false',
      'aria-controls': `cnys-hist-sheet-${name}`,
    }, [label, h('span', { class: 'cnys-hist__chev', html: ICON.down })])
    const sheet = h('div', {
      class: `cnys-hist__sheet cnys-hist__sheet--${name}`,
      id: `cnys-hist-sheet-${name}`,
      role: popup,
      'aria-labelledby': button.id,
      tabindex: '-1',
      hidden: '',
    })
    const wrap = h('div', { class: 'cnys-hist__picker' }, [button, sheet])
    const self = { wrap, label, button, sheet }
    self.close = focus => {
      if (sheet.hidden) return
      sheet.hidden = true
      button.setAttribute('aria-expanded', 'false')
      if (focus) button.focus()
    }
    self.open = () => {
      pickers.forEach(other => other.close())
      sheet.replaceChildren(...fill())
      // The sheet ends above the bottom of the window, wherever the band stands now.
      sheet.style.setProperty('--sheet-top', `${Math.round(button.getBoundingClientRect().bottom)}px`)
      sheet.hidden = false
      button.setAttribute('aria-expanded', 'true')
      ;(sheet.querySelector('[aria-checked="true"], .is-current') || sheet.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true })
    }
    button.addEventListener('click', () => (sheet.hidden ? self.open() : self.close()))
    wrap.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || sheet.hidden) return
      event.stopPropagation()
      self.close(true)
    })
    wrap.addEventListener('focusout', event => !wrap.contains(event.relatedTarget) && self.close())
    pickers.push(self)
    return self
  }
  document.addEventListener('pointerdown', event => pickers.forEach(each => !each.wrap.contains(event.target) && each.close()))

  const present = Object.entries(HISTORY_KINDS).filter(([key]) => items.some(item => item.kind === key))
  const kinds = picker('kind', 'menu', () =>
    [['', 'Все типы'], ...present].map(([key, label]) => {
      const count = items.filter(item => matches(item, { state, kind: key, query })).length
      return h('button', { class: 'cnys-hist__option', type: 'button', role: 'menuitemradio', 'aria-checked': String(key === kind), disabled: count ? null : '', dataset: { kind: key } }, [
        h('span', { text: label }),
        h('small', { text: count }),
        h('span', { class: 'cnys-hist__tick', html: ICON.check }),
      ])
    }),
  )
  kinds.sheet.addEventListener('click', event => {
    const option = event.target.closest('[data-kind]')
    if (!option) return
    kind = option.dataset.kind
    kinds.close(true)
    apply()
  })
  // The arrows, Home and End walk the kinds there are.
  kinds.sheet.addEventListener('keydown', event => {
    const options = $$('.cnys-hist__option:not(:disabled)', kinds.sheet)
    const at = options.indexOf(document.activeElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key]
    if (to == null || !options.length) return
    event.preventDefault()
    options[(to + options.length) % options.length].focus()
  })

  // The month in view, and a calendar of all the others: a line a year, a cell a month. A cell says the
  // month in full to a screen reader.
  let current = null
  const months = picker('month', 'dialog', () => {
    const shown = groups.filter(group => !group.node.hidden)
    const cell = (group, label, full) =>
      h('button', {
        class: `cnys-hist__cell${group === current ? ' is-current' : ''}`,
        type: 'button',
        disabled: group ? null : '',
        title: group ? `${group.label}: ${group.count.textContent}` : null,
        'aria-label': full,
        'aria-current': group && group === current ? 'true' : null,
        dataset: group ? { key: group.key } : {},
        text: label,
      })
    const near = shown.filter(group => group.month == null && group.key !== 'none')
    const years = [...new Set(shown.map(group => group.year).filter(Boolean))]
    return [
      near.length ? h('div', { class: 'cnys-hist__near' }, near.map(group => cell(group, group.label, group.label))) : null,
      ...years.map(year =>
        h('div', { class: 'cnys-hist__cal' }, [
          h('span', { class: 'cnys-hist__cal-year', text: year }),
          ...HISTORY_SHORT.map((label, month) =>
            cell(shown.find(group => group.year === year && group.month === month), label, `${HISTORY_MONTHS[month]} ${year}`),
          ),
        ]),
      ),
    ].filter(Boolean)
  })
  months.sheet.addEventListener('click', event => {
    const key = event.target.closest('[data-key]')?.dataset.key
    const group = key && groups.find(group => group.key === key)
    if (!group) return
    months.close()
    jump(group)
  })

  const bar = h('div', { class: 'cnys-hist__bar', 'data-cnys-band': '' }, [search, views, kinds.wrap, months.wrap])

  const reset = h('button', { class: 'cnys-btn cnys-btn--ghost', type: 'button', text: 'Сбросить поиск и фильтры' })
  const empty = h('div', { class: 'cnys-hist__empty', hidden: '' }, [h('p', { text: 'Под эти условия ничего не подходит.' }), reset])

  // ---------- Shelf: what is waiting to be finished ----------
  // Built when the extension's own records are read: they carry the place inside a film or an episode.
  const shelfTrack = h('div', { class: 'cnys-row__track cnys-hist__track' })
  const shelfAll = h('button', { class: 'cnys-row__more cnys-hist__all', type: 'button' })
  const step = direction => () => shelfTrack.scrollBy({ left: direction * shelfTrack.clientWidth * 0.85, behavior: 'smooth' })
  const shelf = h('section', { class: 'cnys-hist__shelf', hidden: '' }, [
    h('div', { class: 'cnys-row__head' }, [
      h('h2', { class: 'cnys-row-title', text: 'Продолжить' }),
      shelfAll,
      h('div', { class: 'cnys-row__arrows' }, [
        h('button', { class: 'cnys-arrow', type: 'button', title: 'Назад', 'aria-label': 'Назад', html: ICON.left, onclick: step(-1) }),
        h('button', { class: 'cnys-arrow', type: 'button', title: 'Вперёд', 'aria-label': 'Вперёд', html: ICON.right, onclick: step(1) }),
      ]),
    ]),
    shelfTrack,
  ])
  shelfAll.addEventListener('click', () => {
    state = 'next'
    apply()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  })
  const waiting = item => !item.gone && !item.watched && (item.state !== 'done' || (item.part > HISTORY_BEGUN && item.part < HISTORY_DONE))
  const tile = item =>
    h('a', { class: 'cnys-hist__tile', href: item.target }, [
      h('span', { class: 'cnys-hist__cover' }, [
        item.cover ? h('img', { src: item.cover, alt: '', loading: 'lazy' }) : null,
        item.state === 'fresh' ? h('span', { class: 'cnys-hist__badge', text: 'Новая серия' }) : null,
        h('span', { class: 'cnys-hist__play', html: ICON.play }),
        item.part ? h('span', { class: 'cnys-hist__progress' }, [h('i', { style: `width: ${Math.round(item.part * 100)}%` })]) : null,
      ]),
      h('span', { class: 'cnys-hist__tile-title', text: item.title }),
      h('span', {
        class: 'cnys-hist__tile-info',
        text: item.left || (item.state === 'fresh' ? item.next : item.season ? `${item.season} сезон, ${item.episode} серия` : item.meta),
      }),
    ])
  const paintShelf = () => {
    const ready = items.filter(waiting)
    shelfTrack.replaceChildren(...ready.slice(0, HISTORY_SHELF).map(tile))
    shelfAll.textContent = 'Показать все'
    shelfAll.hidden = ready.length <= HISTORY_SHELF
  }

  list.before(bar, shelf)
  const live = h('span', { class: 'cnys-hist__live', role: 'status' })
  list.after(empty, live)

  // Going back from a title returns to the same view at the same place; a new visit starts from the top.
  const KEY = 'cnys-history-view'
  let restore = 0
  try {
    const saved = performance.getEntriesByType('navigation')[0]?.type !== 'navigate' && JSON.parse(sessionStorage.getItem(KEY) || 'null')
    if (saved) {
      if (['all', 'next', 'fresh'].includes(saved.state)) state = saved.state
      if (present.some(([key]) => key === saved.kind)) kind = saved.kind
      query = search.value = typeof saved.query === 'string' ? saved.query : ''
      restore = +saved.y || 0
    }
  } catch {}
  // The place is the one spy() saw last: reading scrollY on the way out would lay the long page out anew
  // and hold the next page back.
  let lastY = 0
  window.addEventListener('pagehide', () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ state, kind, query, y: lastY }))
    } catch {}
  })

  // «Досмотреть» holds what the shelf holds, its «Показать все» opens it: the extension's own records
  // (item.part) come later, and apply() runs again once they are read.
  function matches(item, by) {
    return (
      !item.gone &&
      (by.state === 'all' || (by.state === 'next' ? waiting(item) : item.state === by.state && !item.watched)) &&
      (!by.kind || item.kind === by.kind) &&
      (!by.query || item.search.includes(by.query))
    )
  }

  function apply() {
    let total = 0
    let filled = 0
    for (const group of groups) {
      let visible = 0
      let day = null
      for (const item of group.items) {
        const show = matches(item, { state, kind, query })
        item.row.hidden = !show
        if (!show) continue
        visible++
        // The day is said once, on its first row in view.
        const key = item.date?.getTime() ?? 0
        item.row.classList.toggle('is-day', key !== day)
        day = key
      }
      group.node.hidden = !visible
      group.count.textContent = visible
      total += visible
      if (visible) filled++
    }
    empty.hidden = total > 0
    // A sparse view — a row or two to a month — reads better as one list: the months fold, and each row
    // says its own date.
    root.classList.toggle('cnys-history-flat', total < filled * 3)

    // A number on a view is what the view would show with the kind and the search kept.
    for (const node of $$('.cnys-chip', views)) {
      const count = items.filter(item => matches(item, { state: node.dataset.state, kind, query })).length
      $('small', node).textContent = count
      node.classList.toggle('is-active', node.dataset.state === state)
      node.setAttribute('aria-pressed', String(node.dataset.state === state))
      node.classList.toggle('is-empty', !count)
    }
    kinds.label.textContent = kind ? HISTORY_KINDS[kind] : 'Все типы'
    kinds.button.classList.toggle('is-set', !!kind)
    months.wrap.hidden = !total
    // The shelf is the head of the whole history; a filter or a search asks for the list.
    shelf.hidden = state !== 'all' || !!kind || !!query || !shelfTrack.childElementCount
    // The month in view is measured with the next frame, which lays the page out anyway: measured here,
    // the page would be laid out twice.
    spyLater()
  }

  search.addEventListener('input', () => {
    query = search.value.trim().toLowerCase()
    apply()
  })
  views.addEventListener('click', event => {
    const node = event.target.closest('.cnys-chip')
    if (!node) return
    state = node.dataset.state
    apply()
  })
  reset.addEventListener('click', () => {
    state = 'all'
    kind = ''
    query = search.value = ''
    apply()
  })
  // «/» goes to the search from anywhere on the page, Escape clears it. The key is matched by its place
  // too: on the Russian layout it types «.».
  document.addEventListener('keydown', event => {
    const slash = event.key === '/' || (event.code === 'Slash' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey)
    if (slash && !/^(input|textarea|select)$/i.test(event.target.tagName) && !event.target.isContentEditable) {
      event.preventDefault()
      search.focus()
    } else if (event.key === 'Escape' && event.target === search && search.value) {
      query = search.value = ''
      apply()
    }
  })

  // The rows start under the band: its height, for the stops of a jump. The observer tells it with the
  // first frame and on every change, without a layout of its own.
  new ResizeObserver(([entry]) => root.style.setProperty('--hist-bar-h', `${Math.round(entry.borderBoxSize[0].blockSize)}px`)).observe(bar)

  // Where a month starts on the page: its heading, or its first row when the months are folded.
  const anchor = group =>
    root.classList.contains('cnys-history-flat') ? group.items.find(item => !item.row.hidden)?.row || group.node : group.node

  // The month in view, named on the band.
  function spy() {
    lastY = Math.round(window.scrollY)
    // Stuck under the header, the band paints up to the top edge of the window; before that the page's
    // heading stands above it.
    bar.classList.toggle('is-stuck', lastY > 0 && bar.getBoundingClientRect().top <= parseFloat(getComputedStyle(bar).top) + 1)
    const line = Math.max(bar.getBoundingClientRect().bottom, 0) + 24
    current = null
    for (const group of groups) {
      if (group.node.hidden) continue
      if (!current) current = group
      if (anchor(group).getBoundingClientRect().top <= line) current = group
      else break
    }
    months.label.textContent = current ? current.label : ''
  }
  let ticking = false
  function spyLater() {
    if (ticking) return
    ticking = true
    requestAnimationFrame(() => {
      ticking = false
      spy()
    })
  }
  window.addEventListener('scroll', spyLater, { passive: true })

  function jump(group) {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // The first month of the list is the top of the page itself.
    if (group === groups.find(each => !each.node.hidden)) window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    else {
      // The header leaves on the way down and comes back on the way up; the stop is counted for the header
      // as it will be when the page gets there.
      root.classList.toggle('cnys-head-away', anchor(group).getBoundingClientRect().top > 0)
      anchor(group).scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
    }
    // The keyboard goes with the page: to the month's heading, or to its first title when the months fold.
    const flat = root.classList.contains('cnys-history-flat')
    const target = flat ? $('.cnys-hist__title', group.items.find(item => !item.row.hidden)?.row || group.node) : group.node
    target?.focus({ preventScroll: true })
  }

  // ---------- Actions ----------
  // The site asks through the browser's own dialog. Marking as watched can be undone with the same
  // button, so it needs no question; deleting cannot, and asks on the row itself.
  // What an action did is said aloud too: a failure on its row is seen, not heard, and a deleted row
  // leaves nothing to read.
  // Emptied first, so the same words said twice are heard twice. A task, not a frame: a tab out of sight
  // draws no frames, and the words would wait for it to come back.
  const say = message => {
    live.textContent = ''
    setTimeout(() => (live.textContent = message))
  }
  const fail = (item, message) => {
    item.row.classList.remove('is-busy')
    const words = message || 'Не получилось. Попробуйте ещё раз.'
    const note = h('span', { class: 'cnys-hist__error', text: words })
    item.status.append(note)
    say(words)
    setTimeout(() => note.remove(), HISTORY_ERROR_MS)
  }

  // The buttons of the question carry it for a screen reader. Escape keeps the entry; the keyboard goes
  // back to the × it came from.
  let asked = 0
  const confirmDrop = item => {
    if ($('.cnys-hist__ask', item.row)) return
    const id = `cnys-hist-ask-${++asked}`
    const yes = h('button', { class: 'cnys-btn cnys-hist__yes', type: 'button', 'aria-describedby': id, text: 'Удалить' })
    const no = h('button', { class: 'cnys-btn cnys-btn--ghost', type: 'button', 'aria-describedby': id, text: 'Оставить' })
    const ask = h('div', { class: 'cnys-hist__ask' }, [h('span', { id, text: 'Удалить из истории?' }), h('div', {}, [no, yes])])
    const close = back => {
      const inside = ask.contains(document.activeElement)
      ask.remove()
      if (back && inside) item.drop.focus()
    }
    no.addEventListener('click', () => close(true))
    ask.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close(true)
    })
    // The pointer leaving the row takes the question away, and leaves the row unmarked.
    item.row.addEventListener('mouseleave', () => close(false), { once: true })
    yes.addEventListener('click', () => {
      close(true)
      item.row.classList.add('is-busy')
      post('cdn_saves_remove.php', item.id)
        .then(answer => {
          if (answer?.success !== true) return fail(item, answer?.message)
          // The keyboard was on the row that goes: it moves to the next row in view, or the one above.
          const index = items.indexOf(item)
          const shown = other => !other.gone && !other.row.hidden && other !== item
          const neighbour = items.slice(index + 1).find(shown) || items.slice(0, index).reverse().find(shown)
          const focused = item.row.contains(document.activeElement)
          item.gone = true
          item.row.remove()
          say(`«${item.title}» удалено из истории`)
          // The counter of the history in the profile menu is the site's; it goes down with the entry.
          const counter = $('.b-tophead__contwatch .count')
          const left = parseInt(text(counter), 10)
          if (counter && left > 0) counter.textContent = left - 1
          paintShelf()
          apply()
          if (focused) (neighbour ? $('.cnys-hist__title', neighbour.row) : search).focus()
        })
        .catch(() => fail(item))
    })
    item.row.append(ask)
    no.focus()
  }

  // One listener for the whole list: a click on a row's empty parts opens the title, its buttons act.
  // The empty parts answer a held Ctrl, ⌘ or Shift and the middle button as a link does: with a new tab.
  const rowOf = event => !event.target.closest('a, button, .cnys-hist__ask') && byRow.get(event.target.closest('.b-videosaves__list_item'))
  list.addEventListener('mousedown', event => {
    // The middle button would start the browser's scrolling by dragging instead.
    if (event.button === 1 && rowOf(event)) event.preventDefault()
  })
  list.addEventListener('auxclick', event => {
    const item = event.button === 1 && rowOf(event)
    if (item) window.open(item.target, '_blank')
  })
  list.addEventListener('click', event => {
    const item = byRow.get(event.target.closest('.b-videosaves__list_item'))
    if (!item) return
    const act = event.target.closest('.cnys-hist__act')
    if (!act) {
      if (!rowOf(event)) return
      if (event.ctrlKey || event.metaKey || event.shiftKey) window.open(item.target, '_blank')
      else location.href = item.target
      return
    }
    if (!item.id || item.row.classList.contains('is-busy')) return
    event.preventDefault()
    if (act.classList.contains('cnys-hist__act--drop')) return confirmDrop(item)

    item.row.classList.add('is-busy')
    post('cdn_saves_view.php', item.id)
      .then(answer => {
        if (answer?.success !== true) return fail(item, answer?.message)
        item.row.classList.remove('is-busy')
        item.watched = !item.watched
        showSeen(item)
        say(item.watched ? `«${item.title}»: просмотрено, без уведомлений` : `«${item.title}»: снова ждёт новых серий`)
        paintShelf()
        apply()
      })
      .catch(() => fail(item))
  })

  apply()

  // Where the viewer stopped inside a film or an episode: the extension's own record, when it has one
  // for this very episode. Then the shelf, and only then the place of the last visit: the shelf moves
  // what is under it.
  return own
    .then(records => {
      for (const item of items) {
        const record = records[item.path]
        if (!record?.duration || !(record.time > 30)) continue
        if (item.season && (String(record.season) !== item.season || String(record.episode) !== item.episode)) continue
        item.part = Math.min(1, record.time / record.duration)
        // The place, under the episode it belongs to: a bar and the time left. A film left unfinished
        // carries the time on the shelf too.
        const left = item.part < HISTORY_DONE ? timeLeft(record.duration - record.time) : ''
        if (item.state === 'done') item.left = left
        item.info.append(
          h('span', { class: 'cnys-hist__place' }, [
            h('span', { class: 'cnys-hist__meter' }, [h('i', { style: `width: ${Math.round(item.part * 100)}%` })]),
            left ? h('small', { text: left }) : null,
          ]),
        )
      }
    })
    .catch(() => {})
    .finally(() => {
      paintShelf()
      apply()
      if (restore) requestAnimationFrame(() => window.scrollTo(0, restore))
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

// Avatar: the file field under the camera mark has no name of its own.
run('settings avatar', () => {
  $('.b-user__settings input#choose-avatar')?.setAttribute('aria-label', 'Сменить аватар')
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

  // The pencil of a section is a bare span the site listens to for clicks: it becomes a button the
  // keyboard reaches, also on a section added later.
  const mark = () => {
    for (const edit of $$('.edit-cat:not([role])', side)) {
      edit.setAttribute('role', 'button')
      edit.setAttribute('tabindex', '0')
      edit.setAttribute('aria-label', 'Изменить раздел')
    }
  }
  mark()
  new MutationObserver(mark).observe(side, { childList: true, subtree: true })
  side.addEventListener('keydown', event => {
    const edit = event.target.closest?.('.edit-cat')
    if (!edit || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    edit.click()
  })
})

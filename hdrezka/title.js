// Title page (film, series): first screen with the poster, the facts and the actions; watch zone; reviews.

const TITLE = {
  name: () => text($('.b-post__title h1')),
  poster: () => $('.b-sidecover img')?.getAttribute('src') || '',
}

// The extension's record of this title, asked for as the page starts: it is in before the first screen
// is built, so the resume label stands in the first frame and the buttons after it do not move.
const TITLE_RECORD = TITLE_URL.test(location.pathname) ? History.get(pagePath()) : null

// An invitation to watch together (room.js), offered on the first screen too: the card on the player is
// a screen below where the viewer lands. false leaves the invitation to the player's card and pill.
const INVITE_HERO_ON = true
// The link's form: #cnys=<code> (room.js's ROOM_HASH); #cnys= with anything else is a link cut short.
const INVITE_LINK = /^#cnys=[\w-]{16,64}$/
const CUT_INVITE_LINK = /^#cnys=/
// The room's state as room.js keeps it on <html> (its STATE_MARK): 'invite' while the invitation waits.
const ROOM_STATE_ATTR = 'data-cnys-room'
// The invitation's room in one line, as room.js heard it before the press (its PEEK_MARK).
const ROOM_PEEK_ATTR = 'data-cnys-room-peek'
const INVITE_WORDS = 'Приглашение в комнату'

// The watch stage: #player, one window tall, with the choice rows and the video (title.css).
const stageNode = () => $('#player.b-player')

// Where the page stops for watching: the top of the stage at the top of the window.
function watchScrollTop() {
  const stage = stageNode()
  return stage ? Math.round(stage.getBoundingClientRect().top + window.scrollY) : null
}

function scrollToPlayer() {
  const top = watchScrollTop()
  if (top == null) return
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top, behavior: calm ? 'auto' : 'smooth' })
}

function infoRows() {
  const rows = {}
  for (const row of $$('.b-post__info > tbody > tr')) {
    const label = text($('h2', row)).toLowerCase()
    if (label) rows[label] = row
  }
  return rows
}

// The value cell of an info row: the second cell, or the row itself for the cast (label and names share a cell).
const valueCell = row => $('td:nth-child(2)', row) || row

function buildFirstScreen() {
  const anchors = need('title', {
    title: '.b-post__title',
    table: '.b-post__infotable',
    cover: '.b-sidecover',
    info: '.b-post__info',
  })
  if (!anchors) return

  const poster = TITLE.poster()
  const rows = infoRows()
  const used = []
  const take = label => {
    const row = rows[label]
    if (row) used.push(row)
    return row ? valueCell(row) : null
  }

  // Facts line: year · country · genres · duration · age · quality · status
  const facts = h('p', { class: 'cnys-title__facts' })
  const addFact = node => node && facts.append(node)
  // A list longer than the facts line shows stays whole in the details: what is cut here is not lost.
  const linksOf = (label, limit) => {
    const row = rows[label]
    const links = row ? $$('a', valueCell(row)) : []
    if (!links.length) return null
    if (links.length <= limit) used.push(row)
    return h('span', {}, joinNodes(links.slice(0, limit).map(a => a.cloneNode(true))))
  }

  const date = take('дата выхода')
  const yearLink = date && $('a', date)
  if (yearLink) {
    const year = yearLink.cloneNode(true)
    year.textContent = text(yearLink).replace(/\s*года?$/, '')
    addFact(year)
  } else if (date) {
    addFact(h('span', { text: text(date) }))
  }
  addFact(linksOf('страна', 2))
  addFact(linksOf('жанр', 3))
  const duration = take('время')
  if (duration) addFact(h('span', { text: text(duration) }))
  const age = take('возраст')
  if (age) addFact(h('span', { class: 'cnys-title__age', text: text($('.bold', age) || age), title: text(age) }))
  const quality = take('в качестве')
  if (quality) addFact(h('span', { text: text(quality) }))
  const status = $('.b-post__infolast')
  if (status && text(status)) addFact(h('span', { text: text(status) }))

  // Ratings
  const rates = h('div', { class: 'cnys-title__rates' })
  const ratings = take('рейтинги')
  for (const item of ratings ? $$('.b-post__info_rates', ratings) : []) {
    const value = text($('.bold', item))
    const source = $('a', item)
    if (!value) continue
    rates.append(
      h(source ? 'a' : 'span', {
        class: 'cnys-rate cnys-rate--chip',
        'data-tone': rateTone(value),
        href: source?.getAttribute('href'),
        target: source ? '_blank' : null,
        rel: source ? 'nofollow noopener' : null,
        title: `Голосов: ${text($('i', item)).replace(/[()]/g, '')}`,
      }, [h('span', { text: text(source) || 'Оценка' }), h('b', { text: value })]),
    )
  }
  const siteRating = text($('.b-post__rating .num'))
  if (siteRating) {
    rates.append(
      h('span', {
        class: 'cnys-rate cnys-rate--chip',
        'data-tone': rateTone(siteRating),
        title: `Оценка зрителей HDRezka. Голосов: ${text($('.b-post__rating .votes')).replace(/[()]/g, '')}`,
      }, [h('span', { text: 'HDRezka' }), h('b', { text: siteRating })]),
    )
  }

  // Actions
  const watch = h('button', { class: 'cnys-btn cnys-btn--primary', type: 'button', html: `${ICON.play}<span>Смотреть</span>` })
  watch.addEventListener('click', () => {
    scrollToPlayer()
    window.postMessage({ cnys: 'play' }, location.origin)
  })

  // The page that carries the player's holder gets the room button at once, so the buttons after it do
  // not move when the player starts; the region stub has no holder and keeps the button hidden.
  const playable = $('.b-player > #cdnplayer-container') && !$('.b-player__restricted')
  const together = h('button', {
    class: 'cnys-btn cnys-btn--ghost cnys-title__together',
    type: 'button',
    hidden: playable ? null : '',
    html: `${ICON.together}<span>Смотреть вместе</span>`,
  })
  together.addEventListener('click', () => {
    scrollToPlayer()
    window.postMessage({ cnys: 'room-on' }, location.origin)
  })

  const actions = h('div', { class: 'cnys-title__actions' }, [watch, together])
  const invite = INVITE_HERO_ON ? inviteOnFirstScreen(watch, together) : null

  const trailer = $('.b-sidelinks__link.show-trailer')
  if (trailer) {
    trailer.classList.add('cnys-btn', 'cnys-btn--ghost')
    trailer.innerHTML = `${ICON.trailer}<span>Трейлер</span>`
    actions.append(trailer)
  }

  // «В закладки» needs an account: the site renders a template placeholder for guests.
  const favourite = $('.b-sideactions__fav')
  if (favourite && isSignedIn()) {
    favourite.classList.add('cnys-title__fav')
    const button = $('.add-favorite', favourite)
    if (button) {
      button.classList.add('cnys-btn', 'cnys-btn--ghost')
      if (/^Добавить/.test(text(button))) button.innerHTML = `${ICON.bookmark}<span>В закладки</span>`
    }
    actions.append(favourite)
  }

  // Assemble. Site nodes are moved, so their listeners and ids stay.
  const description = $('.b-post__description')
  const main = h('div', { class: 'cnys-title__main' }, [
    anchors.title,
    $('.b-post__origtitle'),
    facts.childNodes.length ? facts : null,
    rates.childNodes.length ? rates : null,
    invite,
    actions,
    description,
  ])

  const hero = h('section', { class: 'cnys-title' }, [
    // The id is the morph's anchor (morph.js): the first frame waits for it.
    h('div', { class: 'cnys-title__poster', id: 'cnys-poster' }, [anchors.cover]),
    main,
  ])
  if (poster) hero.style.setProperty('--poster', `url("${poster}")`)

  anchors.table.before(hero)
  used.forEach(row => row.classList.add('cnys-used'))
  // The labels of the details are the site's h2: they would stand in the outline beside the sections.
  for (const label of $$('h2', anchors.info)) label.setAttribute('role', 'none')
  document.documentElement.classList.add('cnys-title-ready')

  // The room button appears once the player exists: without it there is nothing to sync.
  const reveal = () => {
    if (!$('#oframecdnplayer')) return false
    together.hidden = false
    return true
  }
  if (!playable && !reveal()) {
    const zone = $('#player')
    if (zone) {
      const observer = new MutationObserver(() => reveal() && observer.disconnect())
      observer.observe(zone, { childList: true, subtree: true })
      setTimeout(() => observer.disconnect(), 15000)
    }
  }

  // Resume label from the extension's own record.
  ;(TITLE_RECORD || History.get(pagePath())).then(record => {
    if (!record) return
    const label = record.season
      ? `Продолжить: ${record.season} сезон, ${record.episode} серия`
      : record.time > 60
        ? `Продолжить с ${formatTime(record.time)}`
        : ''
    if (label) $('span', watch).textContent = label
  })
}

// The line above the actions for a page opened by an invitation. While it waits, «Присоединиться» takes
// the place and the fill of «Смотреть»; once the viewer joins or declines (room.js's state), the actions
// are as on any page. The line names the room as room.js heard it («Приглашение в комнату · 2 участника ·
// 12:30»; its time runs, so the line is no live region). A link cut short says so: it opens no room.
// Returns the line, or null when the address carries no invitation.
function inviteOnFirstScreen(watch, together) {
  const hash = location.hash
  if (!CUT_INVITE_LINK.test(hash)) return null
  const cut = !INVITE_LINK.test(hash)
  const line = h('p', {
    class: 'cnys-title__invite',
    'data-tone': cut ? 'warn' : null,
    text: cut ? 'Ссылка-приглашение неполная' : INVITE_WORDS,
  })
  if (cut) return line

  const label = $('span', together)
  const usual = label.textContent
  const root = document.documentElement
  // Until room.js says otherwise (it runs once the player is built), the address is the invitation.
  const show = () => {
    const waiting = (root.getAttribute(ROOM_STATE_ATTR) || 'invite') === 'invite'
    const peek = root.getAttribute(ROOM_PEEK_ATTR)
    line.hidden = !waiting
    line.textContent = peek ? `${INVITE_WORDS} · ${peek}` : INVITE_WORDS
    label.textContent = waiting ? 'Присоединиться' : usual
    together.classList.toggle('cnys-btn--primary', waiting)
    together.classList.toggle('cnys-btn--ghost', !waiting)
    watch.classList.toggle('cnys-btn--primary', !waiting)
    watch.classList.toggle('cnys-btn--ghost', waiting)
  }
  show()
  new MutationObserver(show).observe(root, { attributes: true, attributeFilter: [ROOM_STATE_ATTR, ROOM_PEEK_ATTR] })
  return line
}

function joinNodes(nodes, separator = ', ') {
  const out = []
  nodes.forEach((node, index) => {
    if (index) out.push(separator)
    out.push(node)
  })
  return out
}

// The deck: what is being watched, in one line under the video. The site lays the choices out as rows of
// buttons — every voice-over, every season, every episode, dozens above the video. Here each choice is
// one control that names the current value and opens the site's own list as a sheet:
//   «Озвучка  Дубляж ▾»   and   «‹  2 сезон, 3 серия ▾  ›»
// The lists are moved into the sheets, not rebuilt: the site listens for clicks on #player and on the
// voice-over list themselves, so its handlers go on working, and it may redraw the lists as it likes.
// The arrows step to the neighbouring episode and go on playing.
// Without the anchors the deck is not built: cnys-nodeck leaves the site's rows in place (title.css).
// A switch to another voice-over or episode. The site marks the option active at once and loads the new
// file after; the wait is for the player's video to have another source with a frame ready, or for the
// time to be up. A play sent before the file is there is lost, so a play goes at the end of the wait, as
// long as the option did become active.
// While the new file loads, the player says so (player.css, cnys-switching): the old frame dims under a
// turning ring with the coming choice written under it. The same wait ends both.
let switchWait = 0

function switchTo(option, { play = false } = {}) {
  const root = document.documentElement
  // A refused title (refused.js): the site sends no file for the new choice, and a link of the viewer's
  // own goes on playing. Nothing to wait for.
  if (root.classList.contains('cnys-refused')) return
  const started = Date.now()
  const video = () => $('#oframecdnplayer video')
  const before = video()?.currentSrc || ''
  // The site redraws the list of voice-overs on a switch: the pressed item may be replaced by a new one.
  const id = option.dataset.translator_id
  const isActive = () =>
    option.classList.contains('active') || (!!id && !!$(`.b-translator__item.active[data-translator_id="${id}"]`))
  const name = id
    ? `Озвучка: ${option.getAttribute('title') || text(option)}`
    : `${option.dataset.episode_id} серия`
  // The coming choice is set on the stage, which holds the player whatever the site rebuilds inside it:
  // a variable changed on <html> restyles every node of the page (20 ms here, 2 on the stage).
  const stage = stageNode() || root
  stage.style.setProperty('--cnys-switching', JSON.stringify(name))
  root.classList.add('cnys-switching')

  clearInterval(switchWait)
  const wait = (switchWait = setInterval(() => {
    const active = isActive()
    const v = video()
    const ready = active && v && v.currentSrc && v.currentSrc !== before && v.readyState >= 2
    const late = Date.now() - started > 8000
    if (!ready && !late) return
    clearInterval(wait)
    root.classList.remove('cnys-switching')
    stage.style.removeProperty('--cnys-switching')
    if (play && active) window.postMessage({ cnys: 'play' }, location.origin)
  }, 150))
}

function setupDeck() {
  const stage = stageNode()
  if (!stage) return
  const root = document.documentElement
  const voices = $('.b-translators__block')
  const seasons = $('#simple-seasons-tabs', stage)
  const episodes = $('#simple-episodes-tabs', stage)

  const picks = []
  // Where the page stood when a sheet opened; null while every sheet is shut.
  let openedAt = null
  const close = () => {
    openedAt = null
    for (const pick of picks) {
      pick.node.classList.remove('is-open')
      pick.button.setAttribute('aria-expanded', 'false')
    }
  }
  const optionSelector = '.b-translator__item, .b-simple_season__item, .b-simple_episode__item'
  // The site's options are bare list items: here they can be reached and pressed from the keyboard. One
  // Tab stop per list (the focused option, else the current one), the arrows move inside it: Tab no longer
  // walks every episode before it leaves the sheet.
  const prepare = pick => {
    for (const list of $$('.b-translators__list, .b-simple_seasons__list, .b-simple_episodes__list', pick.sheet)) {
      const options = $$(optionSelector, list)
      const stop = options.find(o => o === document.activeElement) || options.find(o => o.classList.contains('active')) || options[0]
      for (const option of options) {
        const index = option === stop ? 0 : -1
        if (option.tabIndex !== index) option.tabIndex = index
        if (option.getAttribute('role') !== 'button') option.setAttribute('role', 'button')
      }
    }
  }
  const open = pick => {
    close()
    openedAt = window.scrollY
    pick.node.classList.add('is-open')
    pick.button.setAttribute('aria-expanded', 'true')
    prepare(pick)
    // The current value in the middle of the sheet, without moving the page.
    const current = $('.b-simple_episode__item.active', pick.sheet) || $('.active', pick.sheet)
    if (current) {
      const box = pick.sheet.getBoundingClientRect()
      const at = current.getBoundingClientRect()
      pick.sheet.scrollTop += at.top + at.height / 2 - (box.top + box.height / 2)
      current.focus({ preventScroll: true })
    }
  }
  const makePick = (name, title) => {
    const button = h('button', {
      class: 'cnys-pick__button',
      type: 'button',
      title,
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
    })
    const sheet = h('div', { class: 'cnys-pick__sheet' })
    const node = h('div', { class: `cnys-pick cnys-pick--${name}` }, [button, sheet])
    const pick = { node, button, sheet }
    button.addEventListener('click', () => (node.classList.contains('is-open') ? close() : open(pick)))
    // Tab out of the sheet closes it, as it closes the player's settings; the focus lost to nowhere (the
    // site redrawing the list under it) does not.
    node.addEventListener('focusout', event => {
      if (node.classList.contains('is-open') && event.relatedTarget && !node.contains(event.relatedTarget)) close()
    })
    picks.push(pick)
    return pick
  }

  const deck = h('div', { class: 'cnys-deck' })

  const voice = voices && makePick('voice', 'Выбрать озвучку')
  if (voice) {
    voice.sheet.append(voices)
    deck.append(voice.node)
  }

  let episode = null
  let previous = null
  let next = null
  if (seasons || episodes) {
    // One season leaves nothing to choose but the episode: the button says so.
    const manySeasons = !!seasons && $$('.b-simple_season__item', seasons).length > 1
    episode = makePick('episode', manySeasons ? 'Выбрать сезон и серию' : 'Выбрать серию')
    episode.sheet.append(...[seasons, episodes].filter(Boolean))
    previous = h('button', { class: 'cnys-pick__step', type: 'button', title: 'Предыдущая серия · Ctrl + ←', 'aria-label': 'Предыдущая серия', html: ICON.left })
    next = h('button', { class: 'cnys-pick__step', type: 'button', title: 'Следующая серия · Ctrl + →', 'aria-label': 'Следующая серия', html: ICON.right })
    episode.button.before(previous)
    episode.button.after(next)
    deck.append(episode.node)

    // The neighbouring episode: pressed as the viewer would press it, then played once the site has switched.
    const step = direction => () => {
      const current = $('.b-simple_episode__item.active', stage)
      const target = direction > 0 ? current?.nextElementSibling : current?.previousElementSibling
      if (!target) return
      target.click()
      switchTo(target, { play: true })
    }
    previous.addEventListener('click', step(-1))
    next.addEventListener('click', step(1))
  }

  stage.append(deck)
  root.classList.add('cnys-deck-ready')

  // The room button in the window's corner: a stage without the player's holder, the button still in the
  // body (room.js puts it into the player's bar when there is one). The deck makes room for it (title.css).
  // The body's own children are watched: room.js puts the button there and takes it away.
  const corner = () =>
    root.classList.toggle('cnys-room-corner', !$('.b-player > #cdnplayer-container') && !!$('body > .cnys-room'))
  new MutationObserver(corner).observe(document.body, { childList: true })
  corner()

  // The deck lives in the player's bar (player.js leaves a slot for it), with the other controls of what
  // is playing, and goes with the player into full screen. Until the player is there, or if it is
  // rebuilt, the deck stands under the video, so the choice is never lost.
  const place = () => {
    corner()
    const slot = $('#oframecdnplayer .cnys-pl__deck')
    if (slot) {
      if (deck.parentNode !== slot) slot.append(deck)
    } else if (!deck.isConnected || deck.parentNode !== stage) {
      stage.append(deck)
    }
    root.classList.toggle('cnys-deck-in-player', !!slot)
  }
  place()
  document.addEventListener('cnys-player-ready', place)
  // The site replaces the player's frame when it loads another file; the slot goes with it.
  const holder = $('#cdnplayer', stage)
  if (holder) new MutationObserver(place).observe(holder, { childList: true })

  // The controls say what is on. The site moves .active and redraws the lists on its own schedule.
  const label = (button, name, value) => {
    const html = `${name ? `<span class="cnys-pick__label">${name}</span>` : ''}<span class="cnys-pick__value"></span>${ICON.down}`
    if (button.dataset.shape !== name) {
      button.innerHTML = html
      button.dataset.shape = name
    }
    const slot = $('.cnys-pick__value', button)
    if (slot.textContent !== value) slot.textContent = value
  }
  const render = () => {
    for (const pick of picks) if (pick.node.classList.contains('is-open')) prepare(pick)
    // The site marks what is on with a class only; a screen reader is told too.
    for (const option of $$(optionSelector, deck)) {
      const on = option.classList.contains('active')
      if (on !== option.hasAttribute('aria-current')) on ? option.setAttribute('aria-current', 'true') : option.removeAttribute('aria-current')
    }
    if (voice) {
      const options = $$('.b-translator__item', voice.sheet)
      const current = options.find(option => option.classList.contains('active')) || options[0]
      label(voice.button, 'Озвучка', current ? current.getAttribute('title') || text(current) : '')
      // One voice-over is not a choice.
      voice.node.hidden = options.length < 2
    }
    if (episode) {
      const seasonItems = $$('.b-simple_season__item', episode.sheet)
      const season = seasonItems.find(item => item.classList.contains('active'))
      const current = $('.b-simple_episode__item.active', episode.sheet)
      const parts = []
      if (season && seasonItems.length > 1) parts.push(`${season.dataset.tab_id} сезон`)
      if (current) parts.push(`${current.dataset.episode_id} серия`)
      if (parts.length) label(episode.button, '', parts.join(', '))
      episode.node.hidden = !$('.b-simple_episode__item', episode.sheet)
      episode.sheet.classList.toggle('is-one-season', seasonItems.length < 2)
      previous.disabled = !current?.previousElementSibling
      next.disabled = !current?.nextElementSibling
    }
  }
  let queued = false
  new MutationObserver(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      render()
    })
  }).observe(deck, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
  render()

  // A voice-over or an episode is a decision: the sheet closes. A season only turns the page of episodes.
  // A chosen episode plays, as the arrows do; a new voice-over goes on playing if the film was playing.
  // Read on the way down: the site's own handler on the list of voice-overs marks the choice active
  // before the click would reach the deck.
  deck.addEventListener(
    'click',
    event => {
      const option = event.target.closest('.b-translator__item, .b-simple_episode__item')
      if (!option) return
      close()
      if (option.classList.contains('active')) return
      const video = $('#oframecdnplayer video')
      switchTo(option, { play: option.matches('.b-simple_episode__item') || (!!video && !video.paused) })
    },
    true,
  )
  deck.addEventListener('keydown', event => {
    const option = event.target.closest?.(optionSelector)
    // Inside the player, the keys of the deck are the deck's: the player's own shortcuts (Space, the
    // arrows) must not act on them too.
    if ([' ', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) event.stopPropagation()
    if (event.key === 'Escape') {
      const pick = picks.find(pick => pick.node.classList.contains('is-open'))
      close()
      pick?.button.focus()
      return
    }
    if (!option) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      option.click()
    }
    // ← → go one option, ↑ ↓ one row: a row of the grid of seasons and episodes, one option in the list of
    // voice-overs (a list has no grid columns).
    const list = [...option.parentElement.children]
    const columns = getComputedStyle(option.parentElement).gridTemplateColumns.split(' ').filter(c => c !== 'none').length || 1
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key]
    const target = by && list[list.indexOf(option) + by]
    if (target) {
      event.preventDefault()
      option.tabIndex = -1
      target.tabIndex = 0
      target.focus()
    }
  })
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest?.('.cnys-pick')) close()
  })
  // The page left the stage: the sheet goes. A few pixels are not leaving — the player nudges the page
  // while it reloads. With no sheet open the scroll is not read: read at every scroll event, it laid the
  // page out again and again.
  window.addEventListener('scroll', () => openedAt != null && Math.abs(window.scrollY - openedAt) > 40 && close(), { passive: true })
}

// The site's rows come back if the deck fails: nothing of the choice may be lost.
function buildDeck() {
  try {
    setupDeck()
  } catch (error) {
    document.documentElement.classList.add('cnys-nodeck')
    throw error
  }
}

function setupRelated() {
  const holder = $('.b-sidelist__holder')
  const heading = holder?.previousElementSibling
  if (heading?.classList.contains('b-sidetitle')) heading.textContent = 'Похожее'

  const schedule = $('.b-post__schedule .b-sidetitle')
  if (schedule) schedule.textContent = 'График выхода серий'

  // The site draws the section titles as divs: here they are the page's headings, under the h1.
  for (const title of $$('.b-sidetitle')) {
    title.setAttribute('role', 'heading')
    title.setAttribute('aria-level', '2')
  }

  setupSchedule()
}

// The schedule's controls — «свернуть», «загрузить еще серии», «Показать полный график» — are bare spans
// and divs that take only the mouse: here they take the keyboard too. The site adds rows and blocks as
// they load, so the controls that come with them are prepared as they appear.
function setupSchedule() {
  const board = $('.b-post__schedule')
  if (!board) return
  const controls = '.b-post__schedule_block_title .act, .b-post__schedule_table .load-more span, .b-post__schedule_more .title'
  const prepare = () => {
    for (const control of $$(controls)) {
      if (control.tabIndex === 0) continue
      control.tabIndex = 0
      control.setAttribute('role', 'button')
    }
  }
  prepare()
  new MutationObserver(prepare).observe(board, { childList: true, subtree: true })
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const control = event.target.closest?.(controls)
    if (!control) return
    event.preventDefault()
    control.click()
  })
}

// Reviews: a readable column, the first five on screen, the rest on demand.
function setupReviews() {
  const list = $('#hd-comments-list')
  if (!list) return

  const heading = $('#addcomment-title')
  const total = text($('#comments-list-button em'))
  if (heading) {
    heading.textContent = total ? `Отзывы: ${total}` : 'Отзывы'
    heading.setAttribute('role', 'heading')
    heading.setAttribute('aria-level', '2')
  }

  // The site fills the list after load, so the fold is set up front; the button shows itself (CSS :has)
  // once there are more than five reviews. It unfolds the rest of this page; the site's pages stay below.
  list.classList.add('is-folded')
  const more = h('button', { class: 'cnys-btn cnys-btn--ghost cnys-reviews-more', type: 'button', text: 'Показать ещё' })
  more.addEventListener('click', () => {
    list.classList.remove('is-folded')
    more.remove()
  })
  list.after(more)

  // The site loads pages of reviews and opens reply forms in place, so new nodes are tidied as they come.
  tidyReviews()
  new MutationObserver(tidyReviews).observe(list, { childList: true, subtree: true })
  const form = $('#comments-form')
  if (form) new MutationObserver(tidyReviews).observe(form, { childList: true, subtree: true })

  // The actions are bare spans that take only the mouse: here Enter and Space press them too.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const control = event.target.closest?.(REVIEW_CONTROLS)
    if (!control) return
    event.preventDefault()
    control.click()
  })
}

const REVIEW_CONTROLS = '.b-comment__quoteuser, .b-comment__like_it, .b-comment__report, .bb-panel .bb-btn'
const REVIEW_LABELS = { 'b-comment__like_it': 'Поддерживаю', 'b-comment__report': 'Пожаловаться' }

// One review's head reads «Имя · 5 декабря, 23:48»: the site's comma and «оставлен» go, and so does the
// year when it is this one. A review with no photo shows the first letter of the name instead of the
// site's «HD REZKA» stub.
function tidyReviews() {
  for (const comment of $$('#hd-comments-list .b-comment:not([data-cnys-tidy])')) {
    comment.dataset.cnysTidy = ''
    const info = $('.info', comment)
    if (info) {
      for (const node of [...info.childNodes]) {
        if (node.nodeType === Node.TEXT_NODE && /^\s*,\s*$/.test(node.textContent)) node.remove()
      }
    }
    const date = $('.date', comment)
    if (date) {
      const full = date.textContent.trim()
      let short = full.replace(/^оставлен\s+/i, '')
      const parts = short.match(/^(\d{1,2} \S+) (\d{4}) (\d{1,2}:\d{2})$/)
      if (parts) short = (Number(parts[2]) === new Date().getFullYear() ? parts[1] : `${parts[1]} ${parts[2]}`) + ', ' + parts[3]
      date.textContent = short
      date.title = full
    }
    const ava = $('.ava', comment)
    const photo = $('img', ava || comment)
    const name = text($('.name', comment))
    if (ava && name && (!photo || /noavatar/.test(photo.src))) {
      ava.classList.add('cnys-ava--none')
      ava.dataset.letter = [...name][0].toUpperCase()
    }
  }

  for (const control of $$(REVIEW_CONTROLS)) {
    if (control.tabIndex === 0) continue
    control.tabIndex = 0
    control.setAttribute('role', 'button')
    const label = REVIEW_LABELS[[...control.classList].find(name => name in REVIEW_LABELS)] || control.title
    if (label) control.setAttribute('aria-label', label)
  }
}

// Position reports from cnys.js (page world) → the extension's history.
function setupHistory() {
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return
    const data = event.data
    if (!data || data.cnys !== 'progress' || !(data.time > 0)) return

    History.put(pagePath(), {
      url: pagePath(),
      title: TITLE.name(),
      poster: TITLE.poster(),
      time: data.time,
      duration: data.duration || 0,
      season: data.season || '',
      episode: data.episode || '',
      translator: data.translator || '',
    })
  })
}

// The page has two stops, and the wheel moves between them: the description and the watch stage.
// One notch down from the description lands on the stage, one notch up on the stage goes back. Below the
// stage — related titles, reviews — the page scrolls freely; coming back up, the last half-window before
// the stage docks on it.
// A description taller than the window has a second stop at its end, so nothing of it is skipped: from
// the top the wheel first shows the end of the description, then the stage. Taller than two windows, it
// scrolls freely until the stage is one window away.
// Docked, the stage is marked with cnys-stage-on: the header is away (shell.js), the room button stands
// in the stage's corner (cnys.css). Only the wheel is taken; the keyboard and the scrollbar stay the
// browser's, and a scroll of theirs that ends near the stage is carried onto it.
function setupStage() {
  const stage = stageNode()
  if (!stage) return
  const root = document.documentElement
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const stageTop = () => Math.round(stage.getBoundingClientRect().top + window.scrollY)
  const go = top => window.scrollTo({ top, behavior: calm.matches ? 'auto' : 'smooth' })

  // An inner list that can still scroll the way the wheel turns keeps the wheel.
  const scrollsInside = (node, delta) => {
    for (let el = node; el && el !== document.body && el.nodeType === 1; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight + 1) continue
      const overflow = getComputedStyle(el).overflowY
      if (overflow !== 'auto' && overflow !== 'scroll') continue
      if (delta > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true
    }
    return false
  }

  // One gesture, one move: a trackpad keeps sending the tail of the swipe long after the page has moved.
  let held = false
  let heldUntil = 0
  let lastWheel = 0

  window.addEventListener(
    'wheel',
    event => {
      if (event.ctrlKey || event.defaultPrevented || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      if (document.fullscreenElement || scrollsInside(event.target, event.deltaY)) return

      const now = performance.now()
      if (held) {
        if (now < heldUntil || now - lastWheel < 150) {
          lastWheel = now
          event.preventDefault()
          return
        }
        held = false
      }
      lastWheel = now

      const top = stageTop()
      const y = window.scrollY
      const view = window.innerHeight
      const down = event.deltaY > 0
      let target = null

      if (down && y < top - 1) {
        // Towards the stage: straight to it when it is within a window, else to the end of the description.
        if (top - y <= view + 1) target = top
        else if (top - y <= 2 * view) target = top - view
      } else if (!down && Math.abs(y - top) <= 1) {
        target = Math.max(0, top - view)
      } else if (!down && y > top && y - top <= view / 2) {
        target = top
      } else if (!down && y > 0 && y < top && y <= view) {
        target = 0
      }
      if (target == null) return

      event.preventDefault()
      held = true
      heldUntil = now + 450
      go(target)
    },
    { passive: false },
  )

  let lastY = 0
  let direction = 0
  let queued = false
  // Once a frame, where the frame lays the page out anyway: read in the scroll event itself, the place
  // laid the page out a second time.
  const mark = () => {
    queued = false
    const y = window.scrollY
    if (y !== lastY) direction = y > lastY ? 1 : -1
    lastY = y
    root.classList.toggle('cnys-stage-on', Math.abs(y - stageTop()) <= 1)
  }
  const onScroll = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(mark)
  }
  // The keyboard or the scrollbar stopped a little short of the stage, moving towards it: carry it on.
  const settle = () => {
    const gap = stageTop() - window.scrollY
    const towards = (gap > 0 && direction > 0) || (gap < 0 && direction < 0)
    if (!towards || Math.abs(gap) <= 1 || Math.abs(gap) > 120) return
    direction = 0
    go(stageTop())
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('scrollend', settle, { passive: true })
  window.addEventListener('resize', onScroll, { passive: true })
  // The first reads wait for the next frame, which lays the page out anyway: made here, while the site's
  // scripts are still changing the page, they laid it out once more.
  requestAnimationFrame(() => {
    lastY = window.scrollY
    mark()
  })
}

// Entry point, kept at the end: the steps read the constants above.
// The first screen and the watch zone are rebuilt while the page is still being parsed, as soon as the
// blocks they read are complete, so the page is painted once and in its final shape. The rest waits for
// the whole page. Every step runs once; the late pass picks up what the early one did not reach.
const titleSteps = new Set()

function titleStep(name, fn) {
  if (titleSteps.has(name) || !isTitlePage()) return
  titleSteps.add(name)
  document.documentElement.classList.add('cnys-title-page')
  run(`title: ${name}`, fn)
}

if (document.documentElement.classList.contains('cnys')) {
  // .b-post__actions (bookmarks) is the last block the first screen reads; a sibling after it means it is whole.
  whenParsed('.b-post__actions ~ *', () => titleStep('первый экран', buildFirstScreen))
  // The deck takes the lists that stand inside #player; the block after the episodes means they are whole.
  whenParsed('#player > #simple-episodes-tabs ~ *', () => titleStep('пульт', buildDeck))

  const finish = () => {
    titleStep('первый экран', buildFirstScreen)
    titleStep('пульт', buildDeck)
    titleStep('похожее', setupRelated)
    titleStep('отзывы', setupReviews)
    titleStep('история', setupHistory)
    titleStep('сцена', setupStage)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', finish, { once: true })
  else finish()
}

// Title page (film, series): first screen with the poster, the facts and the actions; watch zone; reviews.

const TITLE = {
  name: () => text($('.b-post__title h1')),
  poster: () => $('.b-sidecover img')?.getAttribute('src') || '',
}

// The extension's record of this title, asked for as the page starts: it is in before the first screen
// is built, so the resume label stands in the first frame and the buttons after it do not move.
const TITLE_RECORD = TITLE_URL.test(location.pathname) ? History.get(pagePath()) : null

// A page opened by a link to watch together (an invitation, #cnys=<code>, or the home page's bare #cnys)
// opens at the player, where the room's card and pill are. false leaves it at the top.
const INVITE_OPENS_PLAYER_ON = true
const ROOM_LINK_HASH = /^#cnys(=|$)/

// A history link (the site's /continue/ page) ends with #continue, and the site then glides the page to
// 150px above the stage, its old header's height: the stage is a window tall, so the player's foot fell
// under the window's edge. The hash is taken off before the site's scripts read it (this file runs at
// document_start), and the page opens at the player as a room link does. false leaves the site's glide.
const CONTINUE_OPENS_PLAYER_ON = true
const CONTINUE_HASH = '#continue'
const CAME_TO_WATCH = CONTINUE_OPENS_PLAYER_ON && TITLE_URL.test(location.pathname) && location.hash === CONTINUE_HASH
if (CAME_TO_WATCH) history.replaceState(history.state, '', location.pathname + location.search)

// The scores of the first screen: every source the site names, as «8.2 Кинопоиск, 681 тыс. оценок».
// A score is out of SCORE_MAX. Under SCORE_FEW_VOTES votes it is too thin to judge a title by, and is
// shown without its tone.
const SCORE_MAX = 10
const SCORE_FEW_VOTES = 100
// From here the votes are counted in thousands («12 тыс.»), and from VOTES_MILLIONS_FROM in millions.
const VOTES_THOUSANDS_FROM = 10_000
const VOTES_MILLIONS_FROM = 999_500

// The viewer's own score: «Оценить» beside the scores opens a scale of ten, and a press on it sends the
// request of the site's own scale, which stays hidden. false leaves the scores without it, as they were.
const OWN_SCORE_ON = true
// The site's request for a score, as its own scale sends it (sof.home.rate): GET with news_id, go_rate and
// the template's name; the answer is { success, html, num, votes }.
const OWN_SCORE_URL = '/engine/ajax/rating.php'
const SITE_SKIN = 'hdrezka'
// How long the site may take to answer before the score counts as not saved.
const OWN_SCORE_WAIT = 8000 // ms
// The sheet of the scale keeps this far from the window's right edge, or hangs from the button's right.
const OWN_SHEET_MARGIN = 12 // px
// The site does not say which score the viewer gave: kept here, { ['<account id>:<title id>']: 1..10 }.
const OWN_SCORES_KEY = 'cnys-own-scores'
const OWN_SCORES = OWN_SCORE_ON && TITLE_URL.test(location.pathname) ? Store.get(OWN_SCORES_KEY) : null

// A page opened to watch (a room link, a history link) shows nothing until it stands at the player: the
// first screen painted for 300ms and then jumped away. Hidden (title.css, cnys-arriving) from the first
// frame, shown once the page is aligned, or after ARRIVAL_HIDE_MAX if it never is.
const ARRIVAL_HIDE_MAX = 1500 // ms
const ARRIVING = 'cnys-arriving'
if ((INVITE_OPENS_PLAYER_ON && TITLE_URL.test(location.pathname) && ROOM_LINK_HASH.test(location.hash)) || CAME_TO_WATCH) {
  document.documentElement.classList.add(ARRIVING)
  setTimeout(() => document.documentElement.classList.remove(ARRIVING), ARRIVAL_HIDE_MAX)
}

// The watch stage: #player, one window tall, with the choice rows and the video (title.css).
const stageNode = () => $('#player.b-player')

// Where the page stops for watching: the top of the stage at the top of the window.
function watchScrollTop() {
  const stage = stageNode()
  return stage ? Math.round(stage.getBoundingClientRect().top + window.scrollY) : null
}

// The page's own glide between its stops (the wheel, the paging keys, «Смотреть»): it moves off at once and
// settles softly at the end, long enough for the eye to follow a window-tall move. At 160ms with a
// steep ease-out, the page covered most of a window in its first frames and felt like a jump. It lasts from
// GLIDE_MIN_MS for a short pull to GLIDE_MAX_MS for a window or more. With less motion it is a cut.
const GLIDE_MIN_MS = 260
const GLIDE_MAX_MS = 460
// The curve, as a CSS cubic-bezier: this one is CSS's `ease`.
const GLIDE_EASE = [0.25, 0.1, 0.25, 1]
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)')

// The share of the way covered at time t (0..1) on a cubic-bezier from (0,0) to (1,1).
function bezierEase([x1, y1, x2, y2], t) {
  const at = (a, b, s) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3
  let lo = 0
  let hi = 1
  let s = t
  for (let i = 0; i < 20; i++) {
    s = (lo + hi) / 2
    if (at(x1, x2, s) < t) lo = s
    else hi = s
  }
  return at(y1, y2, s)
}

function glideDuration(distance) {
  const share = Math.min(1, Math.abs(distance) / Math.max(1, window.innerHeight))
  return Math.round(GLIDE_MIN_MS + (GLIDE_MAX_MS - GLIDE_MIN_MS) * share)
}
let glideFrame = 0
let gliding = false

function stopGlide() {
  cancelAnimationFrame(glideFrame)
  glideFrame = 0
  gliding = false
}

// Returns how long the move takes, in ms (0 for a cut).
function glideTo(top) {
  stopGlide()
  const from = window.scrollY
  if (calmMotion.matches || Math.abs(top - from) < 2) {
    window.scrollTo({ top, behavior: 'instant' })
    return 0
  }
  gliding = true
  const start = performance.now()
  const duration = glideDuration(top - from)
  const step = now => {
    const t = Math.min(1, (now - start) / duration)
    const eased = bezierEase(GLIDE_EASE, t)
    window.scrollTo({ top: Math.round(from + (top - from) * eased), behavior: 'instant' })
    if (t < 1) glideFrame = requestAnimationFrame(step)
    else stopGlide()
  }
  glideFrame = requestAnimationFrame(step)
  return duration
}

function scrollToPlayer() {
  const top = watchScrollTop()
  if (top != null) glideTo(top)
}

// At once, without a glide: the viewer came to watch (together, or on from the history), not to read the
// page. The page is aligned again once its images are in and once the player is built (the content above
// moves the stage), unless the viewer has scrolled or pressed something meanwhile.
function openPlayerOnArrival() {
  const roomLink = INVITE_OPENS_PLAYER_ON && ROOM_LINK_HASH.test(location.hash)
  if (!roomLink && !CAME_TO_WATCH) return
  const align = () => {
    const top = watchScrollTop()
    if (top != null && top !== window.scrollY) window.scrollTo({ top, behavior: 'instant' })
  }
  align()
  // Shown in the frame after the aligned one, so the first painted frame is the stage.
  requestAnimationFrame(() => document.documentElement.classList.remove(ARRIVING))
  let touched = false
  const touch = event => event.isTrusted && (touched = true)
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.addEventListener(type, touch, { capture: true, once: true, passive: true })
  const realign = () => touched || align()
  if (document.readyState === 'complete') realign()
  else window.addEventListener('load', realign, { once: true })
  document.addEventListener('cnys-player-ready', realign, { once: true })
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

// «(554 799)» → 554799; null where the site names no count.
function votesCount(node) {
  const digits = text(node).replace(/\D/g, '')
  return digits ? Number(digits) : null
}

const votesWord = votes => plural(votes, 'оценка', 'оценки', 'оценок')

// «238 оценок», «8 778 оценок», «555 тыс. оценок», «2,7 млн оценок».
function votesLabel(votes) {
  if (votes == null) return ''
  if (votes === 0) return 'Нет оценок'
  if (votes < VOTES_THOUSANDS_FROM) return `${votes.toLocaleString('ru-RU')} ${votesWord(votes)}`
  if (votes < VOTES_MILLIONS_FROM) return `${Math.round(votes / 1000)} тыс. оценок`
  return `${(votes / 1e6).toFixed(1).replace('.0', '').replace('.', ',')} млн оценок`
}

// One score: the number to one decimal, in its tone; beside it the source and how many votes stand behind
// it. The number as the site gives it and the whole count are in the tooltip. A source with a page of its
// own (IMDb, Кинопоиск) is a link to it.
function scoreNode({ source, value, votes, href, about = source }) {
  const number = parseFloat(String(value).replace(',', '.'))
  // 0 is what the site gives a title nobody has rated yet: a dash, not a red «0.0».
  const rated = number > 0
  const shown = rated ? number.toFixed(1) : '—'
  const sure = rated && !(votes != null && votes < SCORE_FEW_VOTES)
  const count = votesLabel(rated ? votes : 0)
  const exact = rated ? `: ${value} из ${SCORE_MAX}${votes ? `, ${votes.toLocaleString('ru-RU')} ${votesWord(votes)}` : ''}` : ''
  return h(
    href ? 'a' : 'span',
    {
      class: 'cnys-score',
      'data-tone': sure ? rateTone(shown) : null,
      href,
      target: href ? '_blank' : null,
      rel: href ? 'nofollow noopener' : null,
      title: `${about}${exact}`,
    },
    [
      h('b', { class: 'cnys-score__value', text: shown }),
      h('span', { class: 'cnys-score__source' }, [source, href ? h('i', { class: 'cnys-score__out', html: ICON.external }) : null]),
      count ? h('span', { class: 'cnys-score__votes', text: count }) : null,
    ],
  )
}

// The viewer's own score, last in the line of scores. The site's scale (#rating-layer-<id>, hidden by
// legacy.css) is a list of ten links, each sending the site's request for a score; the answer carries the
// scale drawn again (without the links, once the score is final), the new average and the count. Here
// «Оценить» opens a sheet with the ten numbers, a press on one sends the same request, and the score given
// stands in the button's place. The site's nodes are kept as its own handler keeps them, so whether the
// score can still be changed is read from its scale. With no links there is nothing to press: a score kept
// from an earlier press is shown, and nothing otherwise. redraw(node) is called once the site has taken a
// score, to read its new average.
function buildOwnScore(rates, redraw) {
  const layer = $('.b-post__rating_wrapper[id^="rating-layer-"]')
  if (!OWN_SCORE_ON || !layer) return
  const id = layer.id.replace('rating-layer-', '')
  const key = `${$('#member_user_id')?.value || 0}:${id}`
  const average = $(`#rating-layer-num-${id}`)
  const votes = $(`#rating-layer-votes-${id}`)
  const canChange = () => !!$('a', layer)

  let value = null // the viewer's score, once known
  let saving = null // the score on its way to the site
  let failed = null // the score the site did not take

  const button = h('button', { class: 'cnys-own__button', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' })
  // The score that can no longer be changed: the same face, nothing to press.
  const still = h('span', { class: 'cnys-own__still', tabindex: '-1' })
  const units = Array.from({ length: SCORE_MAX }, (_, index) =>
    h('button', { class: 'cnys-own__unit', type: 'button', text: String(index + 1), 'aria-label': `Оценка ${index + 1} из ${SCORE_MAX}` }),
  )
  const scale = h('div', { class: 'cnys-own__scale' }, units)
  const line = h('p', { class: 'cnys-own__line', role: 'status' })
  const retry = h('button', { class: 'cnys-own__retry', type: 'button', text: 'Повторить', hidden: '' })
  const sheet = h('div', { class: 'cnys-own__sheet', role: 'dialog', 'aria-label': 'Ваша оценка' }, [
    scale,
    h('div', { class: 'cnys-own__foot' }, [line, retry]),
  ])
  const node = h('div', { class: 'cnys-own' }, [button, still, sheet])

  const render = () => {
    const pressable = canChange()
    const face =
      value == null
        ? `${ICON.star}<span>Оценить</span>`
        : `<span class="cnys-own__mark">${ICON.star}<b>${value}</b></span><span>Ваша оценка</span>`
    node.hidden = !pressable && value == null
    node.classList.toggle('is-rated', value != null)
    button.hidden = !pressable
    still.hidden = pressable
    button.innerHTML = pressable ? face : ''
    still.innerHTML = pressable ? '' : face
    if (pressable && value != null) button.title = 'Изменить оценку'
    else button.removeAttribute('title')
  }

  // The numbers up to n in n's tone, as the score would read among the others.
  const paint = n => {
    scale.dataset.tone = n ? rateTone(n) : ''
    units.forEach((unit, index) => {
      unit.classList.toggle('is-on', index < n)
      unit.classList.toggle('is-at', index + 1 === n)
    })
  }
  const rest = () => paint(saving ?? value ?? 0)
  const say = () => {
    node.classList.toggle('is-saving', saving != null)
    node.classList.toggle('is-failed', failed != null)
    line.textContent = saving != null ? 'Сохранение оценки…' : failed != null ? 'Не удалось сохранить оценку' : 'Учитывается в оценке HDRezka'
    retry.hidden = failed == null
  }
  // One Tab stop in the scale; the arrows move inside it.
  const stopAt = unit => units.forEach(other => (other.tabIndex = other === unit ? 0 : -1))

  const isOpen = () => node.classList.contains('is-open')
  const close = () => {
    node.classList.remove('is-open')
    button.setAttribute('aria-expanded', 'false')
  }
  // focus: false for the sheet that opens by itself, to say that a score was not saved.
  const open = (focus = true) => {
    say()
    rest()
    node.classList.remove('is-end')
    node.classList.toggle('is-end', sheet.getBoundingClientRect().right > document.documentElement.clientWidth - OWN_SHEET_MARGIN)
    node.classList.add('is-open')
    button.setAttribute('aria-expanded', 'true')
    const first = units[(failed ?? value ?? 1) - 1]
    stopAt(first)
    if (focus) first.focus({ preventScroll: true })
  }

  const keep = async n => {
    const all = (await Store.get(OWN_SCORES_KEY)) || {}
    all[key] = n
    Store.set(OWN_SCORES_KEY, all)
  }

  const rate = async n => {
    if (saving != null) return
    failed = null
    saving = n
    // «Повторить» goes with the line it stood by: the focus moves to the number it sends.
    stopAt(units[n - 1])
    if (node.contains(document.activeElement)) units[n - 1].focus({ preventScroll: true })
    say()
    paint(n)
    let answer = null
    try {
      const response = await fetch(`${OWN_SCORE_URL}?news_id=${encodeURIComponent(id)}&go_rate=${n}&skin=${SITE_SKIN}`, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        signal: AbortSignal.timeout(OWN_SCORE_WAIT),
      })
      if (response.ok) answer = await response.json()
    } catch {}
    saving = null
    if (answer?.success !== true) {
      failed = n
      // Shut meanwhile, the sheet comes back: the line that says what failed is in it.
      if (!isOpen()) open(false)
      say()
      return rest()
    }
    layer.innerHTML = answer.html
    if (average) average.textContent = answer.num
    if (votes) votes.textContent = answer.votes
    value = n
    keep(n)
    close()
    say()
    render()
    redraw(node)
    node.classList.add('is-fresh')
    // The focus was on the number pressed, which is gone with the sheet; a viewer who has moved on keeps theirs.
    if (node.contains(document.activeElement)) (button.hidden ? still : button).focus({ preventScroll: true })
  }

  const unitOf = event => {
    const unit = event.target.closest?.('.cnys-own__unit')
    return unit ? units.indexOf(unit) + 1 : 0
  }
  button.addEventListener('click', () => {
    if (isOpen()) return close()
    failed = null
    open()
  })
  retry.addEventListener('click', () => failed != null && rate(failed))
  scale.addEventListener('click', event => unitOf(event) && rate(unitOf(event)))
  scale.addEventListener('pointerover', event => saving == null && unitOf(event) && paint(unitOf(event)))
  scale.addEventListener('pointerleave', rest)
  // The focus of the keyboard shows a score as the pointer does; the focus a click leaves behind does not.
  scale.addEventListener('focusin', event => saving == null && event.target.matches(':focus-visible') && paint(unitOf(event)))
  scale.addEventListener('focusout', event => units.includes(event.relatedTarget) || rest())
  node.addEventListener('animationend', () => node.classList.remove('is-fresh'))
  node.addEventListener('focusout', event => {
    if (isOpen() && event.relatedTarget && !node.contains(event.relatedTarget)) close()
  })
  sheet.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      close()
      return button.focus()
    }
    const at = unitOf(event)
    if (!at) return
    // ← → by one, Home and End to the ends, a digit to its number (0 is ten).
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 1, End: SCORE_MAX }[event.key] ?? (/^\d$/.test(event.key) ? Number(event.key) || SCORE_MAX : 0)
    const target = units[to - 1]
    if (!target) return
    event.preventDefault()
    stopAt(target)
    target.focus()
  })
  document.addEventListener('pointerdown', event => {
    if (isOpen() && !node.contains(event.target)) close()
  })

  OWN_SCORES.then(all => {
    const kept = all?.[key]
    if (Number.isInteger(kept) && kept >= 1 && kept <= SCORE_MAX) value = kept
    if (value == null && !canChange()) return
    render()
    rates.append(node)
  })
}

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

  // Scores: the sources the site names, then its own viewers' score, then the viewer's own.
  const rates = h('div', { class: 'cnys-title__rates', role: 'group', 'aria-label': 'Оценки' })
  const ratings = take('рейтинги')
  for (const item of ratings ? $$('.b-post__info_rates', ratings) : []) {
    const value = text($('.bold', item))
    const source = $('a', item)
    if (!value) continue
    rates.append(scoreNode({ source: text(source) || 'Оценка', value, votes: votesCount($('i', item)), href: source?.getAttribute('href') }))
  }
  // Read again after the viewer's own score: the site writes the new average and count into the same nodes.
  const siteScore = () => {
    const value = text($('.b-post__rating .num'))
    return value
      ? scoreNode({ source: 'HDRezka', value, votes: votesCount($('.b-post__rating .votes')), about: 'Оценка зрителей HDRezka' })
      : null
  }
  let siteNode = siteScore()
  if (siteNode) rates.append(siteNode)
  buildOwnScore(rates, own => {
    const fresh = siteScore()
    if (!fresh) return
    if (siteNode) siteNode.replaceWith(fresh)
    else own.before(fresh)
    siteNode = fresh
  })

  // Actions
  const watch = h('button', { class: 'cnys-btn cnys-btn--primary', type: 'button', html: `${ICON.play}<span>Смотреть</span>` })
  watch.addEventListener('click', () => {
    scrollToPlayer()
    window.postMessage({ cnys: 'play' }, location.origin)
  })

  const actions = h('div', { class: 'cnys-title__actions' }, [watch])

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
    // Stands empty (and unseen, title.css) on a title with no score: the viewer's own may still come.
    rates,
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
// A switch to another voice-over or episode. The site marks the option active and loads the new file after;
// the player (player.js, in the page's world: a message crosses) shows the switch while the file comes, plays
// it once it is here when it should, and says so with a way to try again when it does not come.
function switchTo(option) {
  // A refused title (refused.js): the site sends no file for the new choice, and a link of the viewer's
  // own goes on playing. Nothing to wait for.
  if (document.documentElement.classList.contains('cnys-refused')) return
  const id = option.dataset.translator_id
  window.postMessage(
    {
      cnys: 'switch',
      kind: id ? 'voice' : 'episode',
      label: id ? `Озвучка: ${option.getAttribute('title') || text(option)}` : `${option.dataset.episode_id} серия`,
      translator: id || '',
      season: option.dataset.season_id || '',
      episode: option.dataset.episode_id || '',
      at: Date.now(),
    },
    location.origin,
  )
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

    // The neighbouring episode: pressed as the viewer would press it (the deck's own click shows the switch).
    const step = direction => () => {
      const current = $('.b-simple_episode__item.active', stage)
      const target = direction > 0 ? current?.nextElementSibling : current?.previousElementSibling
      if (!target) return
      target.click()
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
  // Whether the new file plays is the player's to say (player.js, switchPlays). Read on the way down: the
  // site's own handler on the list of voice-overs marks the choice active before the click would reach the deck.
  deck.addEventListener(
    'click',
    event => {
      const option = event.target.closest('.b-translator__item, .b-simple_episode__item')
      if (!option) return
      close()
      if (option.classList.contains('active')) return
      switchTo(option)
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

// The page rests at stops, and every way of moving it goes from stop to stop: the first screen, the watch
// stage, and one more for all that stands below it, at its first heading (Похожее) under the header (the
// page's scroll-padding-top). A stop at every heading (График выхода серий, Отзывы) halted the page again a
// few hundred pixels on, at a section that was in the window already. Past that last stop the page scrolls
// as the browser scrolls it, down to its end: a move of the page's own to the end was one more halt, 155 px
// below the stop on a short page. One rule for every other move (nextStop):
// - down: once all of the current block's content is in the window, to the next stop; while some of it is
//   still below, to its end at the window's foot when that is within a window, else the page scrolls freely
//   (a long description, a long list of reviews is read at the reader's pace);
// - up: inside a block, to its top when that is within a window; at a block's top, to the block above, or
//   to the last window of it when it is taller than one.
// The wheel and the paging keys (PageDown, PageUp, and Space off the player) take that stop. The arrows,
// the scrollbar, a focus that scrolls, End and Home stay the browser's, and a scroll of theirs that comes
// to rest within STOP_PULL of a stop is drawn onto it. A resize keeps the stop the page rested at.
// At the stage the page is marked cnys-stage-on: the header is away (shell.js). STAGE_STOPS_ON = false
// leaves the browser's own scroll.
const STAGE_STOPS_ON = true
const STOP_HEADINGS = '.b-content__main .b-sidetitle, #addcomment-title' // the headings below the stage: the first is the stop
const GESTURE_QUIET = 150 // ms: a stream of the wheel (a trackpad's swipe and its tail) quiet this long has ended
const WHEEL_CLICK = 120 // one click of a mouse's wheel in WheelEvent.wheelDeltaY
const CLICK_GAP = 30 // ms: clicks of the wheel closer than this count as one
// A move under way answers the wheel and the paging keys: the same way again takes the page a stop further,
// the other way turns it back. false lets the move end first, as it did.
const MOVE_ANSWERS_ON = true
const PUSH_MIN = 4 // px of the wheel that a move under way answers: less is a trackpad's tremble
const STOP_PULL = 64 // px: a scroll at rest this near a stop is drawn onto it
const REST_AFTER = 120 // ms after the last scroll the page is taken as resting where it stands

function setupStage() {
  const stage = stageNode()
  if (!STAGE_STOPS_ON || !stage) return
  const root = document.documentElement
  const pageY = node => node.getBoundingClientRect().top + window.scrollY

  // The stops, top down, each with the end of its block's content: the first screen's last block, the
  // stage's foot, the page's end for what is below the stage. Read when asked, as the page grows (the
  // reviews load, the schedule unfolds).
  const stops = () => {
    const view = window.innerHeight
    const max = root.scrollHeight - view
    const pad = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0
    const stageTop = Math.round(pageY(stage))
    const holder = stage.parentElement
    let firstEnd = 0
    for (let node = holder.previousElementSibling; node; node = node.previousElementSibling) {
      const box = node.getBoundingClientRect()
      if (box.height) firstEnd = Math.max(firstEnd, box.bottom + window.scrollY)
    }
    const list = [
      { at: 0, end: firstEnd || stageTop },
      { at: stageTop, end: stageTop + stage.offsetHeight },
    ]
    const [below] = $$(STOP_HEADINGS)
      .filter(node => node.getClientRects().length && pageY(node) > stageTop + stage.offsetHeight - 1)
      .map(node => Math.round(pageY(node) - pad))
      .sort((a, b) => a - b)
    if (below != null) {
      const stageStop = list[list.length - 1]
      stageStop.end = Math.min(stageStop.end, below + pad)
      // The last stop: past it the page is the browser's to scroll (free), down to its end.
      if (below < max && below > stageStop.at + 1) list.push({ at: below, end: root.scrollHeight, free: true })
    }
    const last = list[list.length - 1]
    // With no stop below the stage (all that is there ends inside the window), the page's foot is one.
    if (!last.free && max > last.at + 1 && last.end <= max + view + 1) list.push({ at: max, end: root.scrollHeight })
    for (const stop of list) stop.at = Math.min(stop.at, Math.max(0, max))
    return list
  }

  // The next rest that way from y: from where the page stands, or from where a move under way is going.
  const nextStop = (dir, y = window.scrollY) => {
    const list = stops()
    const view = window.innerHeight
    let i = 0
    while (i + 1 < list.length && list[i + 1].at <= y + 1) i++
    const block = list[i]
    if (dir > 0) {
      if (block.free) return null
      const next = list[i + 1]
      const unseen = block.end - (y + view)
      if (unseen <= 1) return next ? next.at : null
      if (unseen <= view) return Math.round(Math.min(block.end - view + STOP_PULL / 2, next ? next.at : Infinity))
      return null
    }
    if (y - block.at > 1) return y - block.at <= view ? block.at : null
    const above = list[i - 1]
    if (!above) return null
    return block.at - above.at <= view ? above.at : Math.max(above.at, Math.round(Math.min(above.end, block.at) - view))
  }

  // An inner list that can still scroll the way the wheel turns keeps the wheel, and so does an open sheet
  // of the stage's (it closes when the page moves).
  const scrollsInside = (node, delta) => {
    if (node.closest?.('.cnys-pick.is-open')) return true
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
  // When the last event that was no whole click of a wheel came: a stream is at work for GESTURE_QUIET after.
  let streamAt = -Infinity
  // Where the last move of the wheel or a key landed: a block's end is no stop, and the pull must not take
  // the page back from it to the stop it has just left.
  let landed = null
  const holding = () => held && (performance.now() < heldUntil || performance.now() - lastWheel < GESTURE_QUIET)
  // The last move of the wheel or a key: where it goes, which way (1 down, -1 up), and its rests: where it
  // left, the stops it was sent past, where it goes.
  let move = null
  const go = (event, top, dir, rests) => {
    event.preventDefault()
    held = true
    landed = top
    move = { to: top, dir, rests }
    heldUntil = performance.now() + Math.max(GLIDE_MIN_MS, glideTo(top))
  }
  const take = (event, top, dir) => go(event, top, dir, [window.scrollY, top])
  // A move under way answers the viewer at once: a page that first ran to its stop (up to 0.6 s) did not.
  // - The same way again: a stop further, counted from where the move was going. Two clicks of the wheel
  //   are two stops, with no wait between them.
  // - The other way: back, to the nearest of the move's rests behind the page (where it left, or a stop it
  //   has passed). Turned again, it goes on.
  // With nowhere to go that way, the move goes on as it was.
  const underWay = () => MOVE_ANSWERS_ON && gliding && !!move && performance.now() < heldUntil
  const answer = (event, dir) => {
    event.preventDefault()
    const y = window.scrollY
    if (dir === move.dir) {
      const further = nextStop(dir, move.to)
      if (further != null && Math.abs(further - move.to) > 1) go(event, further, dir, [...move.rests, further])
      return
    }
    const behind = move.rests.filter(rest => (dir > 0 ? rest > y + 1 : rest < y - 1))
    if (behind.length) go(event, dir > 0 ? Math.min(...behind) : Math.max(...behind), dir, move.rests)
  }

  window.addEventListener(
    'wheel',
    event => {
      if (event.ctrlKey || event.defaultPrevented || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      if (document.fullscreenElement || scrollsInside(event.target, event.deltaY)) return
      const now = performance.now()
      const dir = Math.sign(event.deltaY)
      // The viewer's own push, not the tail of the swipe that began the move:
      // - a click of a mouse's wheel (whole clicks of 120 in the event's wheelDelta), each of them: a wheel
      //   has no tail. Only clicks closer than CLICK_GAP are one (a wheel thrown hard), and an event of a
      //   trackpad's stream that comes to a whole click by chance is told by the stream around it;
      // - of a stream (a trackpad, a wheel without clicks): against the move, for a tail keeps its
      //   direction, or after a quiet, for a tail has none; and more than a tremble either way.
      const since = now - lastWheel
      const whole = !!event.wheelDeltaY && event.wheelDeltaY % WHEEL_CLICK === 0
      if (!whole) streamAt = now
      const click = whole && since >= CLICK_GAP && now - streamAt >= GESTURE_QUIET
      const pushed = MOVE_ANSWERS_ON && !!move && (click || Math.abs(event.deltaY) >= PUSH_MIN)
      const against = pushed && dir === -move.dir
      const again = pushed && dir === move.dir && (click || since >= GESTURE_QUIET)
      if (held) {
        if (!against && !again && (now < heldUntil || since < GESTURE_QUIET)) {
          lastWheel = now
          event.preventDefault()
          return
        }
        held = false
      }
      lastWheel = now
      if (underWay()) {
        held = true
        return answer(event, dir)
      }
      const top = nextStop(dir)
      if (top != null && Math.abs(top - window.scrollY) > 1) take(event, top, dir)
    },
    { passive: false },
  )

  // The paging keys, heard after the player (player.js takes Space for play while it is engaged, and
  // marks the key as taken): a field, a control of the player, or anything that scrolls inside keeps them.
  const pagingKey = event => {
    if (event.key === 'PageDown') return 1
    if (event.key === 'PageUp') return -1
    if (event.key === ' ' && (event.target === document.body || event.target === root)) return event.shiftKey ? -1 : 1
    return 0
  }
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || document.fullscreenElement) return
    const dir = pagingKey(event)
    if (!dir) {
      if (gliding) stopGlide()
      return
    }
    const target = event.target
    if (target.closest?.('input, textarea, select, [contenteditable], #oframecdnplayer') || scrollsInside(target, dir)) return
    // A key held down repeats faster than a move lasts: one press, one stop.
    if (underWay()) return event.repeat ? event.preventDefault() : answer(event, dir)
    const top = nextStop(dir)
    if (top != null && Math.abs(top - window.scrollY) > 1) take(event, top, dir)
  })
  // A press on the page (the scrollbar too) takes it out of a glide.
  window.addEventListener('pointerdown', () => gliding && stopGlide(), { capture: true, passive: true })

  // The stage marked once a frame, where the frame lays the page out anyway: read in the scroll event itself,
  // the place laid the page out a second time. The stop the page rests at is kept across a resize.
  let restingAt = null
  let queued = false
  let restTimer = 0
  // Which stop the page rests at, once it has stood still a moment: a glide of the page's own and a jump
  // to a stop end with no scrollend of the browser's.
  const noteRest = () => {
    if (gliding || document.fullscreenElement) return
    const y = window.scrollY
    const index = stops().findIndex(stop => Math.abs(stop.at - y) <= 1)
    restingAt = index < 0 ? null : index
  }
  const mark = () => {
    queued = false
    const atStage = Math.abs(window.scrollY - Math.round(pageY(stage))) <= 1
    root.classList.toggle('cnys-stage-on', atStage)
  }
  const onScroll = () => {
    clearTimeout(restTimer)
    restTimer = setTimeout(noteRest, REST_AFTER)
    if (queued) return
    queued = true
    requestAnimationFrame(mark)
  }
  // At the end of every scroll: the stop the page rests at, and a scroll of the browser's (the arrows, the
  // scrollbar, a focus) that rests near a stop is drawn onto it.
  const settle = () => {
    if (gliding || document.fullscreenElement) return
    const y = window.scrollY
    const list = stops()
    if (list.some(stop => Math.abs(stop.at - y) <= 1) || holding()) return
    if (landed != null && Math.abs(landed - y) <= 1) return
    let nearest = null
    for (const stop of list) if (nearest == null || Math.abs(stop.at - y) < Math.abs(nearest - y)) nearest = stop.at
    if (nearest != null && Math.abs(nearest - y) <= STOP_PULL) glideTo(nearest)
  }
  const onResize = () => {
    const index = restingAt
    clearTimeout(restTimer)
    requestAnimationFrame(() => {
      if (index == null || document.fullscreenElement) return mark()
      const stop = stops()[index]
      if (stop && Math.abs(stop.at - window.scrollY) > 1) window.scrollTo({ top: stop.at, behavior: 'instant' })
      mark()
    })
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('scrollend', settle, { passive: true })
  window.addEventListener('resize', onResize, { passive: true })

  // The first reads wait for the next frame, which lays the page out anyway: made here, while the site's
  // scripts are still changing the page, they laid it out once more.
  requestAnimationFrame(mark)
  restTimer = setTimeout(noteRest, REST_AFTER)
}

// Full screen: on the way in the browser first brings the player into view (300 became 1014, a few ms
// before the full screen), then takes the page to its top, and on the way out leaves it there. The page goes back
// where it stood before that: the last place it scrolled to more than FULLSCREEN_LEAD before the full
// screen came. Part of the page, stops or none.
const FULLSCREEN_LEAD = 250 // ms: the browser's own scroll on the way in came 3 to 42ms before it
function keepPlaceAcrossFullscreen() {
  let place = window.scrollY
  let trail = [] // [time, y] of the latest scrolls outside full screen
  window.addEventListener(
    'scroll',
    () => {
      if (document.fullscreenElement) return
      trail.push([performance.now(), window.scrollY])
      if (trail.length > 8) place = trail.shift()[1]
    },
    { passive: true },
  )
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) {
      const cut = performance.now() - FULLSCREEN_LEAD
      for (const [time, y] of trail) if (time < cut) place = y
      trail = []
      return
    }
    const y = place
    requestAnimationFrame(() => Math.abs(window.scrollY - y) > 1 && window.scrollTo({ top: y, behavior: 'instant' }))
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
  // A page opened to watch stands at the player as soon as the stage is whole, not at the page's end.
  whenParsed('#player > #simple-episodes-tabs ~ *', () => {
    titleStep('пульт', buildDeck)
    titleStep('ссылка к плееру', openPlayerOnArrival)
  })

  const finish = () => {
    titleStep('первый экран', buildFirstScreen)
    titleStep('пульт', buildDeck)
    titleStep('похожее', setupRelated)
    titleStep('отзывы', setupReviews)
    titleStep('история', setupHistory)
    titleStep('сцена', setupStage)
    titleStep('полноэкранный режим', keepPlaceAcrossFullscreen)
    titleStep('ссылка к плееру', openPlayerOnArrival)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', finish, { once: true })
  else finish()
}

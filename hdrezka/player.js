// The player's controls. Runs in the page's own world (injected by content.js after cnys.js): it drives the
// site's player through its API, window.CDNPlayer.api, so every action goes through Playerjs and reaches a
// room the way a press on the player's own buttons did.
// Playerjs draws its controls as absolutely placed boxes that it measures and moves in script; they are
// hidden (player.css) and a control layer of our own lies over the video instead:
//   the bar at the bottom — a progress track over the whole width, under it play, volume and time on the
//   left, next episode, subtitles, settings and full screen on the right;
//   a big play button before the first start, a ring while the video loads, a short sign in the middle
//   for what a key or a click just did, the title in full screen.
// The bar goes away after a while of watching without moving the pointer, and the pointer with it.
// Around the player the page takes the light of the picture (the ambient light, below).
;(() => {
  const root = document.documentElement
  const api = (...args) => {
    try {
      return window.CDNPlayer?.api(...args)
    } catch {
      return undefined
    }
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)')

  // Ambient light (below). AMBIENT_ON is the feature itself: false leaves the player without the light
  // and its switch. The viewer's own choice, the switch in the settings, lives on <html> as a class and is
  // kept in the site's localStorage: the page world has no extension storage.
  const AMBIENT_ON = true
  const AMBIENT_KEY = 'cnys-ambient'
  const AMBIENT_OFF = 'cnys-ambient-off'
  const AMBIENT_STEP = 140 // ms between frames: seven a second are enough for a light this blurred
  const POSTER_WAIT = 10000 // ms to look for the poster Playerjs paints late
  // Playerjs takes its poster off only at a play: a film sought past its start before any play keeps the
  // poster over its frame. POSTER_OFF_ON_FRAME_ON takes it off once that frame is there (has-picture,
  // player.css); false leaves Playerjs's poster as it is.
  const POSTER_OFF_ON_FRAME_ON = true
  // The player's box takes the shape of the picture: a film wider than 16:9 (2.39:1 mostly) stands in a box
  // as wide and as low as itself, with no black bars above and below, centred on the stage. The shape is
  // read from the file's frame once it is known, and kept while the next file loads. A file with its bars
  // drawn into the picture reads as 16:9 and keeps the 16:9 box. PICTURE_FIT_ON = false keeps 16:9 always.
  const PICTURE_FIT_ON = true
  const PICTURE_RATIO = '--picture-ratio' // read by title.css and player.css; 16 / 9 until it is set
  const PICTURE_RATIO_MIN = 1 // a narrower frame (a vertical one) keeps the box no narrower than square
  const PICTURE_RATIO_MAX = 2.8
  // On the holder while the box eases into a new shape (title.css): only then, so a resize of the window
  // does not drag the box behind it.
  const PICTURE_RESHAPING = 'cnys-reshaping'
  const ambientLit = () => !root.classList.contains(AMBIENT_OFF)
  let ambientWake = () => {}
  const setAmbient = on => {
    try {
      if (on) localStorage.removeItem(AMBIENT_KEY)
      else localStorage.setItem(AMBIENT_KEY, 'off')
    } catch {}
    root.classList.toggle(AMBIENT_OFF, !on)
    if (on) ambientWake()
  }
  try {
    if (localStorage.getItem(AMBIENT_KEY) === 'off') root.classList.add(AMBIENT_OFF)
  } catch {}

  // The viewer's choices for the controls themselves, set in the player's settings and kept like the
  // light's switch. A choice equal to the default is not stored.
  const SEEK_KEY = 'cnys-seek'
  const SEEK_STEPS = [5, 10, 15, 30] // s for ← → and J L
  const SEEK_DEFAULT = 10
  const PAGE_SEEK = 60 // s for PageUp and PageDown on the track
  const HIDE_KEY = 'cnys-hide'
  const HIDE_DELAYS = [2, 3, 5] // s of watching with a still pointer before the bar goes
  const HIDE_DEFAULT = 3
  const LEAVE_HIDE = 700 // ms after the pointer leaves the player
  const pref = (key, list, fallback) => {
    try {
      const value = Number(localStorage.getItem(key))
      return list.includes(value) ? value : fallback
    } catch {
      return fallback
    }
  }
  const setPref = (key, value, fallback) => {
    try {
      if (value === fallback) localStorage.removeItem(key)
      else localStorage.setItem(key, String(value))
    } catch {}
  }
  // The big button before the first play follows a mouse over the picture (followPointer, below), its
  // resume line with it: the whole picture reads as the button. FOLLOW_ON = false keeps it in the middle.
  const FOLLOW_ON = true
  const FOLLOW_LAG = 70 // ms: the time constant of its glide after the pointer
  const FOLLOW_MARGIN = 12 // px it keeps from the frame's edges and from the bar
  const FOLLOW_SETTLE = 0.5 // px from its aim where the glide stops
  const FOLLOW_AWAY = '.cnys-pl__bar, .cnys-pl__menu, .cnys-pl__away' // over these it goes back to the middle
  const seekStep = () => pref(SEEK_KEY, SEEK_STEPS, SEEK_DEFAULT)
  const hideDelay = () => pref(HIDE_KEY, HIDE_DELAYS, HIDE_DEFAULT)

  // The stream's link, a page of the settings («Ссылка на поток»).
  // Copy: the site's playlist (.m3u8) of what plays now (voice-over, season, episode, the quality chosen in
  // «Качество»), for another player; the CDN signs a link for about a day and serves it to any page.
  // Paste: a link put into the page's field, or pasted onto the player (Ctrl+V), plays in this player in
  // place of the episode, apart from it: the site's saves, the extension's history and the room do not hear
  // it, and «Вернуться к серии» brings the episode back where it stood. A switch of episode or voice-over
  // ends it too. STREAM_ON = false leaves the player without the page, the paste and the gate.
  const STREAM_ON = true
  const STREAM_ENDPOINT = '/ajax/get_cdn_series/'
  const STREAM_CACHE_TTL = 10 * 60 * 1000 // ms the site's answer serves the same choice
  const COPIED_SHOWN = 1600 // ms a copied row says so
  const BACK_SEEK_STEP = 200 // ms between looks at the incoming file
  const FOREIGN = 'cnys-foreign' // on <html> while a pasted link plays (CSS and the extension's own world)
  const FOREIGN_HEARD = new Set(['fullscreen', 'exitfullscreen']) // player events the page still hears then
  const ROOM_BUSY = new Set(['connecting', 'waiting', 'live', 'lost']) // room states a pasted link gives way to
  const ROOM_TOGETHER = 'live' // the room's state with others in it
  // What the room asks of the viewer before the film can go on here (room.js, askFor): an invitation to
  // take, a play the browser refused. The big button asks for it. Read from the room's root: data-ask
  // (what), data-ask-line (the button's line), data-ask-light (on while the room plays), data-ask-skip (the
  // word of the quiet way out, when there is one).
  const ROOM_ASK_ATTRS = ['data-ask', 'data-ask-line', 'data-ask-light', 'data-ask-skip']
  const ROOM_ASK_TAKE_EVENT = 'cnys-ask-take' // the big button pressed with no file to play, for room.js
  const ROOM_ASK_SKIP_EVENT = 'cnys-ask-skip' // the quiet way out pressed, for room.js
  const ROOM_LINK_EVENT = 'cnys-room-link' // to room.js: a link pasted on a refused title, for the others
  const PLAYFROM = 'pljsplayfrom' // Playerjs's saved places in localStorage
  // A file on its way (showSwitch): the state on <html> while it loads, the words under the ring on the stage,
  // and the state once it has not come in SWITCH_FAIL_MS (the player says so, with «Повторить»).
  const SWITCHING = 'cnys-switching'
  const SWITCH_LABEL = '--cnys-switching'
  const SWITCH_FAILED = 'cnys-switch-failed'
  const STAGE = '#player'
  const PLAYER_VIDEO = '#oframecdnplayer video'
  const SWITCH_FAIL_MS = 30000 // ms
  const SWITCH_STEP = 150 // ms between looks at the incoming file
  const RETRY_WAKE_MS = 1500 // a file asked for again and still not loading this long after is woken (wakeFile)
  // A voice-over or an episode chosen plays once its file is here: an episode always, a voice-over if the
  // film was playing. In a room with others the room decides that for everyone (room.js). False: the new
  // file stands as the site leaves it.
  const SWITCH_PLAYS_ON = true
  const LINK_LABEL = 'Поток по ссылке'
  const ROOM_LINK_LABEL = 'Поток комнаты'
  const QUALITY_PAGE = 'quality' // the settings' page of qualities, their links and the field for one's own
  const PASTE_FIELD = 'cnys-pl-paste' // id of its field
  const PASTE_NOTE = 'cnys-pl-paste-note' // id of the hint (or complaint) under it
  const PASTE_HINT = `Или ${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ + V' : 'Ctrl + V'} над плеером`
  // A title the site refuses in this region: refused.js built the player without a file, and puts this
  // class on <html> first. Until a link plays, the player is bare: the bar without play, and the site's word
  // with the field for a link in the middle. Every file here is a link, pasted or handed over by the room
  // (room.js): no episode to go back to, no episode's link to copy, and a switch of episode on the page does
  // not end what plays.
  const REFUSED = 'cnys-refused'
  const refused = STREAM_ON && root.classList.contains(REFUSED)
  // The keys a bare player still answers: full screen, the sound, the menu's Escape. Play and seek have no file.
  const BARE_KEYS = new Set(['KeyF', 'KeyM', 'ArrowUp', 'ArrowDown', 'Escape'])
  const BARE_FIELD = 'cnys-pl-bare-field' // id of the bare player's field
  const BARE_NOTE = 'cnys-pl-bare-note' // id of the hint (or complaint) under it
  // A playlist the player can take as one file: http(s), a path ending in .m3u8, and none of the characters
  // Playerjs reads as its own syntax ("[720p]a,[1080p]b", "{lang}", "a or b").
  const isStreamLink = text => {
    if (!text || /[[\]{},\s]/.test(text)) return false
    try {
      const url = new URL(text)
      return /^https?:$/.test(url.protocol) && /\.m3u8$/i.test(url.pathname)
    } catch {
      return false
    }
  }
  // What the site's own switches send. The title's numbers stand in its inline call: initCDNSeriesEvents(id,
  // voice, season, episode…) or initCDNMoviesEvents(id, voice, camrip, ads, director…), there from the page's
  // load and never changed, so read once; the voice-over and the episode chosen since are the active items.
  let titleCall
  const streamRequest = () => {
    if (titleCall === undefined) {
      const code = [...document.scripts].map(s => s.textContent).find(t => t.includes('initCDN')) || ''
      titleCall = code.match(/initCDN(Series|Movies)Events\((\d+),\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*(\d+))?/)
    }
    if (!titleCall) return null
    const [, kind, id, voice, a, b, c] = titleCall
    const chosen = document.querySelector('.b-translator__item.active')?.dataset || {}
    const body = new URLSearchParams({ id, translator_id: chosen.translator_id || voice, favs: document.querySelector('#ctrl_favs')?.value || '' })
    if (kind === 'Series') {
      const episode = document.querySelector('.b-simple_episode__item.active')?.dataset || {}
      body.set('season', episode.season_id || a)
      body.set('episode', episode.episode_id || b)
      body.set('action', 'get_stream')
    } else {
      body.set('is_camrip', chosen.camrip ?? a)
      body.set('is_ads', chosen.ads ?? b)
      body.set('is_director', chosen.director ?? c ?? '0')
      body.set('action', 'get_movie')
    }
    return body
  }
  const choiceKey = () => streamRequest()?.toString() || ''
  const isSeries = () => streamRequest()?.get('action') === 'get_stream'
  // The site's answer for the choice, kept a while: the copy page opens again without a wait.
  let streamCache = null
  const streamAnswer = async () => {
    const body = streamRequest()
    if (!body) throw new Error('no title')
    const key = body.toString()
    if (streamCache?.key === key && Date.now() - streamCache.at < STREAM_CACHE_TTL) return streamCache.answer
    const response = await fetch(`${STREAM_ENDPOINT}?t=${Date.now()}`, { method: 'POST', body, headers: { 'X-Requested-With': 'XMLHttpRequest' } })
    const answer = await response.json()
    if (!answer?.success || !answer.url) throw new Error(answer?.message || 'no stream')
    streamCache = { key, at: Date.now(), answer }
    return answer
  }
  // The answer's url lists the mirrors of each quality, worst first: "[360p]https://a/….m3u8 or
  // https://b/….m3u8,[480p]…". A label may carry the site's markup (a Premium mark): only its words stay.
  const streamLinks = text => {
    const out = []
    for (const [, label, mirrors] of String(text || '').matchAll(/\[([^\]]+)\]([^,[]+)/g)) {
      const link = mirrors
        .split(' or ')
        .map(s => s.trim())
        .find(isStreamLink)
      const quality = label.replace(/<[^>]*>/g, '').trim()
      if (link && quality) out.push({ quality, link })
    }
    return out
  }
  const escape = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  // host: where the old way's textarea stands for a moment. Inside an open menu it keeps the menu open (a
  // focus that leaves the menu closes it).
  const copyText = async (text, host = document.body) => {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {}
    // The old way, for a page the clipboard API refuses (the document lost the focus meanwhile).
    const field = Object.assign(document.createElement('textarea'), { value: text })
    field.style.cssText = 'position:fixed;opacity:0'
    host.append(field)
    field.select()
    const done = document.execCommand('copy')
    field.remove()
    if (!done) throw new Error('clipboard')
  }

  // A pasted link playing. One owner for its moves: start, the way back (one at a time; a second press waits
  // for the first), and the end when the site puts a file of its own in. Each file load bumps `loads`, so a
  // way back overtaken by a switch, or its seek, gives up.
  // foreign: { time, places, choice, back, link } — where the episode stood, Playerjs's saved places as they
  // were, the voice-over and episode chosen then, the way back under way, the link that plays.
  let foreign = null
  let loads = 0
  const listeners = new Set() // the bar of the moment redraws its sign and its page
  const changed = () => listeners.forEach(listener => listener())
  let ownFile = false // our own api('file'), told apart from the site's switch
  const setFile = (...args) => {
    if (args[0] === 'file') loads++
    ownFile = true
    try {
      return api(...args)
    } finally {
      ownFile = false
    }
  }
  const roomBusy = () => ROOM_BUSY.has(document.querySelector('.cnys-room')?.dataset.state)
  const roomTogether = () => document.querySelector('.cnys-room')?.dataset.state === ROOM_TOGETHER
  // The room's root data while it asks for the viewer's press; null when it asks for nothing.
  const roomAsk = () => {
    const room = document.querySelector('.cnys-room')
    return room?.dataset.ask ? room.dataset : null
  }
  // This title's places only («pljsplayfrom_rezka.ag94576-35-1-2»: the site's host, the title's id, the
  // voice-over, season and episode): other tabs keep writing theirs meanwhile.
  const ownPlace = key => {
    const id = (streamRequest(), titleCall?.[2])
    return !!id && new RegExp(`^${PLAYFROM}_\\D*${id}(-|$)`).test(key)
  }
  const savedPlaces = () => {
    const out = {}
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && ownPlace(key)) out[key] = localStorage.getItem(key)
      }
    } catch {}
    return out
  }
  const putPlacesBack = saved => {
    try {
      for (const key of Object.keys(savedPlaces())) if (!(key in saved)) localStorage.removeItem(key)
      for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value)
    } catch {}
  }
  // A file on its way (a voice-over, an episode, a quality, a link, the episode back): the old frame dims under a
  // turning ring with what is coming written under it (player.css, cnys-switching), until the new file has a
  // frame (or, untilFrame false, until the caller ends it). One not here in SWITCH_FAIL_MS is said to have
  // failed, in failText, with «Повторить» (retry) when there is one; a frame that comes later still ends it.
  // Only the latest switch ends or fails: one begun since keeps the state. from: the source the new file is
  // told apart from, when the switch is a second try of one whose file came and never got a frame.
  let switchNow = 0 // the switch shown, by its number
  let switches = 0
  let failure = null // { text, retry } of the switch shown as failed
  const paintFailure = () => {
    root.classList.toggle(SWITCH_FAILED, !!failure)
    for (const node of document.querySelectorAll('.cnys-pl__fail-text')) node.textContent = failure?.text || ''
    for (const node of document.querySelectorAll('.cnys-pl__fail-retry')) node.hidden = !failure?.retry
  }
  const showSwitch = (label, { untilFrame = true, failText = '', retry = null, from } = {}) => {
    const stage = document.querySelector(STAGE) || root
    const playerVideo = () => document.querySelector(PLAYER_VIDEO)
    const before = from ?? (playerVideo()?.currentSrc || '')
    const token = (switchNow = ++switches)
    failure = null
    paintFailure()
    stage.style.setProperty(SWITCH_LABEL, JSON.stringify(label))
    root.classList.add(SWITCHING)
    const since = Date.now()
    const ours = () => switchNow === token
    const framed = () => {
      const v = playerVideo()
      return !!v && !!v.currentSrc && v.currentSrc !== before && v.readyState >= 2
    }
    const unshow = () => {
      root.classList.remove(SWITCHING)
      stage.style.removeProperty(SWITCH_LABEL)
    }
    const end = () => {
      clearInterval(timer)
      if (!ours()) return
      switchNow = 0
      unshow()
      if (failure) {
        failure = null
        paintFailure()
      }
    }
    const timer = setInterval(() => {
      if (!ours()) return clearInterval(timer)
      if (untilFrame && framed()) return end()
      if (failure || Date.now() - since < SWITCH_FAIL_MS) return
      unshow()
      if (!failText) return end()
      failure = { text: failText, retry }
      paintFailure()
    }, SWITCH_STEP)
    return { end, framed, ours, before }
  }

  // The link in, paused where it starts: what the room hands a refused title, and a paste there while others
  // watch (the room says where to go). startForeign plays it as well.
  const loadForeign = (link, label = LINK_LABEL, from) => {
    const shown = showSwitch(label, {
      failText: label === ROOM_LINK_LABEL ? 'Не удалось загрузить поток комнаты' : 'Не удалось загрузить поток по ссылке',
      retry: () => loadForeign(link, label, shown.before),
      from,
    })
    if (!foreign) {
      foreign = { time: Number(api('time')) || 0, places: savedPlaces(), choice: choiceKey(), back: null, link }
      // Kept aside and taken away: Playerjs would start the pasted link at the episode's place.
      putPlacesBack({})
    }
    foreign.link = link
    root.classList.add(FOREIGN)
    setFile('subtitle', '')
    setFile('file', link)
    changed()
    // A second try (from: the first one's source) after a failure.
    if (from !== undefined) wakeFile(shown)
  }
  const startForeign = link => {
    loadForeign(link)
    api('play')
  }
  // The state alone: the site has already put a file of its own in (a switch), or the episode comes back.
  const endForeign = () => {
    if (!foreign) return
    putPlacesBack(foreign.places)
    foreign = null
    root.classList.remove(FOREIGN)
    changed()
  }
  // The site's answer for the choice on screen put in as its own switch hands it over: file, subtitles, frames.
  const putChoice = answer => {
    setFile('file', answer.url)
    if (answer.subtitle) setFile('subtitle', answer.subtitle)
    if (answer.thumbnails) setFile('thumbnails', answer.thumbnails)
  }
  // The episode back, as the site's own switch hands it over, where it stood, paused. The seek waits for the
  // episode's own file: right after api('file') the player still answers for the old. Shown from the press, the
  // site's answer included, until the episode stands where it stood; not there in SWITCH_FAIL_MS, it is said to
  // have failed, with «Повторить» (the episode's file asked for and put in again, to the same place).
  const backToEpisode = () => {
    const mine = foreign
    if (!mine) return Promise.resolve()
    if (mine.back) return mine.back
    const what = isSeries() ? 'серии' : 'фильму'
    const failText = `Не удалось загрузить ${isSeries() ? 'серию' : 'фильм'}`
    const shown = showSwitch(`Возврат к ${what}`, { untilFrame: false, failText })
    mine.back = (async () => {
      const answer = await streamAnswer()
      if (foreign !== mine) return shown.end()
      api('pause')
      endForeign()
      const was = document.querySelector(PLAYER_VIDEO)?.currentSrc
      putChoice(answer)
      // retried: the episode's file asked for and put in again first.
      const back = (from, retried) => {
        const again = showSwitch(`Возврат к ${what}`, { untilFrame: false, failText, from, retry: () => back(from, true) })
        const putBack = () => {
          const load = loads
          const seek = () => {
            if (foreign || loads !== load || !again.ours()) return again.end()
            const now = document.querySelector(PLAYER_VIDEO)
            if (now && now.currentSrc && now.currentSrc !== from && now.readyState >= 1 && Number(api('duration')) > 0) {
              now.addEventListener('seeked', again.end, { once: true })
              api('seek', mine.time)
            } else setTimeout(seek, BACK_SEEK_STEP)
          }
          seek()
        }
        if (!retried) return putBack()
        streamCache = null
        streamAnswer()
          .then(fresh => {
            if (foreign || !again.ours()) return
            putChoice(fresh)
            wakeFile(again)
            putBack()
          })
          .catch(() => {})
      }
      back(was)
    })()
      .catch(error => {
        shown.end()
        throw error
      })
      .finally(() => {
        mine.back = null
      })
    return mine.back
  }
  // The site put a file in itself (its switch; player.js's api wrapper hears it), or the voice-over or episode
  // chosen moved (the lists' observer): the pasted link is over, the gate opens.
  const siteFile = () => {
    loads++
    endForeign()
  }
  const choiceMoved = () => {
    if (!refused && foreign && choiceKey() !== foreign.choice) siteFile()
  }
  if (STREAM_ON) {
    // While a pasted link plays, the page does not hear the player: the site would save its time as the
    // episode's and start the next episode at its end, the room would send it. player.js comes last of the
    // three page scripts (content.js), so this gate stands before cnys.js and room.js. On a refused title the
    // link is what is watched, and the room hears it; the site hears nothing there anyway (refused.js).
    const heard = window.PlayerjsEvents
    window.PlayerjsEvents = (event, id, data) => {
      if (foreign && !refused && !FOREIGN_HEARD.has(event)) return
      if (typeof heard === 'function') heard(event, id, data)
    }
    // room.js on a refused title: the room's link comes in through here, and the room asks what plays.
    window.cnysTakeLink = link => refused && isStreamLink(link) && loadForeign(link, ROOM_LINK_LABEL)
    // cnys.js keeps the extension's history: it asks before it writes a position.
    window.cnysForeign = () => !!foreign
    // A tab closed or left with a pasted link on: Playerjs's places go back as they were.
    window.addEventListener('pagehide', () => foreign && putPlacesBack(foreign.places))
    // A room going on (opened, or an invitation taken) while a pasted link plays: the episode comes back,
    // or at least the gate opens, so the room hears the player.
    const room = document.querySelector('.cnys-room')
    if (room)
      new MutationObserver(() => {
        if (!refused && foreign && roomBusy()) backToEpisode().catch(endForeign)
      }).observe(room, { attributes: true, attributeFilter: ['data-state'] })
  }

  // A quality chosen in the settings is another file, and Playerjs starts it whatever stood before, then seeks
  // it back to the old place: a film that stood paused would play, and the room would hear a play and a seek
  // of the viewer's own and pass them to everyone. Until the new file has its frame (holdQuiet), the page
  // does not hear the player, room.js asks window.cnysQuiet before it sends a seek, and a film that stood
  // paused is paused again as Playerjs starts it. A file asked for again after a failure is woken the same way
  // (wakeFile).
  let quietHold = null // { paused, letPause, until }
  const holding = () => !!quietHold && Date.now() < quietHold.until
  {
    const heard = window.PlayerjsEvents
    window.PlayerjsEvents = (event, id, data) => {
      if (holding() && !FOREIGN_HEARD.has(event)) {
        // The pause holdQuiet makes for the room is the one event the room hears.
        if (event === 'pause' && quietHold.letPause) quietHold.letPause = false
        else {
          if (event === 'play' && quietHold.paused) setTimeout(() => api('pause'))
          return
        }
      }
      if (typeof heard === 'function') heard(event, id, data)
    }
    window.cnysQuiet = holding
  }
  // With others in the room a film that plays is paused for everyone at once (the pause is heard), and played
  // again for everyone from the same place once the new file has its frame: the viewer who changed the
  // quality does not fall behind by the time it loaded. Alone, it goes on as it stood.
  const holdQuiet = (shown, wasPlaying) => {
    const together = wasPlaying && roomTogether()
    const hold = (quietHold = { paused: !wasPlaying || together, letPause: together, until: Date.now() + SWITCH_FAIL_MS })
    if (together) api('pause')
    const timer = setInterval(() => {
      const v = document.querySelector(PLAYER_VIDEO)
      if (quietHold !== hold) return clearInterval(timer)
      if (!(shown.framed() && v && !v.seeking) && holding()) return
      clearInterval(timer)
      if (hold.paused && v && !v.paused) api('pause')
      // The pause above is Playerjs's own news too: heard by nobody, the hold ends a step later.
      setTimeout(() => {
        if (quietHold !== hold) return
        quietHold = null
        if (together) api('play')
      }, SWITCH_STEP)
    }, SWITCH_STEP)
  }
  // After a file that failed to load, Playerjs asks for the next one only once it is played (measured: no request
  // at all, paused, for 10 s): a file put in again that is still not loading after RETRY_WAKE_MS is played in
  // silence, and paused again as it starts.
  const wakeFile = shown =>
    setTimeout(() => {
      if (!shown.ours() || shown.framed() || (document.querySelector(PLAYER_VIDEO)?.readyState ?? 0) > 0) return
      holdQuiet(shown, false)
      api('play')
    }, RETRY_WAKE_MS)

  // A voice-over or an episode chosen (title.js says so from the deck's click, the room's clicks among them):
  // the site asks for the new file and puts it in, the old frame meanwhile dims under the ring (showSwitch),
  // for as long as the file takes. Not here in SWITCH_FAIL_MS, the player says so, and «Повторить» asks the site
  // for the choice's file again. Once it has a frame it plays as SWITCH_PLAYS_ON says, unless a room with others
  // decides for everyone (room.js answers window.cnysSwitchOwned). The episode content.js clicks to bring the
  // season and episode back after a voice-over is part of that switch, as is a press repeated.
  let following = null // { want, at, plays, shown } of the switch under way
  // The last file put in (the api wrapper below): when, and the source it replaced. A switch's file is the one
  // put in after its click, with a frame of its own.
  let lastFile = null // { at, from }
  const fileFramed = since => {
    const v = document.querySelector(PLAYER_VIDEO)
    return !!lastFile && lastFile.at > since && !!v?.currentSrc && v.currentSrc !== lastFile.from && v.readyState >= 2
  }
  const isChosen = want =>
    (!want.translator || !!document.querySelector(`.b-translator__item.active[data-translator_id="${want.translator}"]`)) &&
    (!want.episode ||
      !!document.querySelector(`.b-simple_episode__item.active[data-season_id="${want.season}"][data-episode_id="${want.episode}"]`))
  const followSwitch = ({ kind, label, translator = '', season = '', episode = '', at = Date.now() }) => {
    if (refused) return
    const v = document.querySelector(PLAYER_VIDEO)
    const under = following?.shown.ours() ? following : null
    if (under && kind === 'episode' && under.want.translator && !under.want.episode) {
      under.want = { ...under.want, season, episode }
      under.at = at
      return
    }
    const want = kind === 'voice' ? { translator, season: '', episode: '' } : { translator: '', season, episode }
    if (under && JSON.stringify(under.want) === JSON.stringify(want)) return
    const mine = {
      want,
      at,
      plays: SWITCH_PLAYS_ON && (kind === 'episode' || (!!v && !v.paused && !v.ended)),
      shown: null,
    }
    following = mine
    const show = from => {
      mine.shown = showSwitch(label, {
        untilFrame: false,
        from,
        failText: `Не удалось загрузить ${kind === 'voice' ? 'озвучку' : 'серию'}`,
        retry: () => {
          if (following !== mine) return
          const before = mine.shown.before
          show(before)
          streamCache = null
          streamAnswer()
            .then(answer => {
              if (following !== mine || !mine.shown.ours() || !isChosen(mine.want)) return
              putChoice(answer)
              wakeFile(mine.shown)
            })
            .catch(() => {})
        },
      })
      const shown = mine.shown
      const wait = setInterval(() => {
        if (!shown.ours()) return clearInterval(wait)
        // Woken in silence (wakeFile): played only once the silence is over.
        if (!(isChosen(mine.want) && (lastFile ? fileFramed(mine.at) : shown.framed())) || holding()) return
        clearInterval(wait)
        shown.end()
        if (following === mine) following = null
        if (mine.plays && !window.cnysSwitchOwned?.()) api('play')
      }, SWITCH_STEP)
    }
    show()
  }
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.cnys !== 'switch') return
    followSwitch(event.data)
  })

  const svg = (body, size = 24) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
  const ICONS = {
    play: svg('<path d="M7.5 4.8v14.4a.8.8 0 0 0 1.22.68l11.5-7.2a.8.8 0 0 0 0-1.36L8.72 4.12a.8.8 0 0 0-1.22.68Z" fill="currentColor" stroke="none"/>'),
    pause: svg('<rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/>'),
    volume: svg('<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4Z" fill="currentColor" stroke="none"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
    volumeLow: svg('<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4Z" fill="currentColor" stroke="none"/><path d="M15.5 9a4 4 0 0 1 0 6"/>'),
    muted: svg('<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4Z" fill="currentColor" stroke="none"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>'),
    next: svg('<path d="M5.5 5.6v12.8a.7.7 0 0 0 1.08.58l9.3-6.4a.7.7 0 0 0 0-1.16l-9.3-6.4a.7.7 0 0 0-1.08.58Z" fill="currentColor" stroke="none"/><path d="M19 5v14" stroke-width="2.2"/>'),
    subtitles: svg('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 12.5h3M13 12.5h4M7 15.5h6M15.5 15.5H17"/>'),
    settings: svg('<path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.5-2.4 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.6 7.6 0 0 0 7 6.5l-2.4-1-2 3.5 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.5 2.4-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.5-2-1.5Z"/>'),
    expand: svg('<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>'),
    collapse: svg('<path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20"/>'),
    back: svg('<path d="M15 5.5 8.5 12l6.5 6.5"/>', 20),
    more: svg('<path d="M9.5 5.5 16 12l-6.5 6.5"/>', 18),
    check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 18),
    undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', 18),
    // Copied: a clipboard with a tick — the bare tick is the chosen quality's mark in the same list.
    copied: svg('<rect x="8.5" y="3" width="7" height="3.5" rx="1"/><path d="M8.5 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1.5"/><path d="m9 13.5 2.2 2.2 4.3-4.4"/>', 18),
    link: svg('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>', 18),
    rewind: svg('<path d="M11 6.5 4.5 12l6.5 5.5v-11ZM20 6.5 13.5 12l6.5 5.5v-11Z" fill="currentColor" stroke="none"/>'),
    forward: svg('<path d="M13 6.5 19.5 12 13 17.5v-11ZM4 6.5 10.5 12 4 17.5v-11Z" fill="currentColor" stroke="none"/>'),
  }

  const clock = seconds => {
    const total = Math.max(0, Math.floor(Number(seconds) || 0))
    const h = Math.floor(total / 3600)
    const m = Math.floor((total % 3600) / 60)
    const s = String(total % 60).padStart(2, '0')
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
  }
  // «1 час 2 минуты 5 секунд» for a screen reader.
  const spoken = seconds => {
    const total = Math.max(0, Math.floor(Number(seconds) || 0))
    const parts = []
    const h = Math.floor(total / 3600)
    const m = Math.floor((total % 3600) / 60)
    if (h) parts.push(`${h} ч`)
    if (m || h) parts.push(`${m} мин`)
    parts.push(`${total % 60} с`)
    return parts.join(' ')
  }
  const speedLabel = value => (Number(value) === 1 ? 'Обычная' : `${String(value).replace('.', ',')}×`)

  // The poster: the box after the video's. cnys.js names it #player_poster only once the page has loaded,
  // later than the layer is built, so it is found by its place too.
  const POSTER = '#player_poster, #pjsfrrscdnplayer + pjsdiv + pjsdiv'
  // Playerjs draws each control as a box with the same inline signature; its subtitles and notices are
  // boxes of their own and stay. Boxes the player adds later (an advertisement, a notice) are left alone.
  const isNative = node =>
    node.tagName === 'PJSDIV' &&
    !node.querySelector('video') &&
    !node.matches(POSTER) &&
    !/text-align:\s*center/.test(node.getAttribute('style') || '') &&
    !/rgb\(225, 226, 137\)|color:\s*rgb\(34, 34, 34\)/.test(node.getAttribute('style') || '') &&
    (!!node.querySelector('svg, #cdnplayer_settings, #cdnplayer_playlist') ||
      /font-size:\s*14px|height:\s*40px/.test(node.getAttribute('style') || ''))
  // The subtitles: a centred box standing on the bottom edge. The video's own box is centred too, so the
  // video and the bottom edge tell them apart.
  const isSubtitles = node =>
    node.tagName === 'PJSDIV' &&
    !node.querySelector('video') &&
    /text-align:\s*center/.test(node.getAttribute('style') || '') &&
    /bottom:/.test(node.getAttribute('style') || '')

  function build(frame) {
    if (frame.querySelector(':scope > .cnys-pl')) return
    const video = () => frame.querySelector('video')
    // The shape of the picture on the holder of the player and its light (PICTURE_FIT_ON). The box eases
    // into it for as long as title.css's transition under PICTURE_RESHAPING lasts.
    let reshaped = 0
    const fitPicture = v => {
      const holder = frame.closest('#cdnplayer-container')
      if (!holder || !v.videoWidth || !v.videoHeight) return
      const ratio = Math.min(PICTURE_RATIO_MAX, Math.max(PICTURE_RATIO_MIN, v.videoWidth / v.videoHeight))
      const value = ratio.toFixed(4)
      if (holder.style.getPropertyValue(PICTURE_RATIO) === value) return
      holder.classList.add(PICTURE_RESHAPING)
      holder.style.setProperty(PICTURE_RATIO, value)
      const box = holder.querySelector(':scope > #cdnplayer')
      const lasts = box ? Math.max(...getComputedStyle(box).transitionDuration.split(',').map(parseFloat)) * 1000 : 0
      clearTimeout(reshaped)
      reshaped = setTimeout(() => holder.classList.remove(PICTURE_RESHAPING), (lasts || 0) + 50)
    }

    for (const node of frame.children) {
      if (isNative(node)) node.dataset.cnysNative = ''
      else if (isSubtitles(node)) node.dataset.cnysSubs = ''
    }

    const el = document.createElement('div')
    el.className = 'cnys-pl'
    el.innerHTML = `
      <div class="cnys-pl__scrim" aria-hidden="true"></div>
      <div class="cnys-pl__top"><b class="cnys-pl__title"></b><span class="cnys-pl__episode"></span></div>
      ${STREAM_ON ? `<div class="cnys-pl__away" hidden>${ICONS.link}<span>Поток по ссылке</span><button class="cnys-pl__away-back" type="button"></button></div>` : ''}
      <button class="cnys-pl__big" type="button" aria-label="Смотреть">${ICONS.play}</button>
      <span class="cnys-pl__resume" aria-hidden="true" hidden></span>
      <button class="cnys-pl__skip" type="button" hidden></button>
      <div class="cnys-pl__spin" aria-hidden="true"></div>
      <div class="cnys-pl__fail" role="alert"><p class="cnys-pl__fail-text"></p><button class="cnys-pl__go cnys-pl__fail-retry" type="button" hidden>Повторить</button></div>
      <div class="cnys-pl__flash" aria-hidden="true"></div>
      <span class="cnys-pl__live" role="status" aria-live="polite"></span>
      <div class="cnys-pl__bar">
        <div class="cnys-pl__track" role="slider" tabindex="0" aria-label="Перемотка" aria-valuemin="0">
          <div class="cnys-pl__rail"><i class="cnys-pl__buffered"></i><i class="cnys-pl__hovered"></i><i class="cnys-pl__played"></i></div>
          <i class="cnys-pl__knob"></i>
          <span class="cnys-pl__peek"><span class="cnys-pl__still" hidden></span><span class="cnys-pl__tip"></span></span>
        </div>
        <div class="cnys-pl__row">
          <div class="cnys-pl__group">
            <button class="cnys-pl__btn cnys-pl__play" type="button" aria-label="Смотреть">${ICONS.play}</button>
            <div class="cnys-pl__volume">
              <button class="cnys-pl__btn cnys-pl__mute" type="button" aria-label="Выключить звук">${ICONS.volume}</button>
              <input class="cnys-pl__level" type="range" min="0" max="1" step="0.05" aria-label="Громкость">
            </div>
            <span class="cnys-pl__time"><span class="cnys-pl__now">0:00</span><span class="cnys-pl__sep"> / </span><span class="cnys-pl__total">0:00</span></span>
          </div>
          <div class="cnys-pl__deck"></div>
          <div class="cnys-pl__group">
            <div class="cnys-pl__room"></div>
            <button class="cnys-pl__btn cnys-pl__next" type="button" title="Следующая серия" hidden>${ICONS.next}</button>
            <button class="cnys-pl__btn cnys-pl__cc" type="button" title="Субтитры · C" aria-label="Субтитры" aria-pressed="false" hidden>${ICONS.subtitles}</button>
            <button class="cnys-pl__btn cnys-pl__gear" type="button" title="Настройки" aria-label="Настройки" aria-haspopup="menu" aria-controls="cnys-pl-menu" aria-expanded="false">${ICONS.settings}</button>
            <button class="cnys-pl__btn cnys-pl__full" type="button" aria-label="Во весь экран">${ICONS.expand}</button>
          </div>
        </div>
      </div>
      <div class="cnys-pl__menu" id="cnys-pl-menu" role="menu" aria-label="Настройки" hidden></div>
      ${
        refused
          ? `<div class="cnys-pl__bare">
              <p class="cnys-pl__bare-title">Недоступно в вашем регионе</p>
              <label class="cnys-pl__bare-text" for="${BARE_FIELD}">Открыть по ссылке на поток</label>
              <form class="cnys-pl__paste" novalidate>
                <input class="cnys-pl__field" id="${BARE_FIELD}" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://…/playlist.m3u8" aria-describedby="${BARE_NOTE}">
                <button class="cnys-pl__go" type="submit">Открыть</button>
              </form>
              <p class="cnys-pl__note" id="${BARE_NOTE}">${PASTE_HINT}</p>
            </div>`
          : ''
      }
    `
    frame.append(el)
    // title.js waits for this to move the deck (voice-over, season and episode) into the bar, cnys.js to
    // move the room button there.
    document.dispatchEvent(new Event('cnys-player-ready'))

    const $ = selector => el.querySelector(selector)
    const ui = {
      big: $('.cnys-pl__big'),
      resume: $('.cnys-pl__resume'),
      skip: $('.cnys-pl__skip'),
      flash: $('.cnys-pl__flash'),
      live: $('.cnys-pl__live'),
      track: $('.cnys-pl__track'),
      played: $('.cnys-pl__played'),
      buffered: $('.cnys-pl__buffered'),
      hovered: $('.cnys-pl__hovered'),
      knob: $('.cnys-pl__knob'),
      tip: $('.cnys-pl__tip'),
      bar: $('.cnys-pl__bar'),
      peek: $('.cnys-pl__peek'),
      still: $('.cnys-pl__still'),
      play: $('.cnys-pl__play'),
      mute: $('.cnys-pl__mute'),
      level: $('.cnys-pl__level'),
      now: $('.cnys-pl__now'),
      total: $('.cnys-pl__total'),
      next: $('.cnys-pl__next'),
      cc: $('.cnys-pl__cc'),
      gear: $('.cnys-pl__gear'),
      full: $('.cnys-pl__full'),
      menu: $('.cnys-pl__menu'),
      title: $('.cnys-pl__title'),
      episode: $('.cnys-pl__episode'),
      away: $('.cnys-pl__away'),
      awayBack: $('.cnys-pl__away-back'),
      bareField: $(`#${BARE_FIELD}`),
    }
    // A switch whose file did not come (showSwitch): said in the middle, with «Повторить» where there is a way.
    $('.cnys-pl__fail-retry').addEventListener('click', () => failure?.retry?.())
    paintFailure()

    // ---------- State ----------
    const duration = () => Number(api('duration')) || video()?.duration || 0
    const current = () => {
      const v = video()
      return v && v.readyState > 0 ? v.currentTime : Number(api('time')) || 0
    }
    const playing = () => {
      const v = video()
      return v ? !v.paused && !v.ended : api('playing') === true
    }
    const fullscreen = () => (document.fullscreenElement || document.webkitFullscreenElement) === frame
    let dragging = null
    let menuOpen = false

    const set = (name, on) => el.classList.toggle(name, !!on)

    // Until the length is known (a series reads it late) there is no time to show and nothing to seek.
    // A screen reader on the track would read the time out every second while the film plays: it hears
    // where the film is when it stands, when it is dragged or sought (force), or when the track is not
    // the focus.
    // It runs with every frame while the film plays: the words and the attributes change once a second, and
    // are written only then. Rewritten every frame, each laid the bar out anew and told the accessibility
    // tree of a change that was not one.
    const write = (node, value) => {
      if (node.textContent !== value) node.textContent = value
    }
    const attr = (name, value) => {
      if (ui.track.getAttribute(name) !== value) ui.track.setAttribute(name, value)
    }
    const paintTime = (time, force = false) => {
      const total = duration()
      const part = total ? Math.min(1, Math.max(0, time / total)) : 0
      set('has-duration', total > 0)
      if (ui.track.inert !== !(total > 0)) ui.track.inert = !(total > 0)
      ui.played.style.transform = `scaleX(${part})`
      ui.knob.style.left = `${part * 100}%`
      write(ui.now, clock(time))
      write(ui.total, clock(total))
      attr('aria-valuemax', String(Math.round(total)))
      if (force || dragging || !playing() || document.activeElement !== ui.track) {
        attr('aria-valuenow', String(Math.round(time)))
        attr('aria-valuetext', `${spoken(time)} из ${spoken(total)}`)
      }
    }
    const paintBuffer = () => {
      const v = video()
      const total = duration()
      if (!v || !total) return
      const time = v.currentTime
      let end = 0
      for (let i = 0; i < v.buffered.length; i++) {
        if (v.buffered.start(i) <= time + 1) end = Math.max(end, v.buffered.end(i))
      }
      ui.buffered.style.transform = `scaleX(${Math.min(1, end / total)})`
    }
    // Started once the video has played on this page. Before that the big button stays, and when Playerjs
    // has brought back a saved place it says where the film goes on from.
    let started = false
    const paintPlay = () => {
      const on = playing()
      started = started || on || api('started') === true
      // The room asking for the viewer's press words the big button's line, with its light and, for an
      // invitation, the quiet way out under it. It brings the button back over a film already started:
      // the press is what the film waits for.
      const ask = on ? null : roomAsk()
      set('is-playing', on)
      set('is-started', started && !ask)
      set('is-asked', ask)
      // Once started, the button and the line keep their last words: they fade out with them (player.css,
      // the exit), and a line hidden here would drop out at once instead.
      if (ask) {
        const line = ask.askLine || ''
        ui.resume.hidden = !line
        ui.resume.textContent = line
        ui.resume.dataset.light = ask.askLight || ''
        ui.big.setAttribute('aria-label', line || 'Смотреть')
        ui.skip.hidden = !ask.askSkip
        ui.skip.textContent = ask.askSkip || ''
      } else if (!started) {
        const from = current()
        ui.resume.hidden = from < 5
        ui.resume.textContent = from < 5 ? '' : `Продолжить с ${clock(from)}`
        delete ui.resume.dataset.light
        ui.big.setAttribute('aria-label', from < 5 ? 'Смотреть' : `Продолжить с ${clock(from)}`)
        ui.skip.hidden = true
      }
      ui.play.innerHTML = on ? ICONS.pause : ICONS.play
      ui.play.setAttribute('aria-label', on ? 'Пауза' : 'Смотреть')
      ui.play.title = on ? 'Пауза · K' : 'Смотреть · K'
      if (!on) wake()
    }
    const paintVolume = () => {
      const v = video()
      const muted = v ? v.muted : api('muted') === true
      const level = v ? v.volume : Number(api('volume')) || 0
      const silent = muted || level === 0
      ui.mute.innerHTML = silent ? ICONS.muted : level < 0.5 ? ICONS.volumeLow : ICONS.volume
      ui.mute.setAttribute('aria-label', silent ? 'Включить звук' : 'Выключить звук')
      ui.mute.title = silent ? 'Включить звук · M' : 'Выключить звук · M'
      ui.level.value = String(silent ? 0 : level)
      ui.level.setAttribute('aria-valuetext', silent ? 'Звук выключен' : `${Math.round(level * 100)}%`)
      ui.level.style.setProperty('--level', `${(silent ? 0 : level) * 100}%`)
    }
    const paintFull = () => {
      const on = fullscreen()
      set('is-fs', on)
      ui.full.innerHTML = on ? ICONS.collapse : ICONS.expand
      ui.full.setAttribute('aria-label', on ? 'Выйти из полноэкранного режима' : 'Во весь экран')
      ui.full.title = on ? 'Выйти из полноэкранного режима · F' : 'Во весь экран · F'
    }

    // What is on: for the title in full screen and the next-episode button.
    const activeEpisode = () => document.querySelector('.b-simple_episode__item.active')
    const paintTitle = () => {
      ui.title.textContent = document.querySelector('.b-post__title h1')?.textContent.trim() || ''
      const season = document.querySelector('.b-simple_season__item.active')
      const seasons = document.querySelectorAll('.b-simple_season__item').length
      const episode = activeEpisode()
      const parts = []
      if (season && seasons > 1) parts.push(`${season.dataset.tab_id} сезон`)
      if (episode) parts.push(`${episode.dataset.episode_id} серия`)
      ui.episode.textContent = parts.join(', ')
      // A refused title has no next file to switch to.
      const next = refused ? null : episode?.nextElementSibling
      ui.next.hidden = !next
      if (next) ui.next.setAttribute('aria-label', `Следующая серия: ${next.dataset.episode_id}`)
      paintSubtitles()
    }
    const subtitleList = () => {
      const list = api('subtitles')
      return Array.isArray(list) ? list.filter(Boolean) : []
    }
    let lastSubtitle = ''
    const subtitleOn = () => {
      const value = api('subtitle')
      return !!value && subtitleList().includes(value)
    }
    const paintSubtitles = () => {
      const list = subtitleList()
      ui.cc.hidden = !list.length
      const on = subtitleOn()
      if (on) lastSubtitle = api('subtitle')
      set('has-cc-on', on)
      ui.cc.setAttribute('aria-pressed', String(on))
    }

    // ---------- Showing and hiding the controls ----------
    let idleTimer = 0
    // Chrome sends a pointer move when the page changes under a still pointer (the bar fading, for one):
    // only a move to another place wakes the controls.
    let lastX = -1
    let lastY = -1
    const moved = event => {
      if (event.clientX === lastX && event.clientY === lastY) return
      lastX = event.clientX
      lastY = event.clientY
      wake()
    }
    // A sheet of the deck open in the bar holds the controls, as the settings menu does; so do the pointer
    // resting on the bar and the focus of a viewer who moves with Tab — the bar going away under them would
    // let the next press land on the picture. Only Tab counts: a button clicked with the mouse keeps the
    // focus, and Chrome shows it as :focus-visible after the next key (an arrow, Escape), which held the
    // bar for the rest of the film.
    let tabbing = false
    window.addEventListener('keydown', event => event.key === 'Tab' && (tabbing = true), true)
    window.addEventListener('pointerdown', () => (tabbing = false), true)
    const held = () =>
      menuOpen ||
      dragging ||
      !!el.querySelector('.cnys-pick.is-open, .cnys-room.is-open') ||
      ui.bar.matches(':hover') ||
      (tabbing && el.contains(document.activeElement))
    const rest = delay => {
      clearTimeout(idleTimer)
      if (!playing()) return
      idleTimer = setTimeout(() => (held() ? rest(delay) : set('is-idle', true)), delay)
    }
    const wake = () => {
      set('is-idle', false)
      rest(hideDelay() * 1000)
    }
    el.addEventListener('pointermove', moved)
    el.addEventListener('pointerdown', wake)
    // room.js opens its sheet without a press on the bar too (an invitation, a link to watch together):
    // the bar comes back.
    document.addEventListener('cnys-player-wake', wake)
    el.addEventListener('focusin', wake)
    el.addEventListener('keydown', wake)
    el.addEventListener('pointerleave', () => rest(LEAVE_HIDE))

    // What a press found before anything answered it (the document closes the menu and the sheets on the
    // way down, the bar wakes): a press that only closes them, or only brings back the hidden bar, does
    // not also play or pause the film.
    let dismiss = false
    let wasIdle = false
    let pointerKind = 'mouse'
    el.addEventListener(
      'pointerdown',
      event => {
        dismiss = menuOpen || !!el.querySelector('.cnys-pick.is-open, .cnys-room.is-open')
        wasIdle = el.classList.contains('is-idle')
        pointerKind = event.pointerType || 'mouse'
      },
      true,
    )

    // Playerjs listens for keys on the document: the keys of the bar's own controls and of the settings
    // menu stay with them (Space on a button presses it, the arrows move in the menu and the sliders).
    const keep = event => {
      if (event.target.closest?.('button, input, [role="slider"], .cnys-pl__menu')) event.stopPropagation()
    }
    el.addEventListener('keydown', keep)
    el.addEventListener('keyup', keep)
    // A control of the bar pressed with a pointer does not keep the focus: Space would press it again (the
    // subtitles off, the next episode once more, the room left) instead of pausing, and the volume slider
    // would stay out after the pointer went. Read from document.activeElement: the speaker redraws its icon
    // in its own handler, so event.target is out of the page already. Sheets and the menu take the focus
    // themselves and keep it; a press from the keyboard (detail 0) keeps it too.
    ui.bar.addEventListener('click', event => {
      if (event.detail === 0) return
      const pressed = document.activeElement
      if (pressed && ui.bar.contains(pressed) && pressed.matches('button, input')) pressed.blur()
    })
    ui.level.addEventListener('pointerup', () => ui.level.blur())

    // ---------- Feedback in the middle ----------
    // The sign is drawn for the eye; what it means is said, in words, through a live region.
    const say = words => {
      ui.live.textContent = ''
      requestAnimationFrame(() => (ui.live.textContent = words))
    }
    let flashTimer = 0
    const flash = (icon, label = '', said = label) => {
      ui.flash.innerHTML = `${icon}${label ? `<span>${label}</span>` : ''}`
      if (said) say(said)
      ui.flash.classList.remove('is-shown')
      void ui.flash.offsetWidth
      ui.flash.classList.add('is-shown')
      clearTimeout(flashTimer)
      // As long as its animation (player.css): a calm fade is longer.
      flashTimer = setTimeout(() => ui.flash.classList.remove('is-shown'), calm.matches ? 900 : 700)
    }

    // ---------- Actions ----------
    // The viewer's own press ends a quality's hold (holdQuiet): it is news to the room.
    const toggle = () => {
      quietHold = null
      if (playing()) api('pause')
      else api('play')
    }
    const seekTo = time => {
      const total = duration()
      const target = Math.max(0, Math.min(total ? total - 0.5 : time, time))
      api('seek', target)
      paintTime(target, true)
      tipAtFilm(target)
      return target
    }
    const seekBy = delta => {
      const target = seekTo(current() + delta)
      flash(
        delta < 0 ? ICONS.rewind : ICONS.forward,
        `${delta < 0 ? '−' : '+'}${Math.abs(delta)} с`,
        `${delta < 0 ? 'Назад' : 'Вперёд'} на ${Math.abs(delta)} с, ${clock(target)}`,
      )
    }
    const setVolume = level => {
      const value = Math.round(Math.max(0, Math.min(1, level)) * 100) / 100
      api('volume', value)
      if (value > 0 && video()?.muted) api('unmute')
      paintVolume()
      return value
    }
    const toggleMute = () => {
      const v = video()
      const muted = v ? v.muted || v.volume === 0 : api('muted') === true
      if (muted) {
        api('unmute')
        if (v && v.volume === 0) api('volume', 0.5)
      } else api('mute')
      paintVolume()
      return !muted
    }
    const toggleFull = () => {
      if (fullscreen()) api('exitfullscreen')
      else api('fullscreen')
    }
    // Returns what is on after the press: a language, or '' for none.
    const toggleSubtitles = () => {
      const list = subtitleList()
      if (!list.length) return ''
      let now = ''
      if (subtitleOn()) api('subtitle', -1)
      else {
        now = list.includes(lastSubtitle) ? lastSubtitle : list.find(name => /рус/i.test(name)) || list[0]
        api('subtitle', list.indexOf(now))
      }
      setTimeout(paintSubtitles, 150)
      return now
    }
    // The neighbouring episode: pressed as the viewer would press it. The deck's click says so to followSwitch,
    // which shows the switch and plays the episode once its file is here; without the deck (cnys-nodeck) the
    // press is followed from here.
    const nextEpisode = () => {
      const next = activeEpisode()?.nextElementSibling
      if (!next) return
      const at = Date.now()
      next.click()
      if (root.classList.contains('cnys-nodeck'))
        followSwitch({ kind: 'episode', label: `${next.dataset.episode_id} серия`, season: next.dataset.season_id, episode: next.dataset.episode_id, at })
    }

    // The play is the answer the room hears when it asks for a press. A bare player has no file to play
    // before the room gives it one: there the press itself is told to the room.
    ui.big.addEventListener('click', () => {
      if (bare() && roomAsk()) document.dispatchEvent(new Event(ROOM_ASK_TAKE_EVENT))
      else api('play')
    })
    ui.skip.addEventListener('click', () => document.dispatchEvent(new Event(ROOM_ASK_SKIP_EVENT)))
    ui.play.addEventListener('click', toggle)
    ui.mute.addEventListener('click', toggleMute)
    ui.level.addEventListener('input', () => setVolume(Number(ui.level.value)))
    ui.full.addEventListener('click', toggleFull)
    ui.cc.addEventListener('click', toggleSubtitles)
    ui.next.addEventListener('click', nextEpisode)

    // Play or pause, and the sign of what was done.
    const toggleShown = () => {
      const was = playing()
      toggle()
      flash(was ? ICONS.pause : ICONS.play, '', was ? 'Пауза' : 'Воспроизведение')
    }

    // The picture: a click plays or pauses, a double click opens full screen. The click waits a moment for
    // a second one, so a double click sends the room neither a play nor a pause.
    let clickTimer = 0
    // The bare player (a refused title, no link yet) has nothing to play: a click there is only a click.
    const bare = () => el.classList.contains('is-bare')
    el.addEventListener('click', event => {
      if (bare() || event.target.closest('.cnys-pl__bar, .cnys-pl__menu, .cnys-pl__big, .cnys-pl__away, button')) return
      if (dismiss || menuOpen) {
        if (menuOpen) closeMenu()
        return
      }
      // With the controls away, a tap of a finger or a pen only brings them back, as on YouTube; a mouse
      // click plays or pauses unless it falls where the bar was.
      if (wasIdle && (pointerKind !== 'mouse' || event.clientY >= ui.bar.getBoundingClientRect().top)) return wake()
      if (event.detail > 1) return
      clearTimeout(clickTimer)
      clickTimer = setTimeout(toggleShown, 220)
    })
    el.addEventListener('dblclick', event => {
      if (bare() || event.target.closest('.cnys-pl__bar, .cnys-pl__menu, .cnys-pl__big, .cnys-pl__away, button')) return
      clearTimeout(clickTimer)
      toggleFull()
    })

    // The big button follows the mouse (FOLLOW_ON): before the first play its centre glides after the
    // pointer over the picture, kept inside the frame and above the bar, the resume line under it; over the
    // bar, the menu or off the player it glides back to the middle. A finger or a pen, and a viewer who
    // asked for less motion, leave it in the middle. The offset goes to the two nodes, not the layer: a
    // custom property set on the layer would restyle all of it every frame.
    // A scroll moves the page under a still pointer and sends no pointermove: the button keeps to the
    // pointer's last point (scrolled). The first play freezes it where it stands, so it leaves from under
    // the pointer (player.css, the exit) instead of flying to the middle on the way out.
    if (FOLLOW_ON) {
      const follow = { x: 0, y: 0, aimX: 0, aimY: 0, frame: 0, last: 0, left: 0, top: 0 }
      let pointer = null // the mouse's last point over the layer, in the window's coordinates
      // Not with a second press under the line (an invitation's way out): a button that runs after the
      // pointer cannot be reached past, so the two stand still in the middle.
      const followable = () => !calm.matches && !bare() && !root.classList.contains(SWITCHING) && !roomAsk()?.askSkip
      const paintFollow = () => {
        for (const node of [ui.big, ui.resume, ui.skip]) {
          node.style.setProperty('--follow-x', `${follow.x}px`)
          node.style.setProperty('--follow-y', `${follow.y}px`)
        }
      }
      const glide = now => {
        const step = Math.min(64, now - (follow.last || now - 16))
        follow.last = now
        const part = 1 - Math.exp(-step / FOLLOW_LAG)
        follow.x += (follow.aimX - follow.x) * part
        follow.y += (follow.aimY - follow.y) * part
        const settled = Math.abs(follow.aimX - follow.x) < FOLLOW_SETTLE && Math.abs(follow.aimY - follow.y) < FOLLOW_SETTLE
        if (settled) {
          follow.x = follow.aimX
          follow.y = follow.aimY
          follow.frame = 0
          follow.last = 0
        } else follow.frame = requestAnimationFrame(glide)
        paintFollow()
      }
      const aim = (x, y) => {
        follow.aimX = x
        follow.aimY = y
        if (!followable()) {
          // Hidden or held still: no glide to watch, the button is simply back in the middle. Once there,
          // further moves write nothing.
          if (!follow.frame && follow.x === x && follow.y === y) return
          cancelAnimationFrame(follow.frame)
          Object.assign(follow, { x, y, frame: 0, last: 0 })
          return paintFollow()
        }
        if (!follow.frame) follow.frame = requestAnimationFrame(glide)
      }
      const scrolled = () => {
        if (!pointer) return
        if (started) return stop()
        const target = document.elementFromPoint(pointer.x, pointer.y)
        if (!target || !el.contains(target) || !followable()) return home()
        // Glued: the offset takes the frame's move at once, so the button stays under the pointer while the
        // page goes by; it glides only to where the edges then let it be.
        const box = el.getBoundingClientRect()
        follow.x += follow.left - box.left
        follow.y += follow.top - box.top
        paintFollow()
        reach(target)
      }
      // From the first move over the player to the first play, the mouse is heard on the whole page: a
      // scroll that takes the player away and brings it back under a still mouse finds the button there
      // again, and a point left behind somewhere else on the page does not draw it. A mouse gone out of the
      // window, a finger or a pen drop the point.
      const moved = event => {
        if (started) return stop()
        if (event.pointerType !== 'mouse' || calm.matches) return drop()
        pointer = { x: event.clientX, y: event.clientY }
        if (el.contains(event.target)) reach(event.target)
        else home()
      }
      const options = { capture: true, passive: true }
      let listening = false
      const listen = on => {
        if (listening === on) return
        listening = on
        const method = on ? 'addEventListener' : 'removeEventListener'
        document[method]('scroll', scrolled, options)
        document[method]('pointermove', moved, options)
        root[method]('pointerleave', drop)
      }
      const home = () => {
        if (started) return stop()
        set('is-following', false)
        aim(0, 0)
      }
      const drop = () => {
        pointer = null
        listen(false)
        home()
      }
      // The film started: the button stays where it is for its exit, nothing more is measured or written.
      const stop = () => {
        pointer = null
        listen(false)
        set('is-following', false)
        cancelAnimationFrame(follow.frame)
        follow.frame = 0
        follow.last = 0
      }
      const reach = target => {
        if (!followable() || target.closest(FOLLOW_AWAY)) return home()
        // Measured at rest (the offset taken back out): the button with the resume line under it, against
        // the frame and the top of the bar. Sizes follow the player, so they are read on every move.
        const box = el.getBoundingClientRect()
        follow.left = box.left
        follow.top = box.top
        const big = ui.big.getBoundingClientRect()
        const line = ui.resume.hidden ? big : ui.resume.getBoundingClientRect()
        const middleX = box.left + box.width / 2
        const middleY = box.top + box.height / 2
        const half = Math.max(big.width, line.width) / 2
        const above = middleY - (big.top - follow.y)
        const below = Math.max(big.bottom, line.bottom) - follow.y - middleY
        const floor = Math.min(box.bottom, ui.bar.getBoundingClientRect().top)
        const clamp = (value, low, high) => (low > high ? 0 : Math.min(high, Math.max(low, value)))
        set('is-following', true)
        aim(
          clamp(pointer.x - middleX, box.left + FOLLOW_MARGIN + half - middleX, box.right - FOLLOW_MARGIN - half - middleX),
          clamp(pointer.y - middleY, box.top + FOLLOW_MARGIN + above - middleY, floor - FOLLOW_MARGIN - below - middleY),
        )
      }
      // The first move over the player starts the listening; the page's own listener hears the rest.
      el.addEventListener('pointermove', event => {
        if (listening || started) return
        if (event.pointerType !== 'mouse' || calm.matches) return home()
        listen(true)
        moved(event)
      })
      el.addEventListener('pointerleave', home)
      calm.addEventListener('change', home)
    }

    // ---------- Frames over the track ----------
    // The site gives the player a WebVTT list of tiles — a frame every half minute, cut out of sprites
    // («…jpg#xywh=x,y,w,h»). The list of the first file is named in the page's own script; on every switch
    // of episode or voice-over the site hands the new one to the player through api('thumbnails', url).
    // Both are read here; the frame under the pointer stands over the track, the time on its lower edge.
    const previews = { url: '', cues: [], sheets: {} }
    const seconds = stamp => stamp.split(':').reduce((sum, part) => sum * 60 + parseFloat(part), 0)
    const loadPreviews = url => {
      if (!url || url === previews.url) return
      previews.url = url
      previews.cues = []
      previews.sheets = {}
      const base = new URL(url, location.href)
      fetch(base, { credentials: 'same-origin' })
        .then(response => (response.ok ? response.text() : ''))
        .then(text => {
          if (previews.url !== url) return
          const cues = []
          const sheets = {}
          for (const m of text.matchAll(/([\d:.]+)\s*-->\s*([\d:.]+)[^\n]*\r?\n\s*(\S+?)#xywh=(\d+),(\d+),(\d+),(\d+)/g)) {
            const [x, y, w, h] = m.slice(4).map(Number)
            const src = new URL(m[3], base).href
            cues.push({ start: seconds(m[1]), end: seconds(m[2]), src, x, y, w, h })
            const sheet = (sheets[src] ||= { w: 0, h: 0 })
            sheet.w = Math.max(sheet.w, x + w)
            sheet.h = Math.max(sheet.h, y + h)
          }
          previews.cues = cues
          previews.sheets = sheets
          // The sprites are few and small: fetched now, they are there by the time the pointer is.
          for (const src of Object.keys(sheets)) new Image().src = src
        })
        .catch(() => {})
    }
    const named = [...document.scripts].map(script => script.textContent.match(/"thumbnails"\s*:\s*"([^"]+)"/)).find(Boolean)
    if (named) loadPreviews(named[1].replace(/\\\//g, '/'))
    const player = window.CDNPlayer
    if (player && typeof player.api === 'function' && !player.api.cnysWrapped) {
      const original = player.api
      const wrapped = function (name, value, ...rest) {
        if (name === 'thumbnails' && typeof value === 'string') loadPreviews(value)
        if (name === 'file' && value !== undefined) lastFile = { at: Date.now(), from: document.querySelector(PLAYER_VIDEO)?.currentSrc || '' }
        // The site's own switch of episode or voice-over puts its file in over a pasted link.
        if (name === 'file' && value !== undefined && !ownFile) siteFile()
        return original.call(this, name, value, ...rest)
      }
      wrapped.cnysWrapped = true
      player.api = wrapped
    }
    const paintFrame = time => {
      // A pasted link has no frames of its own; the episode's are not its.
      const cues = root.classList.contains(FOREIGN) ? [] : previews.cues
      const cue = cues.find(each => time >= each.start && time < each.end) || (cues.length && time >= cues[cues.length - 1].start ? cues[cues.length - 1] : null)
      set('has-still', !!cue)
      ui.still.hidden = !cue
      if (!cue) return
      // As wide as a seventh of the player, between 160 and 256 pixels.
      const width = Math.round(Math.min(256, Math.max(160, frame.clientWidth / 7)))
      const k = width / cue.w
      const sheet = previews.sheets[cue.src]
      ui.still.style.width = `${width}px`
      ui.still.style.height = `${Math.round(cue.h * k)}px`
      ui.still.style.backgroundImage = `url("${cue.src}")`
      ui.still.style.backgroundSize = `${Math.round(sheet.w * k)}px ${Math.round(sheet.h * k)}px`
      ui.still.style.backgroundPosition = `${Math.round(-cue.x * k)}px ${Math.round(-cue.y * k)}px`
    }

    // ---------- Track ----------
    const ratioAt = clientX => {
      const box = ui.track.getBoundingClientRect()
      return Math.min(1, Math.max(0, (clientX - box.left) / box.width))
    }
    const showTip = clientX => showTipAt(ratioAt(clientX))
    const showTipAt = ratio => {
      const time = ratio * duration()
      ui.tip.textContent = clock(time)
      paintFrame(time)
      const box = ui.track.getBoundingClientRect()
      const half = ui.peek.offsetWidth / 2
      ui.peek.style.left = `${Math.min(box.width - half, Math.max(half, ratio * box.width))}px`
      ui.hovered.style.transform = `scaleX(${ratio})`
    }
    ui.track.addEventListener('pointermove', event => showTip(event.clientX))
    // From the keyboard the time over the track stands where the film is, and follows every step.
    const tipAtFilm = (time = current()) => {
      const total = duration()
      if (total && document.activeElement === ui.track) showTipAt(Math.min(1, Math.max(0, time / total)))
    }
    ui.track.addEventListener('focus', () => tipAtFilm())
    ui.track.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      event.preventDefault()
      ui.track.setPointerCapture(event.pointerId)
      dragging = { id: event.pointerId }
      set('is-dragging', true)
      paintTime(ratioAt(event.clientX) * duration())
      showTip(event.clientX)
    })
    ui.track.addEventListener('pointermove', event => {
      if (!dragging || dragging.id !== event.pointerId) return
      paintTime(ratioAt(event.clientX) * duration())
    })
    const endDrag = event => {
      if (!dragging || dragging.id !== event.pointerId) return
      dragging = null
      set('is-dragging', false)
      seekTo(ratioAt(event.clientX) * duration())
      wake()
    }
    ui.track.addEventListener('pointerup', endDrag)
    // A drag the browser cancelled (a finger turned into a scroll) seeks nothing: the knob goes back to the film.
    ui.track.addEventListener('pointercancel', event => {
      dragging = null
      set('is-dragging', false)
      paintTime(current(), true)
    })

    // ---------- Settings: the light's switch, then lists that open their values ----------
    // Quality, speed and subtitles are the player's (Playerjs); the seek step and the bar's delay are ours.
    const qualityList = () => (Array.isArray(api('qualities')) ? api('qualities') : [])
    const speedList = () => (Array.isArray(api('speeds')) ? api('speeds') : [])
    const sections = () => {
      const out = []
      const qualities = qualityList()
      // With the stream's link the page is there always: it holds the copy buttons, a pasted link and the
      // field for one's own. Its rows are drawn by paintQualities; options serve only the plain list.
      if (STREAM_ON)
        out.push({ key: QUALITY_PAGE, name: 'Качество', value: foreign ? 'По ссылке' : api('quality') || '', options: [] })
      else if (qualities.length > 1)
        out.push({ key: QUALITY_PAGE, name: 'Качество', value: api('quality'), options: qualities.map((q, i) => ({ label: q, value: i, on: q === api('quality') })).reverse() })
      const speeds = speedList()
      if (speeds.length > 1)
        out.push({ key: 'speed', name: 'Скорость', value: speedLabel(api('speed')), options: speeds.map((s, i) => ({ label: speedLabel(s), value: i, on: Number(s) === Number(api('speed')) })) })
      const subtitles = subtitleList()
      if (subtitles.length)
        out.push({
          key: 'subtitle',
          name: 'Субтитры',
          value: subtitleOn() ? api('subtitle') : 'Выключены',
          options: [{ label: 'Выключены', value: -1, on: !subtitleOn() }, ...subtitles.map((s, i) => ({ label: s, value: i, on: subtitleOn() && api('subtitle') === s }))],
        })
      const step = seekStep()
      out.push({ key: 'seek', name: 'Шаг перемотки', value: `${step} с`, options: SEEK_STEPS.map(s => ({ label: `${s} с`, value: s, on: s === step })) })
      const delay = hideDelay()
      out.push({ key: 'hide', name: 'Скрывать панель', value: `через ${delay} с`, options: HIDE_DELAYS.map(s => ({ label: `через ${s} с`, value: s, on: s === delay })) })
      return out
    }
    const OWN = { seek: [SEEK_KEY, SEEK_DEFAULT], hide: [HIDE_KEY, HIDE_DEFAULT] }
    const choose = (key, value) => {
      if (OWN[key]) {
        setPref(OWN[key][0], value, OWN[key][1])
        return
      }
      // Playerjs takes the index in the list for all three: a speed of 1 given as a number is the second
      // speed of the list, not the normal one.
      // Another quality is another file, a second or two away: the frame goes black while it loads.
      if (key === 'quality') {
        const name = (api('qualities') || [])[value]
        if (name && name !== api('quality')) holdQuiet(showSwitch(`Качество ${name}`, { failText: `Не удалось загрузить качество ${name}` }), playing())
      }
      api(key, value)
      setTimeout(() => {
        paintSubtitles()
        if (menuOpen) renderMenu()
      }, 150)
    }
    let menuPage = ''
    // «Качество» with the links: a page of its own (paintQuality), not a plain list of values.
    const linkPage = () => STREAM_ON && menuPage === QUALITY_PAGE
    const renderMenu = () => {
      // The quality page holds a field: a redraw would take the text being typed. Its rows redraw alone.
      if (linkPage()) return paintQualities()
      // A redraw (the player answering a choice a moment later) keeps the focus on the same row: lost to
      // the page, it would let ↓ turn the volume down with the menu still open.
      const held = ui.menu.contains(document.activeElement) ? document.activeElement.dataset : null
      const again =
        held &&
        (held.open
          ? `[data-open="${held.open}"]`
          : held.toggle
            ? `[data-toggle="${held.toggle}"]`
            : held.key
              ? `[data-key="${held.key}"][data-value="${held.value}"]`
              : '[data-back]')
      paintMenu()
      if (again) (ui.menu.querySelector(again) || ui.menu.querySelector('button'))?.focus({ preventScroll: true })
    }

    // ---------- Quality and the stream's link ----------
    // One page of the settings, «Качество»: each quality is a row to choose it and, at its right edge, a button
    // that copies its link (.m3u8) for another player. While a pasted link plays it stands as the one chosen
    // row, «Поток по ссылке», with its own copy button, and the way back heads the page. Under the list a
    // field, «Открыть по ссылке», takes a link to watch.
    // Words: what a pasted link plays is «поток по ссылке» everywhere (short: «По ссылке»), the action that
    // starts it «Открыть», the copy «Копировать ссылку»; «Смотреть» stays the play button's alone. The page is drawn once as it opens; after that the way back and the rows redraw
    // alone, so the field keeps its text and the focus.
    const backWords = () => (isSeries() ? 'Вернуться к серии' : 'Вернуться к фильму')
    // A field for a link: the page's own, or the bare player's. Its hint (or complaint) is the node it names.
    const noteOf = field => document.getElementById(field.getAttribute('aria-describedby'))
    const paintQuality = () => {
      ui.menu.innerHTML = `
        <button class="cnys-pl__item cnys-pl__head" type="button" data-back>${ICONS.back}<span>Качество</span></button>
        <div class="cnys-pl__return-slot"></div>
        <div class="cnys-pl__qualities"></div>
        <label class="cnys-pl__caption" for="${PASTE_FIELD}">Открыть по ссылке</label>
        <form class="cnys-pl__paste" novalidate>
          <input class="cnys-pl__field" id="${PASTE_FIELD}" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://…/playlist.m3u8" aria-describedby="${PASTE_NOTE}">
          <button class="cnys-pl__go" type="submit">Открыть</button>
        </form>
        <p class="cnys-pl__note" id="${PASTE_NOTE}">${PASTE_HINT}</p>`
      paintReturn()
      paintQualities()
      // Asked now, so a copy button copies at once (and well inside the clipboard's moment after a click). A
      // refused title has no file of the site's to ask for.
      if (!foreign && !refused) streamAnswer().catch(() => {})
    }
    // The rows: the player's qualities, best first, or the pasted link alone. A copy button in its «done»
    // moment is left as it is; a focus on a row that goes moves to the first row.
    const paintQualities = () => {
      const box = ui.menu.querySelector('.cnys-pl__qualities')
      if (!box || box.querySelector('.cnys-pl__qcopy.is-done, .cnys-pl__qcopy.is-failed, .cnys-pl__qcopy.is-busy')) return
      const held = box.contains(document.activeElement) ? document.activeElement.dataset : null
      // Named by what it copies: «Копировать ссылку на 720p», or on the stream itself for a pasted link.
      const copy = quality =>
        `<button class="cnys-pl__qcopy" type="button" data-copy="${escape(quality)}" aria-label="${quality ? `Копировать ссылку на ${escape(quality)}` : 'Копировать ссылку на поток'}" title="Копировать ссылку">${ICONS.link}</button>`
      const row = (quality, name, on, chooses) =>
        `<div class="cnys-pl__qrow"><button class="cnys-pl__item cnys-pl__option" type="button" role="menuitemradio" aria-checked="${on}"${chooses}><span>${escape(name)}</span>${on ? ICONS.check : ''}</button>${copy(quality)}</div>`
      box.innerHTML = foreign
        ? row('', 'Поток по ссылке', true, '')
        : qualityList()
            .map((quality, i) => ({ quality, i }))
            .reverse()
            .map(({ quality, i }) => row(quality, quality, quality === api('quality'), ` data-key="quality" data-value="${i}"`))
            .join('')
      if (!held) return
      const again = held.copy !== undefined ? box.querySelector(`[data-copy="${held.copy}"]`) : box.querySelector(`[data-value="${held.value}"]`)
      ;(again || box.querySelector('button') || ui.menu.querySelector('[data-back]'))?.focus({ preventScroll: true })
    }
    // The way back, there while a pasted link plays. A focus on it when it goes moves to the page's head.
    const paintReturn = () => {
      const slot = ui.menu.querySelector('.cnys-pl__return-slot')
      if (!slot) return
      const held = slot.contains(document.activeElement)
      slot.innerHTML = foreign && !refused
        ? `<button class="cnys-pl__item cnys-pl__return" type="button" data-act="return">${ICONS.undo}<span>${backWords()}</span></button>`
        : ''
      if (held) (slot.querySelector('button') || ui.menu.querySelector('[data-back]'))?.focus({ preventScroll: true })
    }
    // The episode's link in the quality the player plays, else the best the site gave.
    const linkNow = async () => {
      if (foreign) return foreign.link
      const list = streamLinks((await streamAnswer()).url)
      if (!list.length) throw new Error('no link')
      return (list.find(entry => entry.quality === api('quality')) || list[list.length - 1]).link
    }
    // The link of one quality of the episode, or of the pasted link (''): none other stands in for it.
    const linkOf = async quality => {
      if (!quality) return foreign?.link || Promise.reject(new Error('no link'))
      const entry = streamLinks((await streamAnswer()).url).find(each => each.quality === quality)
      if (!entry) throw new Error('no link')
      return entry.link
    }
    // room.js asks what plays, to hand it to a viewer whose site gives no file: the link, at once if known
    // for this choice, else '' and asked for (the room asks again a moment later).
    let shared = { key: '', link: '', asking: '' }
    window.cnysStreamLink = () => {
      if (foreign) return foreign.link
      if (refused) return ''
      const key = choiceKey()
      if (shared.key === key) return shared.link
      if (shared.asking !== key) {
        shared.asking = key
        linkNow()
          .then(link => (shared = { key, link, asking: '' }))
          .catch(() => (shared = { key, link: '', asking: '' }))
      }
      return ''
    }
    // A copy button turns into a lime clipboard with a tick (a red link when the copy failed) for a moment,
    // and says so in words; the menu stays, and the quality chosen does not change.
    const copyQuality = async button => {
      if (button.classList.contains('is-busy')) return
      const quality = button.dataset.copy
      button.classList.add('is-busy')
      let done = true
      try {
        await copyText(await linkOf(quality), ui.menu)
      } catch {
        done = false
      }
      button.classList.remove('is-busy')
      // The old way's textarea took the focus for a moment: it comes back to the button.
      if (menuOpen && button.isConnected && !ui.menu.contains(document.activeElement)) button.focus({ preventScroll: true })
      button.classList.toggle('is-done', done)
      button.classList.toggle('is-failed', !done)
      button.innerHTML = done ? ICONS.copied : ICONS.link
      say(done ? (quality ? `Ссылка на ${quality} скопирована` : 'Ссылка на поток скопирована') : 'Не удалось скопировать ссылку')
      clearTimeout(button.cnysTimer)
      button.cnysTimer = setTimeout(() => {
        button.classList.remove('is-done', 'is-failed')
        button.innerHTML = ICONS.link
        paintQualities()
      }, COPIED_SHOWN)
    }
    // A link to watch, from the field or pasted onto the player. Wrong words or a room under way say why
    // where the link came from: under the field, or in the middle of the player.
    const watchLink = (text, field) => {
      const wrong = !text
        ? 'Ссылка не указана'
        : !isStreamLink(text)
          ? 'Требуется плейлист .m3u8'
          : roomBusy() && !refused
            ? 'Поток по ссылке недоступен в комнате'
            : ''
      if (wrong) {
        if (field) {
          const note = noteOf(field)
          field.setAttribute('aria-invalid', 'true')
          note.textContent = wrong
          note.classList.add('is-error')
          field.focus({ preventScroll: true })
          // Focus already in the field reads nothing anew: the complaint is said.
          say(wrong)
        } else flash(ICONS.link, 'Недоступно', wrong)
        return
      }
      if (menuOpen) closeMenu()
      // The focus left in a closed menu goes; given to a button of the bar, it would hold the bar up.
      if (el.contains(document.activeElement)) document.activeElement.blur()
      // On a refused title with others in the room the link is for everyone: it comes in paused at its start,
      // and room.js hands it to the others there.
      if (refused && roomTogether()) {
        loadForeign(text)
        document.dispatchEvent(new Event(ROOM_LINK_EVENT))
        return flash(ICONS.link, 'По ссылке', 'Поток открыт у всех участников')
      }
      startForeign(text)
      flash(ICONS.link, 'По ссылке', 'Открыт поток по ссылке')
    }
    // The way back closes what holds it (the menu, the sign). Pressed from the keyboard, the focus goes on to
    // the play button rather than out of the page.
    const goBack = fromKeys => {
      if (menuOpen) closeMenu()
      if (fromKeys) ui.play.focus({ preventScroll: true })
      backToEpisode().catch(() => flash(ICONS.link, 'Не удалось', `Не удалось загрузить ${isSeries() ? 'серию' : 'фильм'}`))
    }
    // On a refused title everything that plays is a pasted link: no sign says so, and there is no way back.
    const paintAway = () => {
      if (!ui.away) return
      ui.away.hidden = !foreign || refused
      ui.awayBack.textContent = backWords()
    }
    // The bare player: until the first link plays. The bar stands with the play button dimmed, the field holds
    // the middle (player.css).
    const paintBare = () => {
      const on = refused && !foreign
      set('is-bare', on)
      ui.play.disabled = on
    }
    if (STREAM_ON)
      listeners.add(() => {
        paintAway()
        paintBare()
        if (!menuOpen) return
        if (linkPage()) {
          paintReturn()
          paintQualities()
        } else if (!menuPage) renderMenu()
      })
    paintAway()
    paintBare()
    ui.awayBack?.addEventListener('click', event => {
      if (event.detail > 0) ui.awayBack.blur()
      goBack(event.detail === 0)
    })

    const paintMenu = () => {
      // The quality page holds copy buttons beside its choices and a field: a small dialog, not a menu.
      const links = linkPage()
      ui.menu.setAttribute('role', links ? 'dialog' : 'menu')
      ui.menu.setAttribute('aria-label', links ? 'Качество' : 'Настройки')
      if (links) return paintQuality()
      const list = sections()
      const page = list.find(section => section.key === menuPage)
      if (!page) {
        // The light's switch heads the list, as on YouTube; the lists of values follow.
        const light = AMBIENT_ON
          ? `<button class="cnys-pl__item cnys-pl__toggle" type="button" role="menuitemcheckbox" aria-checked="${ambientLit()}" data-toggle="ambient"><span>Подсветка</span><span class="cnys-pl__switch" aria-hidden="true"></span></button>`
          : ''
        ui.menu.innerHTML =
          light +
          list
            .map(
              section =>
                `<button class="cnys-pl__item" type="button" role="menuitem" data-open="${section.key}"><span>${section.name}</span><span class="cnys-pl__value">${escape(section.value)}</span>${ICONS.more}</button>`,
            )
            .join('')
      } else {
        ui.menu.innerHTML =
          `<button class="cnys-pl__item cnys-pl__head" type="button" role="menuitem" data-back>${ICONS.back}<span>${page.name}</span></button>` +
          page.options
            .map(
              option =>
                `<button class="cnys-pl__item cnys-pl__option" type="button" role="menuitemradio" aria-checked="${option.on}" data-key="${page.key}" data-value="${option.value}"><span>${option.label}</span>${option.on ? ICONS.check : ''}</button>`,
            )
            .join('')
      }
    }
    const openMenu = () => {
      menuOpen = true
      menuPage = ''
      paintMenu()
      ui.menu.hidden = false
      set('is-menu', true)
      ui.gear.setAttribute('aria-expanded', 'true')
      wake()
      ui.menu.querySelector('button')?.focus({ preventScroll: true })
    }
    const closeMenu = () => {
      menuOpen = false
      ui.menu.hidden = true
      set('is-menu', false)
      ui.gear.setAttribute('aria-expanded', 'false')
      wake()
    }
    ui.gear.addEventListener('click', () => (menuOpen ? closeMenu() : openMenu()))
    ui.menu.addEventListener('click', event => {
      const item = event.target.closest('button')
      if (!item) return
      const from = menuPage
      // The switch stays the same node, so its knob slides and the focus stays on it.
      if (item.dataset.toggle === 'ambient') {
        setAmbient(!ambientLit())
        item.setAttribute('aria-checked', String(ambientLit()))
        return
      }
      // The quality page: a copy button copies and stays; the pasted link's row is already the chosen one;
      // the field's button is the form's to submit.
      if (item.dataset.copy !== undefined) return copyQuality(item)
      if (item.dataset.act === 'return') return goBack(event.detail === 0)
      if (item.type === 'submit') return
      if (item.matches('.cnys-pl__option') && !item.dataset.key) return
      if (item.dataset.open) menuPage = item.dataset.open
      else if (item.dataset.back !== undefined) menuPage = ''
      else if (item.dataset.key) {
        choose(item.dataset.key, Number(item.dataset.value))
        menuPage = ''
      }
      paintMenu()
      // The focus lands where the eye is: on the ticked value of a list just opened, and back on the row
      // of the list just left.
      const target = item.dataset.open
        ? ui.menu.querySelector('.cnys-pl__option[aria-checked="true"]') || ui.menu.querySelector('.cnys-pl__option')
        : ui.menu.querySelector(`[data-open="${from}"]`)
      ;(target || ui.menu.querySelector('button'))?.focus({ preventScroll: true })
    })
    // The fields (the page's, the bare player's): Enter or «Смотреть» opens the link; a link pasted into one
    // opens at once; typing clears the complaint under it.
    const linkField = node => node.closest?.('.cnys-pl__field')
    el.addEventListener('submit', event => {
      const field = event.target.querySelector?.('.cnys-pl__field')
      if (!field) return
      event.preventDefault()
      watchLink(field.value.trim(), field)
    })
    el.addEventListener('paste', event => {
      const field = linkField(event.target)
      const text = event.clipboardData?.getData('text')?.trim()
      if (!field || !isStreamLink(text)) return
      event.preventDefault()
      field.value = text
      watchLink(text, field)
    })
    el.addEventListener('input', event => {
      const field = linkField(event.target)
      const note = field && noteOf(field)
      if (!note?.classList.contains('is-error')) return
      field.removeAttribute('aria-invalid')
      note.classList.remove('is-error')
      note.textContent = PASTE_HINT
    })
    // Out of a list of values, one step back to the settings; out of the settings, the menu closes.
    const menuBack = () => {
      if (!menuPage) return false
      ui.menu.querySelector('[data-back]')?.click()
      return true
    }
    document.addEventListener('pointerdown', event => {
      if (menuOpen && !event.target.closest('.cnys-pl__menu, .cnys-pl__gear')) closeMenu()
    })
    // The keys of a menu: the arrows go round its rows, Home and End to its ends; → opens a list of values,
    // ← and Backspace go back from one.
    ui.menu.addEventListener('keydown', event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      // The field keeps the keys of its text; ↑ ↓ leave it, Escape steps back out of the page.
      if (event.target.closest(`#${PASTE_FIELD}`)) {
        if (event.key === 'Escape') {
          event.preventDefault()
          return menuBack()
        }
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      }
      const row = event.target.closest('button')
      if (event.key === 'ArrowRight' && row?.dataset.open) {
        event.preventDefault()
        return row.click()
      }
      // A quality's copy button stands beside its row: → goes over to it, ← comes back; ↑ ↓ go by rows.
      const copy = row?.matches('.cnys-pl__qcopy') ? row : null
      if (event.key === 'ArrowRight' && row?.nextElementSibling?.matches('.cnys-pl__qcopy')) {
        event.preventDefault()
        return row.nextElementSibling.focus()
      }
      if (event.key === 'ArrowLeft' && copy) {
        event.preventDefault()
        return copy.previousElementSibling?.focus()
      }
      if ((event.key === 'ArrowLeft' || event.key === 'Backspace') && menuBack()) return event.preventDefault()
      const items = [...ui.menu.querySelectorAll(`button:not(.cnys-pl__qcopy), #${PASTE_FIELD}`)]
      if (!items.length) return
      const at = items.indexOf(copy ? copy.previousElementSibling : event.target.closest(`button, #${PASTE_FIELD}`))
      const last = items.length - 1
      const to = {
        ArrowDown: at < 0 || at === last ? 0 : at + 1,
        ArrowUp: at <= 0 ? last : at - 1,
        Home: 0,
        End: last,
      }[event.key]
      if (to === undefined) return
      event.preventDefault()
      items[to].focus()
    })
    // Tab out of the menu closes it; the focus lost to nowhere (a row redrawn under it) does not.
    ui.menu.addEventListener('focusout', event => {
      const next = event.relatedTarget
      if (menuOpen && next && !next.closest?.('.cnys-pl__menu, .cnys-pl__gear')) closeMenu()
    })

    // ---------- Keys ----------
    // Taken while the player is what the viewer looks at: in full screen, on the docked stage (title.js),
    // under the pointer, or with the focus inside it. Plain keys only: Ctrl + arrows (episodes) and
    // Alt + Enter (full screen) stay with cnys.js. Fields, the deck and the room keep their own keys.
    const engaged = () =>
      fullscreen() || root.classList.contains('cnys-stage-on') || el.matches(':hover') || el.contains(document.activeElement)
    // Ctrl+V on the player: a stream's link plays at once. The paste event hands the text over without the
    // clipboard's permission; anything else pasted is not ours, and fields keep their own pastes.
    if (STREAM_ON)
      document.addEventListener('paste', event => {
        // The pointer over the picture hovers the frame (the layer lets the video have it), so the frame is asked.
        if (!(engaged() || frame.matches(':hover')) || event.target.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return
        const text = event.clipboardData?.getData('text')?.trim()
        if (!isStreamLink(text)) return
        event.preventDefault()
        watchLink(text)
      })
    // Playerjs acts on some keys as they come up (F leaves full screen a second time and throws), so a key
    // taken on the way down is taken on the way up too.
    const taken = new Set()
    const DECK_KEYS = new Set(['Space', 'Enter', 'NumpadEnter', 'Escape', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])
    window.addEventListener(
      'keyup',
      event => {
        if (!taken.delete(event.code)) return
        event.preventDefault()
        event.stopImmediatePropagation()
      },
      true,
    )
    window.addEventListener(
      'keydown',
      event => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !engaged() || (bare() && !BARE_KEYS.has(event.code))) return
        const target = event.target
        if (target.closest?.('input:not(.cnys-pl__level), textarea, select, [contenteditable="true"], [contenteditable=""]')) return
        // The deck and the room keep the keys they press and move with; the player's letters (K, J, L, M,
        // F, C) work from there too, as they do from the other buttons of the bar.
        if (target.closest?.('.cnys-deck, .cnys-room, .cnys-pick') && DECK_KEYS.has(event.code)) return
        if (target.closest?.('.cnys-pl__menu')) {
          if (event.key === 'Escape') {
            event.preventDefault()
            if (menuBack()) return
            closeMenu()
            ui.gear.focus()
          }
          return
        }
        const onControl = target.closest?.('button, a, [role="button"]')
        // A switch acts once per press: a key held down repeats, and every play or pause of it would go
        // to the room too. The repeats are still taken from Playerjs.
        const run = (action, once = false) => {
          event.preventDefault()
          event.stopImmediatePropagation()
          taken.add(event.code)
          if (once && event.repeat) return
          action()
          wake()
        }
        switch (event.code) {
          case 'Space':
            if (onControl) return
            return run(toggleShown, true)
          case 'KeyK':
            return run(toggleShown, true)
          // The track as a slider: to its ends, or a minute at a time.
          case 'Home':
          case 'End':
          case 'PageUp':
          case 'PageDown':
            if (target !== ui.track) return
            return run(() => {
              if (event.code === 'Home') seekTo(0)
              else if (event.code === 'End') seekTo(duration())
              else seekBy(event.code === 'PageUp' ? PAGE_SEEK : -PAGE_SEEK)
            })
          case 'ArrowLeft':
          case 'KeyJ':
            if (target.classList?.contains('cnys-pl__level')) return
            return run(() => seekBy(-seekStep()))
          case 'ArrowRight':
          case 'KeyL':
            if (target.classList?.contains('cnys-pl__level')) return
            return run(() => seekBy(seekStep()))
          case 'ArrowUp':
          case 'ArrowDown':
            return run(() => {
              const v = video()
              const up = event.code === 'ArrowUp'
              // Muted: ↑ brings the sound back at the level it had, ↓ leaves it muted and the level kept.
              const value = v?.muted ? (up ? setVolume(Math.max(v.volume, 0.1)) : 0) : setVolume((v ? v.volume : 0) + (up ? 0.1 : -0.1))
              const percent = `${Math.round(value * 100)}%`
              flash(value === 0 ? ICONS.muted : value < 0.5 ? ICONS.volumeLow : ICONS.volume, percent, `Громкость ${percent}`)
            })
          case 'KeyM':
            return run(() => {
              const on = toggleMute()
              flash(on ? ICONS.muted : ICONS.volume, '', on ? 'Звук выключен' : 'Звук включён')
            }, true)
          case 'KeyF':
            return run(toggleFull, true)
          case 'KeyC':
            if (ui.cc.hidden) return
            return run(() => {
              const now = toggleSubtitles()
              flash(ICONS.subtitles, now || 'Выключены', `Субтитры: ${now || 'выключены'}`)
            }, true)
          case 'Escape':
            if (menuOpen) return run(closeMenu)
            return
        }
      },
      true,
    )

    // ---------- Following the video ----------
    let loop = 0
    const tick = () => {
      loop = 0
      if (!dragging) paintTime(current())
      if (playing()) loop = requestAnimationFrame(tick)
    }
    const startTick = () => {
      if (!loop) loop = requestAnimationFrame(tick)
    }
    const bind = v => {
      if (!v || v.dataset.cnysBound) return
      v.dataset.cnysBound = ''
      v.addEventListener('play', () => {
        paintPlay()
        startTick()
        wake()
      })
      v.addEventListener('playing', () => {
        set('is-waiting', false)
        paintPlay()
        startTick()
      })
      v.addEventListener('pause', paintPlay)
      v.addEventListener('ended', paintPlay)
      // The ring (player.css): while a playing film waits for data, and while a seek looks for its frame,
      // paused or not (a paused frame left standing at the old time looks like a seek that did nothing).
      // With no frame to show (a new file, the first play) it turns at once; over a frame, only when the
      // wait lasts.
      v.addEventListener('waiting', () => set('is-waiting', !v.paused))
      // The time and the knob go where the seek goes at once, whoever sought (the room, Playerjs): the old
      // time standing under a ring reads as a seek that did not happen.
      v.addEventListener('seeking', () => {
        set('is-waiting', true)
        if (!dragging) paintTime(v.currentTime, true)
      })
      v.addEventListener('seeked', () => {
        set('is-waiting', false)
        if (!dragging) paintTime(v.currentTime, true)
        if (!started) paintPlay()
      })
      v.addEventListener('canplay', () => set('is-waiting', v.seeking))
      v.addEventListener('emptied', () => set('is-blank', true))
      v.addEventListener('loadeddata', () => set('is-blank', false))
      // Playerjs takes its poster off only at a play. A paused film sought past its start before any play
      // (the room bringing a viewer back to its second, a saved place) has its frame there, and the poster
      // standing over it hid the very frame the ambient light around it shows: from that frame on the
      // poster goes (player.css). A new file starts at 0 and has its poster again.
      const paintPicture = () => set('has-picture', v.readyState >= 2 && v.currentTime > 0)
      if (POSTER_OFF_ON_FRAME_ON) {
        for (const type of ['loadeddata', 'seeked', 'emptied']) v.addEventListener(type, paintPicture)
        paintPicture()
      }
      // A file that cannot load turns no ring for ever.
      v.addEventListener('error', () => {
        set('is-waiting', false)
        set('is-blank', false)
      })
      v.addEventListener('timeupdate', () => {
        if (!playing() && !dragging) paintTime(v.currentTime)
      })
      v.addEventListener('progress', paintBuffer)
      v.addEventListener('durationchange', () => paintTime(current()))
      v.addEventListener('loadedmetadata', () => {
        paintTime(current())
        paintTitle()
        paintPlay()
      })
      if (PICTURE_FIT_ON) {
        // The frame's size is known from the metadata on, and changes mid-file with the quality.
        const fit = () => fitPicture(v)
        v.addEventListener('loadedmetadata', fit)
        v.addEventListener('resize', fit)
        fit()
      }
      v.addEventListener('volumechange', paintVolume)
      v.addEventListener('ratechange', () => menuOpen && renderMenu())
    }
    bind(video())
    // A player built without a file (a refused title) gets its video with the first link, deep in a box it
    // already had: looked for until it is there.
    if (!video()) {
      const appear = new MutationObserver(() => {
        if (!video()) return
        appear.disconnect()
        bind(video())
        paintVolume()
      })
      appear.observe(frame, { childList: true, subtree: true })
    }
    // The «Смотреть» button on the first screen (title.js) asks for a play (cnys.js plays): the bare player,
    // with nothing to play, puts the focus in its field.
    if (refused)
      window.addEventListener('message', event => {
        if (event.source !== window || event.origin !== location.origin || event.data?.cnys !== 'play') return
        if (bare()) ui.bareField?.focus({ preventScroll: true })
      })
    document.addEventListener('fullscreenchange', () => {
      paintFull()
      wake()
    })

    // Playerjs adds boxes as it goes (an advertisement, the subtitles of a new track): sort them out.
    new MutationObserver(records => {
      for (const record of records)
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue
          if (isSubtitles(node)) node.dataset.cnysSubs = ''
          if (node.querySelector?.('video') || node.tagName === 'VIDEO') bind(video())
        }
    }).observe(frame, { childList: true, subtree: false })
    // The site moves .active between episodes and voice-overs as it switches them. Only those lists name
    // what is on: the classes of the player's own layer and of the ambient light change all the time.
    const lists = document.querySelector('#player')
    const naming =
      '#translators-list, #simple-seasons-tabs, #simple-episodes-tabs, .b-translator__item, .b-simple_season__item, .b-simple_episode__item'
    if (lists) {
      let queued = false
      new MutationObserver(records => {
        if (queued || !records.some(record => record.target.closest?.(naming))) return
        queued = true
        requestAnimationFrame(() => {
          queued = false
          paintTitle()
          choiceMoved()
        })
      }).observe(lists, { subtree: true, attributes: true, attributeFilter: ['class'] })
    }

    paintTime(current())
    paintBuffer()
    paintPlay()
    // What the room asks for, and its line as the room's second runs on, repaint the big button.
    const askingRoom = document.querySelector('.cnys-room')
    if (askingRoom) new MutationObserver(paintPlay).observe(askingRoom, { attributes: true, attributeFilter: ROOM_ASK_ATTRS })
    paintVolume()
    paintFull()
    paintTitle()
    if (playing()) startTick()
    ambient(frame, video, playing)
  }

  // ---------- Ambient light ----------
  // The page around the player takes the light of the picture, as a wall takes the light of a screen in
  // a dark room: a small copy of the current frame, blurred far beyond its edges, lies under the player.
  // It is drawn a few times a second while the video plays and the player is on the screen; on pause it
  // keeps the last frame. Before the first frame it shows the poster. A cross-origin video still draws:
  // the canvas only cannot be read back, and nothing reads it.
  function ambient(frame, video, playing) {
    const holder = frame.closest('#cdnplayer-container')
    if (!AMBIENT_ON || !holder || holder.querySelector(':scope > .cnys-ambient')) return
    const canvas = document.createElement('canvas')
    canvas.className = 'cnys-ambient'
    canvas.width = 48
    canvas.height = 27
    canvas.setAttribute('aria-hidden', 'true')
    holder.prepend(canvas)
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) return

    // A class is added only when it is missing: every write of the attribute is a change to the page.
    const mark = name => {
      if (!canvas.classList.contains(name)) canvas.classList.add(name)
    }
    const draw = source => {
      try {
        context.drawImage(source, 0, 0, canvas.width, canvas.height)
        mark('is-lit')
      } catch {}
    }
    // Playerjs paints the poster a little after the layer is built: it is looked for until it is there.
    const posterStarted = Date.now()
    const findPoster = () => {
      const poster = frame.querySelector(POSTER)
      // Playerjs styles its boxes inline, the picture too: read there, it costs nothing, while the computed
      // style made the page restyle and lay out as it was being built (~30 ms each time). No picture yet
      // is one more look in a moment.
      const url = poster?.style.backgroundImage.match(/url\("?(.*?)"?\)/)?.[1]
      if (!url) {
        if (Date.now() - posterStarted < POSTER_WAIT && !canvas.classList.contains('has-frame')) setTimeout(findPoster, 250)
        return
      }
      const image = new Image()
      image.onload = () => {
        if (!canvas.classList.contains('has-frame')) draw(image)
      }
      image.src = url
    }
    findPoster()

    let seen = true
    new IntersectionObserver(entries => {
      seen = entries.some(entry => entry.isIntersecting)
      if (seen) run()
    }).observe(holder)

    // A timer, not a loop at the display's rate. Switched off, the light draws nothing; switched on again,
    // it takes the frame on the screen at once.
    let handle = 0
    const frameOf = () => {
      const v = video()
      if (ambientLit() && v && v.readyState >= 2) {
        draw(v)
        mark('has-frame')
      }
    }
    const step = () => {
      handle = 0
      if (!playing() || !seen || document.hidden || !ambientLit()) return
      frameOf()
      handle = setTimeout(step, AMBIENT_STEP)
    }
    const run = () => {
      if (calm.matches) return frameOf()
      if (!handle) step()
    }
    ambientWake = () => {
      frameOf()
      run()
    }
    // Heard on the frame on the way down (media events do not bubble): a video that comes later (a refused
    // title gets one with its first link) is heard too.
    frame.addEventListener('play', run, true)
    frame.addEventListener('pause', frameOf, true)
    frame.addEventListener('seeked', frameOf, true)
    frame.addEventListener('loadeddata', frameOf, true)
    document.addEventListener('visibilitychange', () => !document.hidden && run())
    if (playing()) run()
  }

  // Playerjs builds its frame when the page loads; the layer waits for it. A refused title's player has no
  // video until its first link, and the layer is what takes that link.
  const start = () => {
    const frame = document.querySelector('#oframecdnplayer')
    if (!frame || !window.CDNPlayer || (!frame.querySelector('video') && !refused)) return false
    build(frame)
    root.classList.add('cnys-pl-on')
    return true
  }
  if (!start()) {
    const holder = document.querySelector('#cdnplayer') || document.body
    const observer = new MutationObserver(() => start() && observer.disconnect())
    observer.observe(holder, { childList: true, subtree: true })
    setTimeout(() => observer.disconnect(), 20000)
  }
})()

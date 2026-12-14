// Watching together. Runs in the page's own world (injected by content.js): it drives the site's player
// through window.CDNPlayer and hears it through window.PlayerjsEvents.
//
// A room is private: the page plus a random code that only the invitation link carries (#cnys=<code>).
// The sync server (repo kakaponick/cnys) relays one kind of message, the state of a player: its time,
// play or pause, voice-over, season and episode, and the action that produced it. Each viewer moves its
// own player to the state it hears, and says nothing back for what it was told to do (the echo):
//   play, pause, seek, switch   someone did it; the others do the same
//   sync                        the leader's answer to a newcomer (and to a «want» after a refused play)
//   tick                        the leader's regular state: the others come back in step when they drift
// The leader is whoever has been in the room the longest; the server names it.
//
// What the viewer sees: a pill in the player's bar (the state of the room in a word), a sheet over it
// with the invitation and the way out, a card over the picture when a press of the viewer is needed (an
// invitation to accept, a play the browser refused), and a line at the top of the picture for what the
// others did.
;(() => {
  // ---------- Options ----------
  // The sync server. The domain is ours, so the server can move to another host without a new version.
  const SYNC_SERVER = 'wss://cnys.xn--c6t.net/ws'
  // Features over the room's foundation: false leaves the room without them.
  const FOLLOW_SWITCH_ON = true // a voice-over or an episode switched by one is switched for everyone
  const DRIFT_SYNC_ON = true // the leader's regular state pulls the others back in step
  const AUTO_COPY_ON = true // opening a room copies its invitation
  const PEEK_ON = true // an invitation shows its room (how many, which episode, what second) before the press
  // The stream's link of what plays goes to the room, and a viewer whose site refuses the title in its region
  // (refused.js) plays it: watching together where the site gives that viewer no file.
  const LINK_SHARE_ON = true
  const STORE_URL = 'https://chromewebstore.google.com/detail/aoccggejlccnodmfimkkfmpdkpgfonbb'
  // A line said in more than one place: one state or event, one wording.
  const RECONNECTED_NOTE = 'Подключение к комнате восстановлено' // the network back, or the page back in its room
  const ALONE_NOTE = 'В комнате только вы'
  const WAIT_NOTE = 'Участник загружает видео' // another viewer's player stopped the room for its data
  const SHARED_BY_LINK_NOTE = 'Пауза, перемотка, серия и озвучка станут общими для всех, кто откроет ссылку.'
  const JOIN_LABEL = 'Присоединиться' // the pill of an invitation, and the main button of every card
  // With others: the same sentence as ALONE_NOTE, the others counted as the button's plate counts them.
  const othersWords = others => `ещё ${others} ${plural(others, 'участник', 'участника', 'участников')}`
  const withOthersNote = others => `В комнате вы и ${othersWords(others)}`
  // The same two on the room's own sheet, whose place names the room.
  const ALONE_TITLE = 'Только вы'
  const withOthersTitle = others => `Вы и ${othersWords(others)}`
  const SYNCED_NOTE = 'Просмотр синхронизирован' // the film in step with the room (a toast adds the second)
  const LOST_NOTE = 'После переподключения просмотр синхронизируется.'
  const SEATS_SHOWN = 2 // the others' seats on the sheet; more are counted on the last one («+5»)
  const ME_KEY = 'cnys-me' // shell.js keeps the signed-in account's name and picture here (the site's localStorage)
  const SEAT_HUES = 3 // the rings the others' seats take in turn (cnys.css, data-hue)
  // The extension's mark on the pill and on the card over the picture: beside this file, as content.js
  // injects it (a web-accessible resource, listed in the manifest).
  const LOGO_URL = new URL('../images/logo48.png', document.currentScript?.src || location.href).href

  const TICK_MS = 5000 // the leader's regular state
  const DRIFT_MAX_S = 2 // playing further apart than this: the follower seeks
  const SEEK_TOLERANCE_S = 0.75 // a seek, or a newcomer's sync, closer than this is not repeated
  const ACTION_GRACE_MS = 2500 // after a play, pause, seek or switch, the leader's ticks are not applied
  const ECHO_MS = 1500 // a player event this soon after the room's command is that command coming back
  // Playerjs says «seek» only once the frame at the new time has loaded: 0.2 to 2 s, 12 s on a slow network
  // (measured). The room's seek is told from the viewer's own by its time, so its echo, and Playerjs's late
  // report of a seek already sent, are waited for this long: as long as a stall holds the room at most.
  const SEEK_ECHO_MS = 30000
  const SEEK_MATCH_S = 1.5 // two reports of a seek this close in time are the same seek
  // A film stalled for data this long pauses the room, until this much is loaded past its frame (or the wait
  // is up): anyone's, the creator's or a newcomer's.
  const STALL_PAUSE_MS = 1000
  const STALL_AHEAD_S = 3
  const STALL_POLL_MS = 200
  const STALL_WAIT_MAX = 30000
  const PLAY_CHECK_MS = 1200 // a play that has not started by then was refused by the browser
  const START_WAIT_MS = 5000 // for the first frame of a video that never played
  const SWITCH_WAIT_MS = 10000 // for the site to mark a voice-over or an episode the room switched to
  const SWITCH_POLL_MS = 100 // between looks at a switch's file on its way
  const OWN_CLICK_MS = 1000 // a click on a voice-over or an episode this soon after a press is the viewer's
  const CHOICE_SETTLE_MS = 1200 // a choice of one's own goes to the room once it stands this long
  const CHOICE_POLL_MS = 400
  const SEEK_SEND_MS = 150 // a drag on the track sends at most this often
  // Playerjs seeks by itself as a new file loads (to 0, or to the position it saved): such a seek this
  // soon after the voice-over or episode changed is the file's, not the viewer's.
  const FILE_SEEK_MS = 4000
  const SYNC_RETRY_MS = 3000 // a newcomer that heard no state asks once more
  const TOAST_MS = 2600
  const COPIED_MS = 2000
  const RECONNECT_FIRST_MS = 1000
  const RECONNECT_MAX_MS = 30000
  const RECONNECT_NOTE_MS = 3000 // a break shorter than this is not reported when the link comes back
  // A viewer whose connection dropped and is back within this is not reported as gone: a few seconds
  // without the network and the growing pause between tries (1 + 2 + 4 s) fit in it.
  const LEAVE_NOTE_MS = 10000
  // Cloudflare closes a WebSocket that is silent for 100 seconds; the server answers the ping by itself.
  const HEARTBEAT_MS = 30000
  const HEARTBEAT_PING = 'ping'
  const HEARTBEAT_PONG = 'pong'
  // A ping unanswered for this long: the link is dead without having said so; it is closed and tried again.
  const PONG_WAIT_MS = 10000

  // The invitation ends with #cnys=<code>. A bare #cnys (the «Смотреть вместе» button of the home page)
  // opens a room of one's own.
  const ROOM_HASH = /^#cnys(?:=([\w-]{16,64}))?$/
  const ROOM_CODE_BYTES = 16
  // Kept for the tab: a reload comes back to the same room, and into it if the viewer was in it.
  const ROOM_CODE_KEY = `cnys-room:${location.pathname}`
  const ROOM_ON_KEY = `cnys-room-on:${location.pathname}`
  // The tab's own id in a room: the same across reconnections and a reload, so the others see a viewer
  // come back, not a stranger come.
  const VIEWER_KEY = 'cnys-viewer'
  const VIEWER_BYTES = 12
  // The site's ids of a voice-over, a season and an episode. What a room sends is used only in this form.
  const PLAYER_ID = /^\d{1,6}$/
  const MAX_SEEK_SECONDS = 1e6
  // A stream's link, as the server lets it through: https, a path ending in .m3u8, none of the characters
  // Playerjs reads as its own syntax ("[720p]a,[1080p]b", "{lang}", "a or b").
  const MAX_LINK_LENGTH = 2048
  const LINK_SYNTAX = /[[\]{},\s]/
  // player.js, when a link is pasted on a refused title while others watch: it is for them too.
  const ROOM_LINK_EVENT = 'cnys-room-link'
  // This page's site gives no file (refused.js built the player): what plays comes from a link.
  const refusedPage = document.documentElement.classList.contains('cnys-refused')
  // The site's player frame (Playerjs builds it; player.js draws the bar in it).
  const PLAYER_FRAME = '#oframecdnplayer'
  // The invitation's room in one line on its card («2 участника · 1 сезон, 2 серия · 12:30»): its time runs
  // on while the room plays.
  const PEEK_CLOCK_MS = 1000

  // ---------- The player ----------
  const api = (...args) => {
    try {
      return window.CDNPlayer?.api(...args)
    } catch {
      return undefined
    }
  }
  const $ = selector => document.querySelector(selector)
  const playerTime = () => Number(api('time')) || 0
  const isPlaying = () => api('playing') === true
  const isStarted = () => !!api('started')
  // The player's video on its way to a new time: Playerjs reports the seek only once it is there.
  const isSeeking = () => !!$(`${PLAYER_FRAME} video`)?.seeking
  // The voice-over, season and episode on screen. The season is the playing episode's: the season tabs
  // only turn the page of episodes.
  const choice = () => {
    const episode = $('.b-simple_episode__item.active')
    return {
      translator: $('.b-translator__item.active')?.dataset.translator_id || '',
      season: episode?.dataset.season_id || '',
      episode: episode?.dataset.episode_id || '',
    }
  }
  const sameChoice = (a, b) => a.translator === b.translator && a.season === b.season && a.episode === b.episode
  // What another viewer's player is on, in the form this page can look up; a part it does not name is
  // taken as this page's own.
  const toPlayerId = value => (PLAYER_ID.test(String(value ?? '')) ? String(value) : '')
  const toSeekTime = value => {
    const time = Number(value)
    return Number.isFinite(time) && time >= 0 && time <= MAX_SEEK_SECONDS ? time : null
  }
  const toStreamLink = value => {
    if (typeof value !== 'string' || value.length > MAX_LINK_LENGTH || LINK_SYNTAX.test(value)) return ''
    try {
      const url = new URL(value)
      return url.protocol === 'https:' && /\.m3u8$/i.test(url.pathname) ? url.href : ''
    } catch {
      return ''
    }
  }
  // The link of what plays here, as player.js knows it ('' until it does).
  const streamLink = () => (LINK_SHARE_ON ? toStreamLink(window.cnysStreamLink?.()) : '')
  // What this page can switch to of another viewer's choice. A voice-over this viewer does not have (a
  // Premium one), or an episode its list lacks, stays this viewer's own, and is said once.
  const missingNoted = new Set()
  function wanted(state, mine) {
    const translator = toPlayerId(state.translator)
    const season = toPlayerId(state.season) || mine.season
    const episode = toPlayerId(state.episode) || mine.episode
    const target = { translator: translator || mine.translator, season, episode }
    if (translator && !$(`.b-translator__item[data-translator_id="${translator}"]`)) {
      note(`voice:${translator}`, 'Выбранная в комнате озвучка недоступна')
      target.translator = mine.translator
    }
    // On the same voice-over the list on the page says whether the episode is there; after a switch of
    // voice-over the site builds the list anew, and the switch's own wait finds out.
    if (target.translator === mine.translator && !$(`.b-simple_episode__item[data-season_id="${season}"][data-episode_id="${episode}"]`)) {
      if (season !== mine.season || episode !== mine.episode) note(`episode:${target.translator}:${season}:${episode}`, 'Выбранная в комнате серия недоступна')
      target.season = mine.season
      target.episode = mine.episode
    }
    return target
  }
  function note(key, message) {
    if (missingNoted.has(key)) return
    missingNoted.add(key)
    toast(message)
  }

  const clock = seconds => {
    const total = Math.max(0, Math.floor(seconds))
    const hrs = Math.floor(total / 3600)
    const min = Math.floor((total % 3600) / 60)
    const pad = n => String(n).padStart(2, '0')
    return hrs ? `${hrs}:${pad(min)}:${pad(total % 60)}` : `${min}:${pad(total % 60)}`
  }
  const plural = (n, one, few, many) => {
    const mod10 = n % 10
    const mod100 = n % 100
    if (mod10 === 1 && mod100 !== 11) return one
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
    return many
  }
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  const until = async (test, ms, step = 100) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (test()) return true
      await sleep(step)
    }
    return test()
  }

  // ---------- The connection ----------
  // One WebSocket per page, opened only for a room: a page merely looked at tells the server nothing.
  // 'connect' comes once the server has named the socket; a lost connection is tried again, sooner first,
  // then every RECONNECT_MAX_MS. rtt is the last heartbeat's round trip.
  function roomSocket(url) {
    const handlers = new Map()
    let ws = null
    let want = false
    let retryTimer = 0
    let retryDelay = RECONNECT_FIRST_MS
    let heartbeat = 0
    let pingAt = 0
    let pongTimer = 0

    const fire = (event, data) => handlers.get(event)?.forEach(fn => fn(data))
    function open() {
      clearTimeout(retryTimer)
      const current = new WebSocket(url)
      ws = current
      current.onmessage = ({ data }) => {
        if (data === HEARTBEAT_PONG) {
          if (pingAt) socket.rtt = Date.now() - pingAt
          clearTimeout(pongTimer)
          return
        }
        let packet
        try {
          packet = JSON.parse(data)
        } catch {
          return
        }
        if (typeof packet?.e !== 'string') return
        if (packet.e !== 'hello') return fire(packet.e, packet.d)
        socket.id = String(packet.d)
        socket.connected = true
        retryDelay = RECONNECT_FIRST_MS
        const beat = () => {
          pingAt = Date.now()
          current.send(HEARTBEAT_PING)
          clearTimeout(pongTimer)
          pongTimer = setTimeout(() => current.close(), PONG_WAIT_MS)
        }
        beat()
        heartbeat = setInterval(beat, HEARTBEAT_MS)
        fire('connect')
      }
      current.onclose = () => {
        if (ws !== current) return
        ws = null
        clearInterval(heartbeat)
        clearTimeout(pongTimer)
        const was = socket.connected
        socket.connected = false
        socket.id = ''
        fire(was ? 'disconnect' : 'connect_error')
        if (!want) return
        retryTimer = setTimeout(open, retryDelay)
        retryDelay = Math.min(retryDelay * 2, RECONNECT_MAX_MS)
      }
    }
    const socket = {
      id: '',
      connected: false,
      rtt: 0,
      on(event, fn) {
        if (!handlers.has(event)) handlers.set(event, new Set())
        handlers.get(event).add(fn)
      },
      emit(event, data) {
        if (socket.connected) ws.send(JSON.stringify(data === undefined ? { e: event } : { e: event, d: data }))
      },
      // At once: a press on «Нет связи» does not wait for the next try.
      connect() {
        want = true
        retryDelay = RECONNECT_FIRST_MS
        if (!ws) open()
      },
      // At once: a join right after it goes on a new socket, not on the closing one.
      disconnect() {
        want = false
        clearTimeout(retryTimer)
        clearInterval(heartbeat)
        clearTimeout(pongTimer)
        const old = ws
        ws = null
        socket.connected = false
        socket.id = ''
        if (old) {
          old.onmessage = old.onclose = null
          old.close()
        }
      },
    }
    return socket
  }

  // ---------- The room's state ----------
  const pageName = location.pathname
  const hashRoom = location.hash.match(ROOM_HASH)
  const store = {
    get: key => {
      try {
        return sessionStorage.getItem(key) || ''
      } catch {
        return ''
      }
    },
    set: (key, value) => {
      try {
        value ? sessionStorage.setItem(key, value) : sessionStorage.removeItem(key)
      } catch {}
    },
  }
  let roomCode = hashRoom?.[1] || store.get(ROOM_CODE_KEY)
  // Invited: the link carries a room this tab is not in yet. Its viewer joins with a press (the card).
  let invited = !!hashRoom?.[1] && !(hashRoom[1] === store.get(ROOM_CODE_KEY) && store.get(ROOM_ON_KEY))
  // The invitation was accepted: a room found empty then (the one who sent it has left) is said.
  let acceptedInvite = false
  // The invitation's room as heard before joining it (PEEK_ON): its size (-1 until the server says), and its
  // film as the room's last state said, { time, playing, season, episode, at }.
  let peekSize = -1
  let peekFilm = null
  let peekClock = 0
  // In a room, as far as this viewer is concerned: kept across a lost connection, and across a reload.
  let inRoom = false
  const returning = !invited && !!store.get(ROOM_ON_KEY)
  // A bare #cnys opens a room of one's own, with its sheet.
  let openOnJoin = !invited && hashRoom?.[0] === '#cnys'
  let wantRoom = returning || openOnJoin
  let joining = false // asked to join, the server not yet answered
  let size = 0 // viewers in the room, this one included
  let leaderId = ''
  let lostAt = 0 // when the connection went, while in a room
  let failed = false // the server could not be reached for a press of the viewer
  let graceUntil = 0
  let pendingChoice = null // { target, until } while a switch the room asked for is under way
  let resyncAfterSwitch = false
  // A switch of voice-over or episode with others in the room, the viewer's own pick or the room's, while its
  // file comes here: { target, play, at, held } — the choice; whether the room plays once the file is here
  // (the pick's state, then the room's last play or pause); the room's time to start from; a hold sent.
  let afterSwitch = null
  let stateSeq = 0 // the room's states in order: a newer one ends the work of an older one
  let applying = 0 // states being applied (a start or a switch is awaited)
  let lastChoice = choice()
  let choiceSince = Date.now()
  let fileChangedAt = 0
  let sentChoice = lastChoice
  let shouldPlay = false // what the room last asked of the player
  let syncTimer = 0
  let playCheck = 0

  function ensureRoomCode() {
    if (!roomCode) {
      const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_BYTES))
      roomCode = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    }
    store.set(ROOM_CODE_KEY, roomCode)
    return roomCode
  }
  // Kept across a reload only: a duplicated tab gets a copy of the tab's storage, and is another viewer.
  const viewerId = (() => {
    const reloaded = performance.getEntriesByType('navigation')[0]?.type === 'reload'
    let id = reloaded ? store.get(VIEWER_KEY) : ''
    if (!/^[0-9a-f]{24}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(VIEWER_BYTES)), byte => byte.toString(16).padStart(2, '0')).join('')
      store.set(VIEWER_KEY, id)
    }
    return id
  })()
  const leaving = new Map() // viewer id → the timer of its «вышел»
  let known = new Set() // the viewers of the room as last heard
  const inviteUrl = () => `${location.origin}${location.pathname}#cnys=${ensureRoomCode()}`
  const isLeader = () => !!socket.id && socket.id === leaderId

  const socket = roomSocket(`${SYNC_SERVER}?page=${encodeURIComponent(pageName)}`)

  // The echo: the player's events that answer what the room told it to do.
  const expected = []
  function expect(event, ms = ECHO_MS, time = null) {
    expected.push({ event, until: Date.now() + ms, time })
  }
  // A switch's long wait for its play ends with the switch: a play after it is the viewer's again.
  function settleSwitch() {
    pendingChoice = null
    const end = Date.now() + ECHO_MS
    for (const item of expected) if (item.event === 'play' && item.until > end) item.until = end
    // The room's season and episode were for content.js on this one switch: a later voice-over switch of
    // the viewer's own must not bring them back.
    document.querySelectorAll('.b-translator__item[data-cnys_season], .b-translator__item[data-cnys_episode]').forEach(voice => {
      delete voice.dataset.cnys_season
      delete voice.dataset.cnys_episode
    })
  }
  function isEcho(event, time) {
    const now = Date.now()
    for (let i = expected.length - 1; i >= 0; i--) if (expected[i].until < now) expected.splice(i, 1)
    const found = expected.findIndex(
      item => item.event === event && (event !== 'seek' || item.time === null || time == null || Math.abs(item.time - time) < SEEK_MATCH_S),
    )
    if (found < 0) return false
    expected.splice(found, 1)
    return true
  }

  // pick: the voice-over, season and episode to tell, when they are not yet the ones on screen (a click).
  // wait: a pause this player makes while its data loads (a stall, a switch's file): the others say why.
  function snapshot(action, time = playerTime(), playing = isPlaying(), pick = choice(), wait = false) {
    const link = streamLink()
    return { time: Math.max(0, Number(time) || 0), playing, ...pick, ...(link && { link }), ...(wait && { wait: true }), action }
  }
  // The room's last state, told or heard, and when: what a leader whose file failed comes back to.
  let lastState = null // { time, playing, at }
  // to: the socket the state is for (the leader's sync for the one who asked); else the whole room.
  function sendState(action, time, playing, to, pick, wait) {
    if (!inRoom || !socket.connected) return
    const state = snapshot(action, time, playing, pick, wait)
    if (!to) lastState = { time: state.time, playing: state.playing, at: Date.now() }
    socket.emit('state', to ? { ...state, to } : state)
  }

  // ---------- What the viewer does ----------
  // A seek goes to the room the moment the video starts it («seeking»), not when Playerjs reports it once
  // the frame there has loaded (up to 2 s later): the others load their frame meanwhile, and Playerjs's
  // report of the same seek is no news then. A drag sends its first seek at once, then at most every
  // SEEK_SEND_MS, the last one always.
  const seeksSeen = [] // { time, until }: seeks met at the video whose report from Playerjs is still to come
  let seekTimer = 0
  let seekQueued = null
  function flushSeek() {
    if (seekQueued === null) {
      seekTimer = 0
      return
    }
    sendState('seek', seekQueued)
    seekQueued = null
    seekTimer = setTimeout(flushSeek, SEEK_SEND_MS)
  }
  function ownSeek(time) {
    if (isEcho('seek', time)) return
    if (pendingChoice || switching() || Date.now() - fileChangedAt < FILE_SEEK_MS || !sameChoice(choice(), lastChoice)) return
    graceUntil = Date.now() + ACTION_GRACE_MS
    seekQueued = time ?? playerTime()
    if (!seekTimer) flushSeek()
  }
  function seenAtVideo(time) {
    const now = Date.now()
    for (let i = seeksSeen.length - 1; i >= 0; i--) if (seeksSeen[i].until < now) seeksSeen.splice(i, 1)
    const found = seeksSeen.findIndex(item => time == null || Math.abs(item.time - time) < SEEK_MATCH_S)
    if (found < 0) return false
    seeksSeen.splice(found, 1)
    return true
  }
  function onPlayerEvent(event, data) {
    if (!inRoom || !socket.connected) return
    if (event === 'play' || event === 'pause') {
      if (isEcho(event)) return
      // The stall's own pause or play (below) goes to the room as any, its pause marked as a wait for data; a
      // press of the viewer's ends the stall.
      const wait = event === 'pause' && stall?.own === event
      if (stall?.own === event) stall.own = ''
      else endStall()
      shouldPlay = event === 'play'
      // A press while the switch's file comes says what the room does once everyone has it.
      if (afterSwitch) afterSwitch.play = shouldPlay
      if (shouldPlay) hideCard('blocked')
      graceUntil = Date.now() + ACTION_GRACE_MS
      return sendState(event, playerTime(), event === 'play', undefined, undefined, wait)
    }
    if (event === 'seek') {
      // Met already at the video: sent then, or the room's own seek coming back.
      const time = toSeekTime(data)
      if (!seenAtVideo(time)) ownSeek(time)
    }
  }
  // A seek begins at the video, a second or two before Playerjs reports it (onPlayerEvent): it goes to the
  // room from here, and the leader's tick heard meanwhile does not take the player back to where it stood.
  // Heard on the way down: media events do not bubble, and a refused title's video comes later. A link
  // pasted on a playable title is not the room's (player.js keeps Playerjs's events from the page then).
  document.addEventListener(
    'seeking',
    event => {
      const video = event.target
      if (!video.closest?.(PLAYER_FRAME)) return
      graceUntil = Math.max(graceUntil, Date.now() + ACTION_GRACE_MS)
      if (!inRoom || !socket.connected || (window.cnysForeign?.() && !refusedPage)) return
      // A new quality's file sought back to the old place by Playerjs itself (player.js holds it quiet).
      if (window.cnysQuiet?.()) return
      const time = toSeekTime(video.currentTime)
      if (time === null) return
      const from = videoAt
      videoAt = time
      seeksSeen.push({ time, until: Date.now() + SEEK_ECHO_MS })
      // Playerjs's own seek to where the video stands (its start at 0:00, the same place sought again after a
      // stall) moves nobody: a seek of the viewer's goes at least a step.
      if (Math.abs(time - from) < SEEK_TOLERANCE_S) return
      ownSeek(time)
    },
    true,
  )
  // Where the video stood before a seek.
  let videoAt = 0
  for (const type of ['timeupdate', 'seeked']) {
    document.addEventListener(type, event => event.target.closest?.(PLAYER_FRAME) && (videoAt = event.target.currentTime), true)
  }

  // Anyone's film that stalls for data pauses the room: the creator's or a newcomer's alike, for the others
  // would run on and fall apart from it, and the leader's ticks would then drag them back and forth. The
  // pause is this viewer's own, heard by the room as any pause; once STALL_AHEAD_S are loaded past the frame
  // it plays again, and the room with it. A stall shorter than STALL_PAUSE_MS pauses nobody. A press of anyone
  // meanwhile (a pause, a play) decides instead.
  let stall = null // { timer, held, own }: own is the event the stall itself is about to cause
  const playerVideo = () => $(`${PLAYER_FRAME} video`)
  const loadedAhead = v => {
    for (let i = 0; i < v.buffered.length; i++) {
      if (v.buffered.start(i) <= v.currentTime + 0.1 && v.buffered.end(i) > v.currentTime) return v.buffered.end(i) - v.currentTime
    }
    return 0
  }
  function endStall() {
    if (!stall) return
    clearTimeout(stall.timer)
    stall = null
  }
  function holdRoom() {
    const v = playerVideo()
    if (!stall || !v || v.paused || (v.readyState >= 3 && !v.seeking)) return endStall()
    stall.held = true
    stall.own = 'pause'
    api('pause')
    const since = Date.now()
    const wait = () => {
      if (!stall?.held) return
      const ready = loadedAhead(v) >= STALL_AHEAD_S || v.readyState >= 4
      if (!ready && Date.now() - since < STALL_WAIT_MAX) return (stall.timer = setTimeout(wait, STALL_POLL_MS))
      stall = null
      api('play')
    }
    stall.timer = setTimeout(wait, STALL_POLL_MS)
  }
  document.addEventListener(
    'waiting',
    event => {
      const v = event.target
      if (!v.closest?.(PLAYER_FRAME) || v.paused || stall) return
      if (!inRoom || !socket.connected || size < 2 || pendingChoice || afterSwitch || switching() || window.cnysQuiet?.()) return
      stall = { timer: setTimeout(holdRoom, STALL_PAUSE_MS), held: false, own: '' }
    },
    true,
  )
  // The data came before the stall was long enough: nothing to tell.
  document.addEventListener('playing', event => event.target.closest?.(PLAYER_FRAME) && stall && !stall.held && endStall(), true)
  const previousEvents = window.PlayerjsEvents
  window.PlayerjsEvents = (event, id, data) => {
    if (typeof previousEvents === 'function') previousEvents(event, id, data)
    try {
      onPlayerEvent(event, data)
    } catch (error) {
      console.warn('[CNYS] room:', error)
    }
  }

  // The link of what plays goes to the others once this page knows it: player.js asks the site for it after a
  // switch, a moment after the switch itself went. Sent once per link, and only with others to hear it; a
  // viewer on a refused title plays it (onState). A link the room handed over is not sent back.
  let linkSent = ''
  // On a refused title: the voice-over and episode the playing link is of, as the room said.
  let linkChoice = null
  function shareLink() {
    if (!LINK_SHARE_ON || !inRoom || !socket.connected || joining || size < 2) return
    if (pendingChoice || switching() || !sameChoice(choice(), sentChoice)) return
    const link = streamLink()
    if (!link || link === linkSent) return
    linkSent = link
    sendState('link')
  }
  // A link pasted on a refused title while others watch: everyone goes to its start, paused.
  document.addEventListener(ROOM_LINK_EVENT, () => {
    if (!refusedPage || !inRoom || !socket.connected) return
    linkSent = streamLink()
    linkChoice = choice()
    graceUntil = Date.now() + ACTION_GRACE_MS
    sendState('link', 0, false)
  })

  // A voice-over or an episode chosen here without a click of the viewer's (the site's own change), or one that
  // ended elsewhere than its click said, goes to the room once it stands: the site passes through other
  // choices on the way (a new voice-over starts at its first episode before content.js brings the season
  // and episode back), and only the last one is news. A click goes at once (below).
  setInterval(() => {
    shareLink()
    const now = choice()
    if (!sameChoice(now, lastChoice)) {
      // A change from one file to another (not the lists' first build as the page loads).
      if (lastChoice.translator || lastChoice.episode) fileChangedAt = Date.now()
      lastChoice = now
      choiceSince = Date.now()
    }
    if (pendingChoice) {
      // Marked chosen, the file is player.js's to wait for (as long as it takes, then said to have failed).
      if (sameChoice(now, pendingChoice.target) && !switching()) {
        settleSwitch()
        sentChoice = now
        if (resyncAfterSwitch) {
          resyncAfterSwitch = false
          socket.emit('want')
        }
      } else if (!sameChoice(now, pendingChoice.target) && Date.now() > pendingChoice.until) {
        settleSwitch()
        afterSwitch = null
        sentChoice = now
        toast('Не удалось переключить серию и озвучку')
      }
      return
    }
    // Outside a room a choice is nobody's news; a newcomer takes the room's choice, not the other way.
    if (!FOLLOW_SWITCH_ON || !inRoom || !socket.connected || joining) {
      sentChoice = now
      return
    }
    // A click's pick went already, and the site has not moved yet (its request is on the way): what stands on the
    // page is the old choice, no news.
    if (choiceSince < pickedAt && Date.now() - pickedAt < SWITCH_WAIT_MS) return
    if (sameChoice(now, sentChoice) || Date.now() - choiceSince < CHOICE_SETTLE_MS || switching()) return
    sentChoice = now
    graceUntil = Date.now() + ACTION_GRACE_MS
    sendState('switch')
  }, CHOICE_POLL_MS)
  // The viewer's own pick, made while the room's switch is still under way, wins over it: the room's
  // switch is let go, and the pick goes to the room as it would have. The room's own clicks are marked
  // (clickAsRoom); the ones content.js makes come with no press of the viewer just before them.
  let lastPress = 0
  let roomClick = false
  const ownClick = () => !roomClick && Date.now() - lastPress <= OWN_CLICK_MS
  for (const type of ['pointerdown', 'keydown']) {
    window.addEventListener(type, event => event.isTrusted && (lastPress = Date.now()), true)
  }
  document.addEventListener(
    'click',
    event => {
      if (!pendingChoice || !ownClick()) return
      if (!event.target.closest?.('.b-translator__item, .b-simple_episode__item')) return
      settleSwitch()
      resyncAfterSwitch = false
    },
    true,
  )
  // A pick of the viewer's own goes to the room from its click, before the site has even asked for the file,
  // so the others load theirs meanwhile: the episode is the one clicked; a voice-over keeps the season and
  // episode on screen (content.js brings them back once the site has rebuilt the lists). Should the site end
  // elsewhere (the new voice-over lacks the episode), the interval above sends where it stood.
  let pickedAt = 0 // when a click's pick last went to the room
  const pickOf = item => {
    const mine = choice()
    return item.matches('.b-translator__item')
      ? { translator: item.dataset.translator_id || '', season: mine.season, episode: mine.episode }
      : { translator: mine.translator, season: item.dataset.season_id || '', episode: item.dataset.episode_id || '' }
  }
  document.addEventListener(
    'click',
    event => {
      const item = event.target.closest?.('.b-translator__item, .b-simple_episode__item')
      if (!item || !ownClick() || item.classList.contains('active') || item.classList.contains('disabled')) return
      if (!FOLLOW_SWITCH_ON || !inRoom || !socket.connected || joining || pendingChoice) return
      const pick = pickOf(item)
      if (!pick.translator || sameChoice(pick, sentChoice)) return
      pickedAt = Date.now()
      sentChoice = pick
      graceUntil = Date.now() + ACTION_GRACE_MS
      const playing = isPlaying()
      sendState('switch', undefined, playing, undefined, pick)
      if (size >= 2 && !refusedPage) afterSwitch = { target: pick, play: playing, at: null, held: false }
    },
    true,
  )
  // player.js marks a file on its way (a switch, a quality, a link) while it loads, and one that has not come.
  const switching = () => document.documentElement.classList.contains('cnys-switching')
  const switchFailed = () => document.documentElement.classList.contains('cnys-switch-failed')

  // After a switch the room starts together, when the slowest has its file: whoever has it first plays and
  // says so; a viewer whose file still comes answers that play with a pause at its time (the hold), and once
  // its own file is here, plays from there and says so, which starts the others. Several on their way hold in
  // turn. A room that stood paused stays paused, the new file included (Playerjs may start it by itself).
  // player.js leaves the play after a switch to the room while one is under way here (cnysSwitchOwned).
  // A switch whose file failed here: once it comes after all («Повторить», or late), the room is asked where it
  // stands, and the player does not start it by itself.
  let rejoinAfter = null
  window.cnysSwitchOwned = () => !!afterSwitch || !!rejoinAfter
  function holdForSwitch(state, time) {
    if (state.action === 'tick') return
    afterSwitch.play = state.playing
    afterSwitch.at = time + (state.playing ? latency() : 0)
    if (!state.playing || state.action === 'sync') return
    afterSwitch.held = true
    graceUntil = Date.now() + ACTION_GRACE_MS
    sendState('pause', afterSwitch.at, false, undefined, afterSwitch.target, true)
  }
  setInterval(() => {
    if (rejoinAfter && (!inRoom || !sameChoice(choice(), rejoinAfter))) rejoinAfter = null
    if (rejoinAfter && socket.connected && !switching() && !switchFailed()) {
      rejoinAfter = null
      // The leader has nobody to ask: it takes the room's last state, run on to now.
      if (!isLeader()) socket.emit('want')
      else if (lastState) {
        seekTo(lastState.time + (lastState.playing ? (Date.now() - lastState.at) / 1000 : 0))
        setPlaying(lastState.playing)
      }
    }
    if (!afterSwitch) return
    const { target, play, at, held } = afterSwitch
    if (!inRoom || !socket.connected) return (afterSwitch = null)
    if (switchFailed()) {
      // The file did not come (player.js says so, with «Повторить»): the others go on without this viewer.
      afterSwitch = null
      rejoinAfter = target
      if (held && play) sendState('play', at, true, undefined, target)
      return
    }
    if (!sameChoice(choice(), target) || switching()) return
    afterSwitch = null
    graceUntil = Date.now() + ACTION_GRACE_MS
    if (at !== null && Math.abs(playerTime() - at) > SEEK_TOLERANCE_S) seekTo(at)
    if (!play) return setPlaying(false)
    shouldPlay = true
    if (!isPlaying()) {
      expect('play')
      api('play')
    }
    sendState('play', at ?? playerTime(), true)
  }, SWITCH_POLL_MS)

  // ---------- What the room says ----------
  // Starts a video that never played, so a seek has a frame to land on; paused again if the room is
  // paused. False when the browser refused to play without a press of the viewer.
  async function ensureStarted(playing) {
    if (isStarted()) return true
    expect('play', START_WAIT_MS)
    api('play')
    const started = await until(isPlaying, START_WAIT_MS)
    if (started && !playing) {
      expect('pause')
      api('pause')
    }
    return started
  }

  function seekTo(time) {
    expect('seek', SEEK_ECHO_MS, time)
    api('seek', time)
  }

  function setPlaying(playing) {
    shouldPlay = playing
    if (playing === isPlaying()) return false
    expect(playing ? 'play' : 'pause')
    api(playing ? 'play' : 'pause')
    if (playing) {
      clearTimeout(playCheck)
      playCheck = setTimeout(() => {
        if (inRoom && shouldPlay && !isPlaying()) showCard('blocked')
      }, PLAY_CHECK_MS)
    }
    return true
  }

  // Switches to what another viewer is on. True when a switch began.
  async function switchChoice(target) {
    const mine = choice()
    if (sameChoice(target, mine)) return false
    pendingChoice = { target, until: Date.now() + SWITCH_WAIT_MS }
    // A play that comes with the new file (Playerjs's own, or the room's start once everyone has it) is not news.
    expect('play', SWITCH_WAIT_MS)
    if (target.translator && target.translator !== mine.translator) {
      const voice = $(`.b-translator__item[data-translator_id="${target.translator}"]`)
      if (voice) {
        // content.js brings this season and episode back once the site has rebuilt the lists.
        if (target.season) voice.dataset.cnys_season = target.season
        if (target.episode) voice.dataset.cnys_episode = target.episode
        clickAsRoom(voice)
        return true
      }
    }
    const episode = $(`.b-simple_episode__item[data-season_id="${target.season}"][data-episode_id="${target.episode}"]`)
    if (!episode) {
      pendingChoice.until = 0
      return true
    }
    clickAsRoom($(`.b-simple_season__item[data-tab_id="${target.season}"]:not(.active)`))
    await until(() => !episode.classList.contains('disabled'), START_WAIT_MS)
    // The viewer picked something else meanwhile: their pick stands.
    if (pendingChoice?.target !== target) return true
    clickAsRoom(episode)
    return true
  }
  // The room's own click, told apart from the viewer's pick (the click listeners above) by more than the
  // time since a press: a switch heard a moment after the viewer pressed something is still the room's.
  function clickAsRoom(node) {
    if (!node) return
    roomClick = true
    try {
      node.click()
    } finally {
      roomClick = false
    }
  }

  // Half the heartbeat's round trip, in seconds: how far a playing film has gone while its state travelled.
  const latency = () => Math.min(socket.rtt, 2000) / 2 / 1000
  const cardShown = () => !!card && !card.hidden

  async function onState(state) {
    if (!state) return
    if (!inRoom) return takePeek(state)
    const action = state.action
    const time = toSeekTime(state.time)
    if (time === null) return
    takePeek(state)
    const tick = action === 'tick'
    const isSync = action === 'sync'
    if (action !== 'link') lastState = { time, playing: state.playing, at: Date.now() }
    const mine = choice()
    // A link for a refused title: it plays what the others play. News when nothing plays yet, when it is for
    // another episode or voice-over, or when it is the room's new link («link»: a switch's file once known, a
    // paste); another viewer's own quality of the same episode, riding on its play or tick, is not.
    const link = refusedPage ? toStreamLink(state.link) : ''
    const fresh = !!link && link !== streamLink() && (!linkChoice || action === 'link' || !sameChoice(wanted(state, mine), linkChoice))
    if (action === 'link' && !fresh) return
    // A choice of one's own not yet told to the room: the leader's tick does not undo it.
    const unsent = !sameChoice(mine, sentChoice)
    // Nor while another state is being applied: a tick would end its wait for the first frame, every 5 s.
    // Nor while the player is still on its way to a new time (a seek on a slow network outlasts the grace).
    // Nor while this film holds the room for its data (the stall).
    if (tick && !fresh && (!DRIFT_SYNC_ON || Date.now() < graceUntil || isSeeking() || stall?.held || pendingChoice || afterSwitch || switching() || switchFailed() || unsent || cardShown() || applying)) return
    // What another viewer did decides over a stall here.
    if (!tick) {
      graceUntil = Date.now() + ACTION_GRACE_MS
      endStall()
    }
    if (isSync) clearTimeout(syncTimer)
    // States are applied in order: one that waits (a start, a switch) gives way to a newer one.
    const seq = ++stateSeq
    const stale = () => seq !== stateSeq || !inRoom

    // The voice-over and the episode first: the time belongs to them. Only a switch and the newcomer's
    // sync decide them; the leader's tick and a play, a pause or a seek of another episode move none.
    // A new link on a refused title brings its choice along (the deck shows what plays, the site sends no
    // file for it there), then goes in, and the time is met in it once its length is known.
    const target = wanted(state, mine)
    // This viewer's file of a switch is still on its way: the room waits for it (above, the hold).
    // The same pick from another viewer meanwhile is the same switch.
    if (afterSwitch && !fresh && sameChoice(target, afterSwitch.target)) return action === 'switch' || holdForSwitch(state, time)
    if (fresh) {
      if (!sameChoice(target, mine) && !pendingChoice) await switchChoice(target)
      if (stale()) return
      linkSent = link
      linkChoice = target
      fileChangedAt = Date.now()
      window.cnysTakeLink?.(link)
      await until(() => Number(api('duration')) > 0, START_WAIT_MS)
      if (stale()) return
    } else if (!sameChoice(target, mine)) {
      if (pendingChoice) {
        // Another choice while the room's switch is still under way: the room is asked again once it stands.
        resyncAfterSwitch = true
        return
      }
      if (tick) return
      if (isSync || (action === 'switch' && FOLLOW_SWITCH_ON)) {
        // The newcomer's sync is asked for again once the file is here; a switch waits for everyone's file.
        afterSwitch = !isSync && size >= 2 && !refusedPage ? { target, play: state.playing, at: null, held: false } : null
        await switchChoice(target)
        resyncAfterSwitch = isSync
        toast(switchNote(target, mine))
        return
      }
      if (action === 'switch') return
      // Another episode: its time means nothing here, its play or pause does.
      if (setPlaying(state.playing)) toast(playNote(state))
      return
    }
    if (action === 'switch' && !fresh) return

    applying++
    try {
      // A video that never played is started first (and paused again for a paused room). Refused without
      // a press of the viewer: the card asks for one, worded for a room that plays or one that waits.
      let started = false
      if (!isStarted() && (state.playing || time > 1)) {
        started = state.playing
        const ok = await ensureStarted(state.playing)
        if (stale()) return
        if (!ok) {
          shouldPlay = state.playing
          return showCard('blocked', { playing: state.playing, time })
        }
      }
      if (cardKind === 'blocked') hideCard('blocked')
      const targetTime = time + (state.playing ? latency() : 0)
      // A seek, a newcomer's sync and a paused room are met to the frame; a playing room within DRIFT_MAX_S.
      const tolerance = action === 'seek' || isSync || fresh || !state.playing ? SEEK_TOLERANCE_S : DRIFT_MAX_S
      let moved = false
      if (Math.abs(playerTime() - targetTime) > tolerance) {
        seekTo(targetTime)
        moved = true
      }
      const played = setPlaying(state.playing) || started

      // The leader's tick corrects in silence; what a person did is said. A new link is said always.
      if (fresh && !isSync) return toast(`Открыт поток комнаты · ${clock(time)}`)
      if (tick) return
      if (isSync) return toast(`${SYNCED_NOTE} · ${clock(time)}`)
      if (action === 'seek' && moved) return toast(`Перемотка на ${clock(time)}`)
      if (played) toast(playNote(state))
    } finally {
      applying--
    }
  }

  // A pause another viewer's player made for its data (a stall, a switch's file) says so.
  const playNote = state => (state.playing ? 'Воспроизведение' : state.wait === true ? WAIT_NOTE : 'Пауза')

  function switchNote(target, mine) {
    if (target.translator !== mine.translator) {
      const name = $(`.b-translator__item[data-translator_id="${target.translator}"]`)?.getAttribute('title')
      return name ? `Озвучка «${name}»` : 'Другая озвучка'
    }
    if (target.season !== mine.season) return `${target.season} сезон, ${target.episode} серия`
    return `${target.episode} серия`
  }

  socket.on('connect', () => {
    failed = false
    if (inRoom || wantRoom) join()
    else if (PEEK_ON && invited) socket.emit('peek', roomCode)
    if (lostAt && Date.now() - lostAt > RECONNECT_NOTE_MS) toast(RECONNECTED_NOTE)
    lostAt = 0
    render()
  })
  socket.on('disconnect', () => {
    if (inRoom) lostAt = Date.now()
    size = 0
    render()
  })
  socket.on('connect_error', () => {
    if (wantRoom && !inRoom) failed = true
    render()
  })
  // The room of an invitation not yet accepted: its size, now and as it changes. An empty room has no film.
  socket.on('peek', room => {
    if (!invited || !room) return
    peekSize = Math.max(0, Number(room.size) || 0)
    if (!peekSize) peekFilm = null
    renderPeek()
  })

  socket.on('room', room => {
    if (!room) return
    const was = size
    size = Math.max(0, Number(room.size) || 0)
    const present = new Set(Array.isArray(room.viewers) ? room.viewers.map(String) : [])
    leaderId = String(room.leader || '')
    if (joining && room.who === viewerId) {
      joining = false
      const first = !inRoom
      inRoom = true
      wantRoom = false
      store.set(ROOM_ON_KEY, '1')
      lastChoice = sentChoice = choice()
      // The others of this room have not heard this page's link yet.
      linkSent = ''
      if (size > 1) {
        // The leader was asked by the server; once more if its answer does not come.
        clearTimeout(syncTimer)
        syncTimer = setTimeout(() => socket.emit('want'), SYNC_RETRY_MS)
      } else if (first && returning && !panelOpen()) {
        toast(RECONNECTED_NOTE)
      } else if (first && acceptedInvite) {
        toast(ALONE_NOTE)
      }
      if (openOnJoin) {
        openOnJoin = false
        openPanel()
      }
    } else if (inRoom) {
      // Who came and who went, from the list: a viewer back on a new socket is the same viewer. Gone after
      // a dropped connection and back within LEAVE_NOTE_MS is neither news.
      for (const id of present) {
        if (id === viewerId || known.has(id)) continue
        if (leaving.has(id)) {
          clearTimeout(leaving.get(id))
          leaving.delete(id)
        } else toast('Участник присоединился')
      }
      for (const id of known) {
        if (id === viewerId || present.has(id) || leaving.has(id)) continue
        const gone = () => toast('Участник вышел')
        if (room.change === 'drop' && room.who === id) {
          leaving.set(
            id,
            setTimeout(() => {
              leaving.delete(id)
              if (inRoom) gone()
            }, LEAVE_NOTE_MS),
          )
        } else gone()
      }
    }
    known = present
    if (inRoom && size > 1 && was <= 1) replay(pill, 'is-joined')
    render()
  })

  socket.on('want', asker => {
    if (inRoom && typeof asker === 'string') sendState('sync', undefined, undefined, asker)
  })
  socket.on('state', state => onState(state).catch(error => console.warn('[CNYS] room:', error)))

  // The leader keeps the others in step.
  setInterval(() => {
    // Not while its own player is not where it says: refused, starting, switching, or just acted on.
    if (!inRoom || !socket.connected || size < 2 || !isLeader()) return
    if (pendingChoice || afterSwitch || rejoinAfter || switching() || switchFailed() || applying || cardShown() || Date.now() < graceUntil) return
    if (!sameChoice(choice(), sentChoice)) return
    sendState('tick')
  }, TICK_MS)

  // The back/forward cache keeps a page only without open connections: the socket closes as the page is
  // left and opens again if the page comes back from the cache; the room is entered again.
  window.addEventListener('pagehide', () => socket.disconnect())
  window.addEventListener('pageshow', event => event.persisted && (inRoom || wantRoom || invited) && socket.connect())
  // The network back, or the tab shown again: tried at once, not at the end of the pause between tries.
  const retryNow = () => (inRoom || wantRoom) && !socket.connected && socket.connect()
  window.addEventListener('online', retryNow)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && retryNow())

  function join() {
    // Kept until the server answers: a connection lost before that joins again when it comes back.
    wantRoom = true
    if (!socket.connected) {
      socket.connect()
      return render()
    }
    joining = true
    socket.emit('join', { code: ensureRoomCode(), viewer: viewerId })
    // The invitation is accepted: the address no longer carries it, a reload comes back by the tab's
    // memory instead.
    if (hashRoom && location.hash) history.replaceState(history.state, '', location.pathname + location.search)
    render()
  }

  function leave() {
    const was = inRoom
    socket.emit('leave')
    // Without a room the page keeps no connection.
    socket.disconnect()
    inRoom = false
    wantRoom = false
    joining = false
    size = 0
    lostAt = 0
    shouldPlay = false
    pendingChoice = null
    afterSwitch = null
    known = new Set()
    peekFilm = null
    leaving.forEach(timer => clearTimeout(timer))
    leaving.clear()
    store.set(ROOM_ON_KEY, '')
    failed = false
    hideCard()
    closePanel()
    render()
    if (was) toast('Вы вышли из комнаты')
  }

  // A press on the pill, the title's «Смотреть вместе», or the card's «Присоединиться».
  function openRoom({ copy = AUTO_COPY_ON } = {}) {
    invited = false
    hideCard('invite')
    failed = false
    if (copy) copyLink(true)
    join()
    openPanel()
  }

  async function copyLink(auto = false) {
    const url = inviteUrl()
    linkInput.value = url
    try {
      await navigator.clipboard.writeText(url)
      copied = true
      clearTimeout(copiedTimer)
      copiedTimer = setTimeout(() => {
        copied = false
        renderPanel()
      }, COPIED_MS)
    } catch {
      // Without the clipboard the link's field comes out, the link selected in it for Ctrl + C. It stays
      // out: the clipboard that refused once refuses again.
      if (!auto) {
        linkInput.hidden = false
        linkInput.focus()
        linkInput.select()
        toast(`Ссылка выделена · ${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ + C' : 'Ctrl + C'}`)
      }
    }
    renderPanel()
  }
  let copied = false
  let copiedTimer = 0

  // ---------- The interface ----------
  const icon = (body, size = 20) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
  // The extension's mark, decorative: the word or the title beside it says what it is.
  const logo = className => `<img class="${className}" src="${LOGO_URL}" alt="" draggable="false">`
  const ICONS = {
    copy: icon('<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2.5 2.5 0 0 0-2.5-2.5H6a2.5 2.5 0 0 0-2.5 2.5V13A2.5 2.5 0 0 0 6 15.5h2.5"/>', 16),
    check: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 16),
    leave: icon('<path d="M14.5 4.5h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-3"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h9"/>', 18),
    plus: icon('<path d="M12 5v14M5 12h14"/>', 18),
    seated: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 18),
    person: icon('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c.9-3.4 3.6-5.2 7-5.2s6.1 1.8 7 5.2"/>', 18),
    retry: icon('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>', 18),
    play: icon('<path d="M7 4.75v14.5a.75.75 0 0 0 1.14.64l11.6-7.25a.75.75 0 0 0 0-1.28L8.14 4.11A.75.75 0 0 0 7 4.75Z" fill="currentColor" stroke="none"/>', 18),
  }

  // The outline of the aurora: a five-armed blot, 100 × 100.
  const blobClip = `
<svg width="0" height="0" style="position: absolute" aria-hidden="true">
  <defs>
    <clipPath id="cnys-blob">
      <path d="M51.9952 0.624025C64.7244 0.624024 68.6052 42.0559 82.6784 23.3454C96.7517 4.6349 103.788 35.5881 99.2562 47.3688C94.7242 59.1494 77.5501 49.6787 82.6784 63.7693C87.8068 77.8599 89.7151 110.892 72.2159 97.4873C54.7166 84.0826 56.0906 72.3824 44.2793 91.5217C32.468 110.661 20.303 88.4857 26.5386 70.8406C32.7741 53.1956 0.738132 76.981 0.6243 56.6085C0.541804 41.8443 18.6333 41.5939 14.0396 29.1429C9.44599 16.6918 13.0278 -8.76274 29.7451 17.3105C46.4624 43.3837 39.2661 0.624026 51.9952 0.624025Z" />
    </clipPath>
  </defs>
</svg>`

  const roomBar = document.createElement('div')
  roomBar.className = 'cnys-room'
  roomBar.dataset.state = 'off'
  roomBar.innerHTML = `
    <button class="cnys-room__pill" type="button" aria-haspopup="dialog" aria-controls="cnys-room-panel" aria-expanded="false">
      ${blobClip}
      ${logo('cnys-room__logo')}
      <i class="cnys-room__dot" aria-hidden="true"></i>
      <span class="cnys-room__status"></span>
      <b class="cnys-room__count" aria-hidden="true"></b>
      <span class="cnys-room__aura" aria-hidden="true"><i class="cnys-room__blob"></i></span>
    </button>
    <div class="cnys-room__panel" id="cnys-room-panel" role="dialog" aria-labelledby="cnys-room-title" aria-describedby="cnys-room-text" hidden>
      <div class="cnys-room__head">
        <h2 class="cnys-room__title" id="cnys-room-title"></h2>
        <p class="cnys-room__text" id="cnys-room-text"></p>
      </div>
      <div class="cnys-room__seats">
        <span class="cnys-room__stack" role="img">
          <span class="cnys-room__seat is-me">${ICONS.person}</span>
          <span class="cnys-room__others"></span>
        </span>
        <button class="cnys-room__copy" type="button">
          <span class="cnys-room__seat is-free" aria-hidden="true"></span>
          <span class="cnys-room__invite-state"></span>
        </button>
      </div>
      <input class="cnys-room__url" type="text" readonly spellcheck="false" aria-label="Ссылка-приглашение" hidden>
      <p class="cnys-room__need">Участникам нужно <a href="${STORE_URL}" target="_blank" rel="noopener">расширение CNYS</a> для Chrome.</p>
      <div class="cnys-room__rows">
        <button class="cnys-room__retry" type="button" hidden>${ICONS.retry}<span>Повторить</span></button>
        <button class="cnys-room__leave" type="button">${ICONS.leave}<span>Выйти</span></button>
      </div>
    </div>
    <span class="cnys-room__live" role="status" aria-live="polite"></span>
  `
  document.body.append(roomBar)

  const pill = roomBar.querySelector('.cnys-room__pill')
  const pillStatus = roomBar.querySelector('.cnys-room__status')
  const pillCount = roomBar.querySelector('.cnys-room__count')
  const panel = roomBar.querySelector('.cnys-room__panel')
  const panelTitle = roomBar.querySelector('.cnys-room__title')
  const panelText = roomBar.querySelector('.cnys-room__text')
  const linkInput = roomBar.querySelector('.cnys-room__url')
  const copyButton = roomBar.querySelector('.cnys-room__copy')
  const freeSeat = roomBar.querySelector('.cnys-room__seat.is-free')
  const inviteState = roomBar.querySelector('.cnys-room__invite-state')
  const otherSeats = roomBar.querySelector('.cnys-room__others')
  const seatStack = roomBar.querySelector('.cnys-room__stack')
  const mySeat = roomBar.querySelector('.cnys-room__seat.is-me')
  const needLine = roomBar.querySelector('.cnys-room__need')
  const retryButton = roomBar.querySelector('.cnys-room__retry')
  const leaveButton = roomBar.querySelector('.cnys-room__leave')
  const live = roomBar.querySelector('.cnys-room__live')

  // Into the player's bar (player.js leaves a slot), and back to the body if the player is rebuilt.
  const frame = () => $(PLAYER_FRAME)
  const placeRoom = () => {
    const slot = $(`${PLAYER_FRAME} .cnys-pl__room`)
    if (slot) {
      if (roomBar.parentNode !== slot) slot.append(roomBar)
    } else if (!roomBar.isConnected) {
      document.body.append(roomBar)
    }
    if (card && frame() && card.parentNode !== frame()) frame().append(card)
  }
  document.addEventListener('cnys-player-ready', placeRoom)
  const playerHolder = $('#cdnplayer')
  if (playerHolder) new MutationObserver(placeRoom).observe(playerHolder, { childList: true })

  // One-shot motion: the class is taken off and put back, so the animation starts again.
  function replay(node, name) {
    node.classList.remove(name)
    void node.offsetWidth
    node.classList.add(name)
  }

  // The state in one word on the pill; the sheet says the rest.
  function stateOf() {
    if (inRoom && !socket.connected) return 'lost'
    if (inRoom) return size > 1 ? 'live' : 'waiting'
    if (failed) return 'failed'
    if (wantRoom || joining) return 'connecting'
    if (invited) return 'invite'
    return 'off'
  }

  // In the player's bar the button is the logo alone (cnys.css): the word is not shown there, so the
  // tooltip says what is, or what a press does, and the light or the plate on the logo carries the state.
  // label: the name for a screen reader when it is not the word. With others the tooltip says what the
  // plate's number counts (render()).
  const STATES = {
    off: { word: '', label: 'Смотреть вместе', tip: 'Смотреть вместе' },
    connecting: { word: 'Подключение', tip: 'Подключение к комнате…' },
    failed: { word: 'Нет связи', tip: 'Повторить подключение' },
    invite: { word: JOIN_LABEL, tip: 'Приглашение в комнату' },
    waiting: { word: 'Пригласить', tip: ALONE_NOTE },
    live: { word: 'Вместе', tip: '' },
    lost: { word: 'Нет связи', tip: 'Связь потеряна, переподключение…' },
  }

  function render() {
    const state = stateOf()
    roomBar.dataset.state = state
    const { word, label = word } = STATES[state]
    // On the button: the others, not the viewer, who knows they are there.
    const others = state === 'live' ? size - 1 : 0
    const tip = others ? withOthersNote(others) : STATES[state].tip
    pillStatus.textContent = word
    pill.title = tip
    const count = others ? String(others) : ''
    if (pillCount.textContent !== count) {
      const first = !pillCount.textContent || !count
      pillCount.textContent = count
      if (!first) replay(pillCount, 'is-changed')
    }
    pill.setAttribute('aria-label', label)
    renderPeek()
    // The tooltip, for a screen reader, where it says more than the name.
    if (tip && tip !== label) pill.setAttribute('aria-description', tip)
    else pill.removeAttribute('aria-description')
    renderPanel()
  }

  // The sheet stands where the player's settings stand and is built as they are: rows a finger can take.
  // At the top what the room is now (the title, the pill's word or the state) and one line under it with
  // the room's light: what the link shares while the viewer is alone, whether the film goes in step once
  // others watch, what failed. Then the seats: the viewer's (their account's picture), one for each of
  // the others (SEATS_SHOWN at most, the rest counted on the last), and beside them a free one, «+», with
  // «Копировать ссылку»: the invitation, one press. What the others need stands under it where an
  // invitation is what comes next. Last the rows: «Повторить» when the room did not open, «Выйти».
  function renderPanel() {
    const state = stateOf()
    const others = state === 'live' ? size - 1 : 0
    const waitsForPress = !!card && !card.hidden && cardKind === 'blocked'
    // While the film waits for the viewer's press, the line says what the card over the picture says.
    const pressTitle = waitsForPress ? card.querySelector('.cnys-room-card__title').textContent : ''
    // [title, line, the line's light]: ok (in step), wait (a press needed, the link lost), fail.
    const texts = {
      waiting: [ALONE_TITLE, SHARED_BY_LINK_NOTE, ''],
      live: ['Вместе', waitsForPress ? pressTitle : SYNCED_NOTE, waitsForPress ? 'wait' : 'ok'],
      lost: ['Нет связи', LOST_NOTE, 'wait'],
      connecting: ['Подключение…', '', ''],
      failed: ['Не удалось открыть комнату', 'Сервер не отвечает. При повторе ссылка не изменится.', 'fail'],
      off: ['Смотреть вместе', SHARED_BY_LINK_NOTE, ''],
      invite: ['Приглашение в комнату', 'Пауза, перемотка, серия и озвучка станут общими.', ''],
    }
    const [title, text, light] = texts[state]
    panelTitle.textContent = title
    panelText.textContent = text
    panelText.hidden = !text
    panelText.dataset.light = light
    panel.dataset.state = state
    renderSeats(others)
    seatStack.setAttribute('aria-label', others ? withOthersTitle(others) : ALONE_TITLE)
    renderMySeat()
    if (roomCode && !linkInput.value.endsWith(roomCode)) linkInput.value = inviteUrl()
    const copyWords = copied ? 'Ссылка скопирована' : 'Копировать ссылку'
    if (inviteState.textContent !== copyWords) {
      inviteState.textContent = copyWords
      freeSeat.innerHTML = copied ? ICONS.seated : ICONS.plus
    }
    copyButton.classList.toggle('is-done', copied)
    // A room that did not open: the retry is the row to take; the seats (the link ready all the same)
    // step back.
    retryButton.hidden = state !== 'failed'
    copyButton.classList.toggle('is-second', state === 'failed')
    // What the others need, where an invitation is what comes next.
    needLine.hidden = !['waiting', 'connecting', 'failed'].includes(state)
    leaveButton.hidden = !(inRoom || wantRoom || joining || failed)
    leaveButton.lastElementChild.textContent = inRoom ? 'Выйти' : 'Отменить'
  }

  // A seat for each of the others, SEATS_SHOWN at most, the rest counted on the last: on the sheet, and on
  // the card over the picture.
  function seatsHtml(others) {
    const extra = others > SEATS_SHOWN ? others - SEATS_SHOWN + 1 : 0
    const persons = extra ? SEATS_SHOWN - 1 : others
    let html = ''
    for (let i = 0; i < persons; i++) html += `<span class="cnys-room__seat is-other" data-hue="${i % SEAT_HUES}"><span>${ICONS.person}</span></span>`
    if (extra) html += `<span class="cnys-room__seat is-more">+${extra}</span>`
    return html
  }
  // The others' seats, redrawn only when their number changes; a seat that comes is the one that pops in.
  let seatsDrawn = 0
  function renderSeats(others) {
    if (others === seatsDrawn) return
    otherSeats.innerHTML = seatsHtml(others)
    const came = others > seatsDrawn
    seatsDrawn = others
    if (came) otherSeats.lastElementChild?.classList.add('is-new')
  }

  // The viewer's seat: their account's picture, as the header's menu shows it (shell.js keeps it in the
  // site's localStorage under ME_KEY, for the account signed in). None, or another account's: the figure.
  let mySeatPicture = ''
  function renderMySeat() {
    let picture = ''
    try {
      const me = JSON.parse(localStorage.getItem(ME_KEY) || 'null')
      if (me?.avatar && me.id && me.id === $('#member_user_id')?.value) picture = me.avatar
    } catch {}
    if (picture === mySeatPicture) return
    mySeatPicture = picture
    const img = document.createElement('img')
    img.src = picture
    img.alt = ''
    img.decoding = 'async'
    mySeat.replaceChildren(...(picture ? [img] : []))
    if (!picture) mySeat.innerHTML = ICONS.person
    mySeat.classList.toggle('has-picture', !!picture)
  }

  // ---------- The sheet ----------
  const panelOpen = () => !panel.hidden
  function openPanel() {
    renderPanel()
    if (panelOpen()) return
    panel.hidden = false
    roomBar.classList.add('is-open')
    pill.setAttribute('aria-expanded', 'true')
    replay(panel, 'is-shown')
    // The bar stays while the sheet is open (player.js holds it for .cnys-room.is-open).
    document.dispatchEvent(new Event('cnys-player-wake'))
    copyButton.focus({ preventScroll: true })
  }
  function closePanel({ focus = false } = {}) {
    if (!panelOpen()) return
    panel.hidden = true
    roomBar.classList.remove('is-open')
    pill.setAttribute('aria-expanded', 'false')
    if (focus) pill.focus({ preventScroll: true })
  }

  pill.addEventListener('click', () => {
    const state = stateOf()
    if (state === 'off' || state === 'failed') {
      if (state === 'failed') socket.connect()
      return openRoom()
    }
    if (state === 'invite') return acceptInvite()
    panelOpen() ? closePanel() : openPanel()
  })
  copyButton.addEventListener('click', () => copyLink())
  linkInput.addEventListener('focus', () => linkInput.select())
  leaveButton.addEventListener('click', () => {
    leave()
    pill.focus({ preventScroll: true })
  })
  retryButton.addEventListener('click', () => {
    failed = false
    wantRoom = true
    socket.connect()
    render()
  })
  // Escape closes the sheet; the keys pressed inside it are its own, not the player's.
  roomBar.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panelOpen()) {
      event.preventDefault()
      closePanel({ focus: true })
    }
    if (panel.contains(event.target)) event.stopPropagation()
  })
  document.addEventListener(
    'pointerdown',
    event => {
      if (panelOpen() && !roomBar.contains(event.target)) closePanel()
    },
    true,
  )
  // Tab out of the sheet closes it, as the deck's sheets do.
  panel.addEventListener('focusout', event => {
    if (event.relatedTarget && !roomBar.contains(event.relatedTarget)) closePanel()
  })

  // ---------- The card over the picture ----------
  // Asks for a press: to accept an invitation, or to start the film the room is playing when the browser
  // refused to start it alone.
  let card = null
  let cardKind = ''
  let cardRoom = { playing: true, time: 0 }
  // room: for «blocked», the room's { playing, time }.
  function showCard(kind, room = { playing: true, time: 0 }) {
    const host = frame()
    if (!host) return
    if (!card) {
      card = document.createElement('div')
      card.className = 'cnys-room-card'
      card.innerHTML = `
        <div class="cnys-room-card__sheet" role="dialog" aria-labelledby="cnys-room-card-title" aria-describedby="cnys-room-card-text">
          <div class="cnys-room-card__head">
            ${logo('cnys-room-card__logo')}
            <div class="cnys-room-card__words">
              <h2 class="cnys-room-card__title" id="cnys-room-card-title"></h2>
              <p class="cnys-room-card__room" hidden></p>
            </div>
          </div>
          <p class="cnys-room-card__text" id="cnys-room-card-text"></p>
          <div class="cnys-room-card__actions">
            <span class="cnys-room__stack cnys-room-card__seats" role="img" hidden></span>
            <button class="cnys-room-card__later" type="button">Не сейчас</button>
            <button class="cnys-room-card__go" type="button"></button>
          </div>
        </div>`
      // The card is not the player's: its presses do not reach Playerjs or the bar.
      for (const type of ['click', 'pointerdown', 'mousedown', 'dblclick', 'keydown']) {
        card.addEventListener(type, event => event.stopPropagation())
      }
      card.querySelector('.cnys-room-card__go').addEventListener('click', () => (cardKind === 'invite' ? acceptInvite() : resumeTogether()))
      const later = () => {
        hideCard()
        // An invitation put off keeps no connection open; «Присоединиться» on the pill opens one again.
        // Without it the room's line would stand still: it goes.
        if (!inRoom && !wantRoom) {
          socket.disconnect()
          peekSize = -1
          peekFilm = null
          renderPeek()
        }
      }
      card.querySelector('.cnys-room-card__later').addEventListener('click', later)
      card.addEventListener('keydown', event => event.key === 'Escape' && cardKind === 'invite' && later())
    }
    // Only an invitation can be put off: in the room already, any press lets the browser play, and the
    // room's next state would start the film all the same.
    card.querySelector('.cnys-room-card__later').hidden = kind !== 'invite'
    const variant = kind === 'blocked' && !room.playing ? 'paused' : kind
    const again = !card.hidden && card.dataset.variant === variant
    cardKind = kind
    cardRoom = room
    const texts = {
      invite: ['Приглашение в комнату', 'Пауза, перемотка, серия и озвучка станут общими.', JOIN_LABEL],
      blocked: ['Просмотр уже идёт', '', JOIN_LABEL],
      paused: ['Просмотр на паузе', '', JOIN_LABEL],
    }
    const [title, text, go] = texts[variant]
    card.querySelector('.cnys-room-card__title').textContent = title
    const textLine = card.querySelector('.cnys-room-card__text')
    textLine.textContent = text
    textLine.hidden = !text
    card.querySelector('.cnys-room-card__go').innerHTML = `${ICONS.play}<span>${go}</span>`
    card.dataset.kind = kind
    card.dataset.variant = variant
    if (card.parentNode !== host) host.append(card)
    // The same card again only changes its words: no second entrance, no focus taken twice.
    if (again) return renderPeek()
    card.hidden = false
    renderPeek()
    replay(card, 'is-shown')
    // The keyboard's Enter is the button's at once; the ring waits for a key (Tab), as after a click.
    card.querySelector('.cnys-room-card__go').focus({ preventScroll: true, focusVisible: false })
    // The sheet's line says the film waits for this press.
    renderPanel()
  }
  // ---------- The room on its card, before the press ----------
  // A state of the room heard before its film plays here (an invitation only peeked into, or a play the
  // browser refused): where its film is.
  function takePeek(state) {
    const time = toSeekTime(state.time)
    if (!PEEK_ON || !(invited || inRoom) || time === null) return
    peekFilm = { time, playing: state.playing === true, season: toPlayerId(state.season), episode: toPlayerId(state.episode), at: Date.now() }
    renderPeek()
  }
  // The episode and the second of the room's film; a pause is said here unless the card's title says it.
  function filmParts(pauseSaid) {
    const parts = []
    if (peekFilm.season && peekFilm.episode) parts.push(`${peekFilm.season} сезон, ${peekFilm.episode} серия`)
    const time = peekFilm.time + (peekFilm.playing ? (Date.now() - peekFilm.at) / 1000 : 0)
    parts.push(peekFilm.playing || pauseSaid ? clock(time) : `${clock(time)}, пауза`)
    return parts
  }
  // In the room already: the card of a play the browser refused.
  const joinedCard = () => cardKind === 'blocked' && cardShown()
  // How many watch without this viewer: the card seats them, so its line is the film alone.
  function peekOthers() {
    if (!PEEK_ON) return 0
    if (joinedCard()) return Math.max(0, size - 1)
    return invited ? Math.max(0, peekSize) : 0
  }
  function peekLine() {
    if (!PEEK_ON) return ''
    if (joinedCard()) return peekFilm ? filmParts(true).join(' · ') : ''
    if (!invited || peekSize < 0) return ''
    if (!peekSize) return 'Комната пуста'
    return peekFilm ? filmParts(false).join(' · ') : ''
  }
  // On the card: the seats of those who watch, and where their film is; the time runs on while it plays.
  function renderPeek() {
    const line = peekLine()
    const cardLine = card?.querySelector('.cnys-room-card__room')
    if (cardLine) {
      const shown = (cardKind === 'invite' || joinedCard()) && !!line
      cardLine.hidden = !shown
      cardLine.toggleAttribute('data-empty', joinedCard() ? !peekFilm?.playing : !peekSize)
      if (shown && cardLine.textContent !== line) cardLine.textContent = line
      const seats = card.querySelector('.cnys-room-card__seats')
      const others = peekOthers()
      if (seats.dataset.others !== String(others)) {
        seats.dataset.others = others
        seats.innerHTML = seatsHtml(others)
        seats.hidden = !others
        seats.setAttribute('aria-label', `${others} ${plural(others, 'участник', 'участника', 'участников')}`)
      }
    }
    clearTimeout(peekClock)
    if (line && peekFilm?.playing) peekClock = setTimeout(renderPeek, PEEK_CLOCK_MS)
  }

  function hideCard(kind) {
    if (!card || card.hidden || (kind && cardKind !== kind)) return
    const hadFocus = card.contains(document.activeElement)
    card.hidden = true
    if (hadFocus) pill.focus({ preventScroll: true })
    renderPanel()
  }

  function acceptInvite() {
    invited = false
    acceptedInvite = true
    hideCard('invite')
    join()
    render()
  }

  // The viewer's press starts the player; the leader is asked where the film is now.
  // A room that plays: the film starts; one that waits: the film is made ready (started and paused) so
  // that the room's second can be reached. Either way the leader is then asked where the film is now, and
  // this press sends the room nothing of its own.
  async function resumeTogether() {
    hideCard('blocked')
    if (cardRoom.playing) {
      expect('play')
      api('play')
      shouldPlay = true
    } else {
      await ensureStarted(false)
    }
    if (!isLeader()) socket.emit('want')
  }

  // ---------- The line at the top of the picture ----------
  let toastNode = null
  let toastTimer = 0
  let liveTimer = 0
  function toast(message) {
    // For a screen reader: emptied first, so the same words twice are said twice.
    live.textContent = ''
    clearTimeout(liveTimer)
    liveTimer = setTimeout(() => (live.textContent = message), 50)

    const host = document.fullscreenElement || frame()
    if (!host) return
    if (!toastNode) {
      toastNode = document.createElement('div')
      toastNode.className = 'cnys-room-toast'
      toastNode.setAttribute('aria-hidden', 'true')
    }
    if (toastNode.parentNode !== host) host.append(toastNode)
    toastNode.textContent = message
    replay(toastNode, 'is-shown')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toastNode.classList.remove('is-shown'), TOAST_MS)
  }

  // Buttons on the first screen of the page (title.js, the extension's own world) talk through messages.
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.cnys !== 'room-on') return
    const state = stateOf()
    if (state === 'off' || state === 'failed') openRoom()
    else if (state === 'invite') acceptInvite()
    else openPanel()
  })

  placeRoom()
  render()
  // Back into the room after a reload, or ready for the invitation's press.
  if (wantRoom || invited) socket.connect()
  // The invitation waits for the viewer's press; the player may not be built yet.
  if (invited) {
    const offer = () => frame() && !inRoom && invited && showCard('invite')
    if (frame()) offer()
    else document.addEventListener('cnys-player-ready', offer, { once: true })
  }
})()

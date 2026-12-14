// A stand-in for the site's Playerjs and for the site's lists of voice-overs, seasons and episodes, as
// room.js uses them. Its behaviour follows the real ones where room.js depends on it:
//   - window.CDNPlayer.api(command, value): play, pause, seek, time, playing, started, duration;
//   - window.PlayerjsEvents(event, id, data) is called a moment later for play, pause and seek;
//   - a seek before the first play is ignored (there is no file to seek in yet);
//   - with ?block=1 the browser's autoplay rule holds in its strict form: no play before a press of the
//     viewer on this page (Chromium itself may carry a press across a reload; a test needs the strict case);
//   - a click on an episode marks it active 200 ms later and loads its file from 0; a click on a voice-over rebuilds
//     the lists, and the season and episode come back from data-cnys_season / data-cnys_episode as
//     content.js brings them back on the site (from the room's data, else the ones on screen);
//   - ?voices=56,111 lists the voice-overs this viewer has (a Premium one may be missing).
//   - ?startDelay=<ms>: the first play takes this long to start (a slow first frame).
//   - a seek moves the time at once and its <video> says «seeking» (and stands still, its currentTime the
//     new time); «seek» is reported once the frame at
//     the new time has loaded, ?seekLoad=<ms> later (0 by default). A seek that overtakes one still loading
//     is reported alone, with its own time.
//   - the <video> says paused, readyState, buffered, timeupdate and seeked as a real one; window.__fake.stall(ms)
//     holds the film for data that long («waiting», nothing loaded past the frame).
//   - a voice-over or an episode clicked is shown as player.js shows it (cnys-switching on <html>) until its
//     file has a frame, ?fileLoad=<ms> after the file is put in (0 by default); the film stands meanwhile.
//     With ?fileFail=<ms> the player says the file did not come that long after it was put in (cnys-switch-failed),
//     until it does come.
// The page's address sets the start: ?t=56&s=1&e=1&time=0&block=0&rate=1&started=0&voices=56,111
;(() => {
  const params = new URLSearchParams(location.search)
  const CATALOG = {
    56: { 1: 5, 2: 3 },
    111: { 1: 5 }, // LostFilm has no second season
    999: { 1: 5, 2: 3 }, // a Premium voice-over: not every viewer has it
  }
  const NAMES = { 56: 'Дубляж', 111: 'LostFilm', 999: 'Премиум' }
  const STEP_MS = 100
  const EVENT_DELAY_MS = 30
  const FILE_LOAD_MS = 300
  const MARK_MS = 200 // a clicked episode is marked chosen this late (the site's request, measured 0.2 s)

  const state = {
    playing: false,
    time: Number(params.get('time') || 0),
    started: params.get('started') === '1',
    block: params.get('block') === '1',
    rate: Number(params.get('rate') || 1),
    startDelay: Number(params.get('startDelay') || 0),
    seekLoad: Number(params.get('seekLoad') || 0),
    fileLoad: Number(params.get('fileLoad') || 0),
    fileFail: Number(params.get('fileFail') || 0),
    loading: false,
    seeking: false,
    starting: false,
    plays: 0,
  }
  // The video inside the player's frame, as far as room.js looks at it: its «seeking» and its event.
  const video = Object.assign(document.createElement('video'), { hidden: true })
  Object.defineProperty(video, 'seeking', { get: () => state.seeking })
  Object.defineProperty(video, 'currentTime', { get: () => state.time })
  Object.defineProperty(video, 'paused', { get: () => !state.playing })
  // Stalled (window.__fake.stall) or seeking: the current frame only; else enough to play through.
  Object.defineProperty(video, 'readyState', { get: () => (state.stalled || state.seeking ? 2 : 4) })
  Object.defineProperty(video, 'buffered', {
    get: () => ({ length: 1, start: () => 0, end: () => (state.stalled ? state.time : state.time + 30) }),
  })
  let seekTimer = 0
  let pressed = false
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => (pressed = true), true)
  const emit = (event, data) => setTimeout(() => window.PlayerjsEvents?.(event, 'cdnplayer', data), EVENT_DELAY_MS)
  const timeNode = () => document.getElementById('fake-time')
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  window.PlayerjsEvents = function () {}
  window.CDNPlayer = {
    api(command, value) {
      switch (command) {
        case 'play':
          if (state.playing) return
          if (state.block && !pressed) return
          if (!state.started && state.startDelay) {
            if (state.starting) return
            state.starting = true
            setTimeout(() => {
              state.starting = false
              state.playing = true
              state.started = true
              state.plays++
              emit('play')
            }, state.startDelay)
            return
          }
          state.playing = true
          state.started = true
          state.plays++
          emit('play')
          return
        case 'pause':
          if (!state.playing) return
          state.playing = false
          emit('pause')
          return
        case 'seek':
          if (!state.started) return
          state.time = Math.max(0, Number(value) || 0)
          state.seeking = true
          video.dispatchEvent(new Event('seeking'))
          clearTimeout(seekTimer)
          seekTimer = setTimeout(() => {
            state.seeking = false
            video.dispatchEvent(new Event('seeked'))
            emit('seek', state.time)
          }, state.seekLoad)
          return
        case 'time':
          return state.time
        case 'playing':
          return state.playing
        case 'started':
          return state.started
        case 'duration':
          return 3600
      }
    },
  }
  setInterval(() => {
    // A film waiting for the frame at its new time, or for data (stalled), stands still.
    if (state.playing && !state.seeking && !state.stalled && !state.loading) {
      state.time += (STEP_MS / 1000) * state.rate
      video.dispatchEvent(new Event('timeupdate'))
    }
    const node = timeNode()
    if (node) node.textContent = clock(state.time)
  }, STEP_MS)

  // ---------- The site's lists ----------
  let translator = params.get('t') || '56'
  let season = params.get('s') || '1'
  let episode = params.get('e') || '1'

  function buildVoices() {
    const voices = (params.get('voices') || '56,111').split(',')
    document.getElementById('translators-list').innerHTML = voices
      .map(id => `<li class="b-translator__item${id === translator ? ' active' : ''}" data-translator_id="${id}" title="${NAMES[id]}">${NAMES[id]}</li>`)
      .join('')
  }

  function build() {
    const seasons = document.getElementById('simple-seasons-tabs')
    const episodes = document.getElementById('simple-episodes-tabs')
    const plan = CATALOG[translator]
    seasons.innerHTML = Object.keys(plan)
      .map(s => `<li class="b-simple_season__item${s === season ? ' active' : ''}" data-tab_id="${s}">Сезон ${s}</li>`)
      .join('')
    episodes.innerHTML = Object.entries(plan)
      .map(
        ([s, count]) =>
          `<ul class="b-simple_episodes__list" id="simple-episodes-list-${s}"${s === season ? '' : ' hidden'}>` +
          Array.from({ length: count }, (_, i) => {
            const e = String(i + 1)
            const active = s === season && e === episode ? ' active' : ''
            return `<li class="b-simple_episode__item${active}" data-season_id="${s}" data-episode_id="${e}">Серия ${e}</li>`
          }).join('') +
          '</ul>',
      )
      .join('')
  }

  function loadFile() {
    // A new file: from its beginning; a film that was playing goes on playing once it has its frame.
    // Playerjs reports a seek of its own as the file starts.
    state.time = 0
    state.loading = true
    emit('new')
    if (state.started) emit('seek', 0)
    const html = document.documentElement
    const failing = state.fileFail && state.fileFail < state.fileLoad
    if (failing)
      setTimeout(() => {
        html.classList.remove('cnys-switching')
        html.classList.add('cnys-switch-failed')
      }, state.fileFail)
    setTimeout(() => {
      state.loading = false
      html.classList.remove('cnys-switching', 'cnys-switch-failed')
    }, state.fileLoad)
  }
  const showSwitch = () => document.documentElement.classList.add('cnys-switching')

  document.addEventListener('click', event => {
    const voice = event.target.closest('.b-translator__item')
    if (voice && !voice.classList.contains('active')) {
      showSwitch()
      document.querySelectorAll('.b-translator__item').forEach(node => node.classList.toggle('active', node === voice))
      translator = voice.dataset.translator_id
      const plan = CATALOG[translator]
      // Read and left in place, as content.js does: taking them off is room.js's own work.
      const wantSeason = voice.dataset.cnys_season || season
      const wantEpisode = voice.dataset.cnys_episode || episode
      season = '1'
      episode = '1'
      build()
      setTimeout(() => {
        if (wantSeason && plan[wantSeason] && Number(wantEpisode) <= plan[wantSeason]) {
          season = wantSeason
          episode = wantEpisode
          build()
        }
        loadFile()
      }, FILE_LOAD_MS)
      return
    }
    const tab = event.target.closest('.b-simple_season__item')
    if (tab) {
      document.querySelectorAll('.b-simple_season__item').forEach(node => node.classList.toggle('active', node === tab))
      document.querySelectorAll('.b-simple_episodes__list').forEach(list => (list.hidden = list.id !== `simple-episodes-list-${tab.dataset.tab_id}`))
      return
    }
    const item = event.target.closest('.b-simple_episode__item')
    // The site marks the episode chosen once its request answers, then loads the file.
    if (item && !item.classList.contains('active')) {
      showSwitch()
      setTimeout(() => {
        document.querySelectorAll('.b-simple_episode__item').forEach(node => node.classList.toggle('active', node === item))
        season = item.dataset.season_id
        episode = item.dataset.episode_id
        setTimeout(loadFile, FILE_LOAD_MS - MARK_MS)
      }, MARK_MS)
    }
  })

  window.__fake = {
    state,
    setRate: rate => (state.rate = rate),
    choice: () => ({ translator, season, episode }),
    // The network stalls for ms: the film stands, its video says «waiting», and plays on once the data came.
    stall: ms => {
      state.stalled = true
      video.dispatchEvent(new Event('waiting'))
      setTimeout(() => {
        state.stalled = false
        if (state.playing) video.dispatchEvent(new Event('playing'))
      }, ms)
    },
  }
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('oframecdnplayer').prepend(video)
    buildVoices()
    build()
  })
})()

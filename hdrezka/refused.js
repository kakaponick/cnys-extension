// A title the site refuses in this region: «видео не доступно в вашем регионе» stands where the player
// would (#ownplayer). The site still loads its player (Playerjs) and asks for the file, but its answer has
// none, so the player is built nowhere. Runs in the page's own world (injected by content.js before
// player.js): the player is built here without a file, so player.js draws its controls over it and the
// viewer can play a link of their own (player.js, «Ссылка на поток»). The stub stays in the page, hidden
// (title.css), and comes back if the player cannot be built.
;(() => {
  const root = document.documentElement
  const REFUSED = 'cnys-refused' // on <html> while this player stands in the stub's place
  const PLAYER_ID = 'cdnplayer' // the site's own: its styles and player.js look for #oframecdnplayer
  // On every switch of episode or voice-over the site rebuilds its player's box unless a node with the
  // player's id is in the page: $('#' + CDNPlayerInfo.id), and a refused title's info has no id. The box
  // it rebuilds is this one, and the player would go. A node with the id it looks for keeps it.
  const SITE_LOOKS_FOR = 'undefined'
  const stub = document.querySelector('.b-player > #ownplayer')
  if (typeof window.Playerjs !== 'function' || !stub || document.querySelector('#cdnplayer-container')) return

  // The site hears nothing of this player. Every play, pause and seek would reach its handler, which saves
  // the time to the account's history as the time of the episode chosen on the page (send_save), and the
  // link played is not that episode.
  const heard = window.PlayerjsEvents
  const sitePlayer = window.CDNPlayer
  window.PlayerjsEvents = () => {}

  // Set before the holder goes in: title.js keeps «Смотреть вместе» hidden once it sees the frame here.
  root.classList.add(REFUSED)
  const holder = document.createElement('div')
  holder.id = 'cdnplayer-container'
  holder.innerHTML = `<div id="${PLAYER_ID}" class="b-player__container_cdn"></div><i id="${SITE_LOOKS_FOR}" hidden></i>`
  stub.before(holder)
  try {
    window.CDNPlayer = new window.Playerjs({ id: PLAYER_ID, file: '' })
    if (!document.querySelector(`#oframe${PLAYER_ID}`)) throw new Error('no frame')
  } catch {
    holder.remove()
    root.classList.remove(REFUSED)
    window.CDNPlayer = sitePlayer
    window.PlayerjsEvents = heard
  }
})()

// Runs at document_start, before the page paints.
// Marks the document so the extension's rules outrank the site's, and keeps the site in its night theme:
// the extension ships one dark theme and builds on the site's night styles.

// Sign-in, registration and payment pages have a layout of their own and stay as the site made them.
const STANDALONE = /^\/(login|register|lostpassword|payments|premium)(\/|$)/
const NIGHT = 'b-theme__template__night'

function keepNight(body) {
  body.classList.add(NIGHT)
  // The site's own script may toggle the class later (theme switcher, cookie sync).
  new MutationObserver(() => {
    if (!body.classList.contains(NIGHT)) body.classList.add(NIGHT)
  }).observe(body, { attributes: true, attributeFilter: ['class'] })
}

if (!STANDALONE.test(location.pathname)) {
  document.documentElement.classList.add('cnys')

  if (document.body) {
    keepNight(document.body)
  } else {
    const waitBody = new MutationObserver(() => {
      if (!document.body) return
      waitBody.disconnect()
      keepNight(document.body)
    })
    waitBody.observe(document.documentElement, { childList: true })
  }
}

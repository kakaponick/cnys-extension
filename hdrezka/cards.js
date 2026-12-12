// Facts about a title from the site's quick-content endpoint (the one behind its hover bubble):
// rating, description, genres. Cached for the session; a failed request simply leaves the card as it is.
const QuickContent = {
  memory: new Map(),

  async get(id) {
    if (this.memory.has(id)) return this.memory.get(id)

    const key = `cnys-qc-${id}`
    const cached = sessionStorage.getItem(key)
    if (cached) {
      const facts = JSON.parse(cached)
      this.memory.set(id, facts)
      return facts
    }

    const request = fetch('/engine/ajax/quick_content.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest' },
      body: `id=${encodeURIComponent(id)}&is_touch=1`,
    })
      .then(response => (response.ok ? response.text() : ''))
      .then(html => {
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const texts = $$('.b-content__bubble_text', doc)
        const genres = texts.find(node => /Жанр/.test(text($('.label', node))))
        const facts = {
          rating: text($('.b-content__bubble_rating b', doc)),
          description: text(texts.find(node => !$('.label', node))),
          genres: genres ? $$('a', genres).map(text).slice(0, 3) : [],
        }
        try {
          sessionStorage.setItem(key, JSON.stringify(facts))
        } catch {}
        return facts
      })
      .catch(() => ({ rating: '', description: '', genres: [] }))

    this.memory.set(id, request)
    return request
  },
}

// The cards as the site sends them, put right once each.
function tidyCards(root) {
  // The status comes in two lines («1 сезон<br>12 серия»); on the card it is one line, as in the
  // new-titles row (home.js): «1 сезон, 12 серия», «Завершен (все серии)».
  for (const line of $$('.b-content__inline_item .info br', root)) {
    line.replaceWith(/^\s*\(/.test(line.nextSibling?.textContent || '') ? ' ' : ', ')
  }
  // The poster and the title lead to the same page: the title is the card's one Tab stop.
  for (const link of $$('.b-content__inline_item-cover > a:not([tabindex])', root)) {
    link.tabIndex = -1
    link.setAttribute('aria-hidden', 'true')
  }
}

// The cards on the page now, and those the site adds later: filters, the next page, the related row.
run('cards: tidy', () => {
  tidyCards(document)
  new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) if (node.nodeType === 1) tidyCards(node)
    }
  }).observe(document.body, { childList: true, subtree: true })
})

// Rating on the poster while the pointer rests on a card.
run('cards', () => {
  let timer

  document.addEventListener('mouseover', event => {
    const card = event.target.closest?.('.b-content__inline_item[data-id]')
    if (!card || card.dataset.cnysFacts) return

    clearTimeout(timer)
    timer = setTimeout(async () => {
      if (!card.matches(':hover')) return
      card.dataset.cnysFacts = 'loading'

      const { rating } = await QuickContent.get(card.dataset.id)
      const cover = $('.b-content__inline_item-cover', card)
      const value = parseFloat(rating)
      // 0 is what the site gives a title nobody has rated yet: no badge rather than a red «0.0».
      if (!cover || !(value > 0)) return

      card.dataset.cnysFacts = 'ready'
      cover.append(
        h('span', { class: 'cnys-card-facts', 'data-tone': rateTone(value), title: 'Оценка зрителей HDRezka' }, [
          h('b', { text: value.toFixed(1) }),
        ]),
      )
    }, 250)
  })
})

// Pages of the site start loading while the pointer rests on a link to them: Chrome's speculation rules,
// prefetch only (the page's HTML, not its scripts), «moderate» — after a short hover or on press. The
// answer then comes from memory instead of ~230 ms of the server. The site's pages are no-store, and
// Chrome prefetches them all the same.
// Only the site's sections and titles: never the account's actions (/logout/, payments), links that open
// a tab, or links the site marks nofollow.
run('prefetch', () => {
  if (!HTMLScriptElement.supports?.('speculationrules')) return
  const sections = ['/', '/films/*', '/series/*', '/cartoons/*', '/animation/*', '/collections/*', '/new/*', '/announce/*', '/page/*', '/continue/*', '/favorites/*']
  const rules = document.createElement('script')
  rules.type = 'speculationrules'
  rules.textContent = JSON.stringify({
    prefetch: [{
      where: {
        and: [
          { href_matches: sections },
          { not: { selector_matches: '[target="_blank"], [rel~="nofollow"], [download]' } },
        ],
      },
      eagerness: 'moderate',
    }],
  })
  document.head.append(rules)
})

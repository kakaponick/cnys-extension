# CNYS

Before changing, testing or releasing anything here, load the `cnys-extension` skill: it holds the traps of the site, the player and the store.

## Rules for new code

- **Optional features.** A feature CNYS adds on top of the site (a transition, a prefetch, autoplay after a switch, a new panel) gets an on/off switch: a named flag at the top of the file that runs it (`const MORPH_ON = true`), checked at the feature's one entry point, so `false` leaves the site's own behaviour. A setting the site already has (its «Настройки сайта и плеера» tab) is followed, not overridden. The reskin's foundation (the shell, the player bar, the room) stays always on.
- **Options in variables.** Every tunable value (duration, delay, timeout, limit, threshold, storage key, selector used twice) lives once, under a name that says what it means: a constant at the top of its file (`CONTINUE_TTL`, `HISTORY_SHELF`) or a custom property in `tokens.css` (`--s-4`). The code reads the name; the number is written in one place.
- **Tests earn their place.** A room test guards one trap, named in its title. A new trap first goes to the test that already reaches its setup and press, as one more assertion; a new test is for a trap no test reaches. A wait on room.js's own clock (ticks, heartbeat, a viewer's return) that would outlast the slowest test runs on a shortened clock through the harness, as the heartbeat test does. A change to a behaviour updates its tests in the same commit: a trap that is gone takes its test along, and two tests left with one setup and press become one. Done when `npm test` is green and no test in its run outlasts the slowest one before the change.

# 40C3 Fahrplan-Swipe

Swipe through the talks of 40C3 like on Tinder. The app learns your interests and builds a schedule from them that shows overlaps and helps you resolve them. Available in German and English, following your browser language. You can switch under "Interests".

**Open the app:** https://slopspear.github.io/fahrplanswipe/

This project was slopped together in 5 hours with Claude Code. All credit due belongs to the actual Fahrplan, the 40c3 styleguide and the Engelsystem. 

Unofficial project, not affiliated with the CCC. Schedule data: [events.ccc.de](https://events.ccc.de/congress/2026/hub/).

## Features
- Rate talks as No, Maybe, Yes or Must-see: swipe, tap or use the arrow keys
- If a new pick overlaps with an earlier one, the app shows them side by side: keep the new one, the old one or both
- Gaps in the schedule are filled with matching talks, with an adjustable threshold
- Switch topics and your own keywords on or off
- Show talks in German, English or both, including those interpreted into your language
- Talks that will not be recorded are marked on cards, in the schedule and when comparing overlaps
- Search by title, person or room
- If a talk you picked moves to another time or room, the app tells you
- Reminders with adjustable lead time while the app is open, otherwise via calendar export
- Angel shifts block their time slots: open the export in the Engelsystem, copy, paste
- Change your mind: talks rated No are listed under "Interests"
- Works offline, in light and dark mode, with keyboard and screen reader

The app fetches the schedule from the CCC the first time you open it, so you need to be online once. If it cannot be updated for more than three hours, "My schedule" says so.

**Install:** On Android/Chrome use "Install app", on iPhone/Safari use "Share" > "Add to Home Screen".

**Privacy:** On the website, ratings stay in your browser. The app only contacts its own web host and the CCC schedule API: when you first open it and then about every two hours until the congress ends. After an error it retries sooner, with growing pauses. Both see your IP address. The web host for addresses on github.io is GitHub, see the [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). The same files can also run inside a host page that offers a database, such as a Claude artifact. There, ratings and switches are stored in that database under your account to sync your devices. Pasted angel shifts always stay on your device.

## Development
HTML, CSS and JavaScript without a build step. Translations use [i18next](https://www.i18next.com/), bundled in `site/`.

| File | Contents |
| --- | --- |
| `site/index.html`, `site/style.css` | Page skeleton, design |
| `site/app.js` | Views, events, color scheme, start |
| `site/swipe.js`, `site/plan.js`, `site/compare.js`, `site/interests.js` | One file per view: cards, schedule, overlaps, interests |
| `site/ui.js` | Shared parts: escaping, announcements, messages, dialog |
| `site/state.js` | Ratings and switches, saving, sync |
| `site/schedule.js` | Loads and refreshes the schedule |
| `site/logic.js` | Learning, planning, calendar export (no DOM) |
| `site/build.js` | Reads the CCC schedule, assigns topics and keywords |
| `site/i18n.js`, `site/locales/` | Translations |
| `site/sw.js` | Offline support |
| `test.js`, `tests/` | Tests without and with a browser |

The scripts are classic scripts that share one global scope and load in the order given in `index.html`. New files also go into the list in `site/sw.js`. Comments are in German. Format with [Prettier](https://prettier.io/) (settings in `package.json`).

```sh
npm start              # http://localhost:8123
npm test               # logic, translations
npm ci && npx playwright install chromium
npm run test:browser   # interaction and accessibility, while npm start is running
```

Add a language, for example French:

1. Copy `site/locales/en.json` to `site/locales/fr.json` and translate the values. Set `locale` (`fr-FR`), it controls dates and times. Keep the keys and everything in `{{…}}`.
2. For texts with a count, provide every plural form the language needs (`_one`, `_many`, `_other` …).
3. Add `"fr": "Français"` to `site/locales/index.json`.

No code changes needed. `npm test` reports missing keys, placeholders, plural forms and keywords. In the app, missing texts fall back to English.

The schedule belongs to the CCC and the speakers and is not part of this repository. The tests invent one, see `tests/lib/schedule.js`. To test with the real one:

```sh
curl -o schedule.json https://api.events.ccc.de/congress/2026/schedule.json
SCHEDULE=schedule.json npm test
```

Inside a host page the app cannot reach the CCC. There it expects the schedule as `talks.json` next to `index.html`: `node site/build.js schedule.json talks.json`.

Every push and pull request runs all tests in Chromium and the basic ones (`tests/grundablauf.js`) in Firefox and WebKit. Pushes to `main` that pass are deployed from `site/` via GitHub Pages, once Pages is enabled with "GitHub Actions" as its source. In the process, `release.sh` sets the version of the offline cache and builds a ZIP file for other web hosts.

To take back a broken release, run `git revert <commit>` and push. Open apps look for a new version every two hours and switch to it as soon as they are in the background.

## Licenses
Code: [MIT + No Capture (MITNC-1.1)](LICENSE) from [the-shop/mitnc](https://github.com/the-shop/mitnc). Source-available, not OSI open source: MIT-style rights for everyone except the excluded parties defined in the license. "NC" does not mean non-commercial. The schedule, which the app loads from the CCC, is not covered, see `site/NOTICE.txt`. Fonts: Jersey 10 (SIL OFL) and Hack (MIT, Bitstream Vera), see `site/font-lizenzen.txt`. i18next (MIT), see `site/i18next-license.txt`. Design based on the [40C3 style guide](https://events.ccc.de/congress/2026/infos/styleguide/) (CC0).

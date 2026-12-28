// Sprachen: Auswahl, Vollständigkeit, eine dritte Sprache nur über Dateien
const {KEY, check, checkAxe, focused, goTo, isSingle, openApp, openTab, readVotes} = require('./lib/browser');
const {run, screenshot, stored, talks} = require('./lib/browser');
const english = require('../site/locales/en.json');

const candidates = talks.filter(talk => talk.track && talk.min >= 30 && talk.min <= 60 && isSingle(talk));
const isParallel = (a, b) => a !== b && a.ts === b.ts && a.room !== b.room;
const chosen = candidates.find(a => candidates.some(b => isParallel(a, b)));
const parallel = candidates.find(talk => isParallel(talk, chosen));
// Von allem etwas: Vielleicht, Überschneidung, Nein, ganztägig, gestrichen, Erinnerung
const allKinds = Object.assign(
  {},
  ...candidates.filter((_, i) => i % 9 === 4).map(talk => stored(talk, 0.5)),
  stored(chosen, 1),
  stored(parallel, 2, 2),
  stored(candidates.at(-1), -1),
  stored(
    talks.find(talk => talk.min > 240),
    1,
  ),
  {'#lead': [10, 1], 'Gestrichener Vortrag': [1, 1, 'weg']},
);
const open = (locale, options = {}) => openApp({locale, votes: allKinds, reducedMotion: 'reduce', ...options});
const respondWith = (pattern, response) => context => context.route(pattern, route => route.fulfill(response));
const pageLanguage = page => page.evaluate(() => document.documentElement.lang);

async function browserLanguage() {
  const cases = [
    ['de-AT', 'de', 'Ja'],
    ['de', 'de', 'Ja'],
    ['en-US', 'en', 'Yes'],
    ['fr-FR', 'en', 'Yes'],
  ];
  for (const [locale, expected, yes] of cases) {
    const page = await open(locale);
    const button = (await page.textContent('[data-swipe="1"]')).trim();
    check(`Browser ${locale} zeigt ${expected}`, (await pageLanguage(page)) === expected && button === yes);
  }
}

async function switchLanguage() {
  const page = await open('de-DE', {hash: '#interessen'});
  const second = await openTab(page.context(), '#plan');
  await page.locator('.switch').first().click();
  await page.focus('#lang');
  await page.selectOption('#lang', 'en');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  await page.waitForTimeout(150);
  const heading = await page.textContent('#interessen h1');
  check('Umschalten ohne Neuladen', heading === 'Your interests' && (await page.title()).startsWith('Interests'));
  check('Fokus bleibt auf der Auswahl', (await focused(page)).id === 'lang');
  check('Zweiter Tab folgt', (await second.textContent('#plan h1')) === 'My schedule');
  const votes = await readVotes(page);
  const hasGermanKey = Object.keys(votes).some(key => key.startsWith('#T:'));
  check('Schalter behält seinen deutschen Schlüssel', hasGermanKey && votes[chosen.t][0] === 1);
  check('Sprache nicht in den übertragbaren Daten', !JSON.stringify(votes).includes('sprache'));

  const addKeyword = async word => {
    await page.fill('#word', word);
    await page.click('#addKeyword [value="1"]');
  };
  await addKeyword('cycling');
  const isKnown = (await readVotes(page))['#K:Fahrrad']?.[0] === 1;
  const chip = await page.locator('[data-key="K:Fahrrad"]').first().textContent();
  check('Englisches Stichwort trifft das deutsche Schlagwort', isKnown && chip === 'Cycling');
  for (const word of ['constructor', 'node.js', '{{n}} $t(nav.plan) <img src=x onerror=window.X=1>']) {
    await addKeyword(word);
    const own = await page.textContent('#addKeyword + ul');
    check('Freies Stichwort bleibt wörtlich: ' + word, own.includes(word.slice(0, 40)));
  }
  check('Schadcode bleibt Text', !(await page.evaluate(() => window.X)));
  await page.reload();
  await page.waitForSelector('#interessen h1:not(:empty)');
  check('Wahl bleibt nach Neustart', (await pageLanguage(page)) === 'en');
}

async function brokenInput() {
  const title = '{{title}} $t(nav.plan) <b>';
  const schedule = talks.map(talk => (talk === chosen ? {...talk, t: title} : talk));
  let page = await open('en-GB', {schedule});
  await goTo(page, 'plan');
  const label = await page.locator('[data-compare]').getAttribute('aria-label');
  check('Platzhalter in Titeln bleiben wörtlich', label.includes(title), label);

  page = await open('de-DE', {prepare: respondWith('**/locales/de.json', {status: 500})});
  check('Sprachdatei fehlt: Hinweis statt leerer Seite', await page.isVisible('#deck [role=alert]'));
}

// Jeder Text ist mit ¤ markiert, so fällt fest eingebauter Text auf
const mark = texts =>
  Object.fromEntries(
    Object.entries(texts).map(([key, value]) => {
      if (key === 'locale') return [key, 'fr-FR'];
      return [key, typeof value === 'string' ? `¤${value}¤` : mark(value)];
    }),
  );
const scheduleTexts = new Set(
  talks
    .flatMap(talk => [talk.t, talk.s, talk.d, talk.room, talk.track, ...talk.who, ...talk.kw])
    .concat('Gestrichener Vortrag')
    .filter(Boolean)
    .map(text => text.trim()),
);
const isFromSchedule = text =>
  scheduleTexts.has(text.replace(/^, |,$/g, '')) || [...scheduleTexts].some(known => known.includes(text));

async function builtInTexts(page) {
  const found = await page.evaluate(() => {
    const ignored =
      'script, style, noscript, [hidden], #lang, [id^=day], .card header b, time, .time, .desc, .who, ' +
      '.text div, [lang=en]';
    const containers = 'section, main, body, .rows, dialog, article';
    const texts = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.data.trim();
      const element = walker.currentNode.parentElement;
      if (!/\p{L}{2}/u.test(text) || element.closest(ignored)) continue;
      const parent = element.parentElement;
      const marked = element.textContent.includes('¤');
      const markedAround = !parent.matches(containers) && parent.textContent.trim().startsWith('¤');
      if (!marked && !markedAround) texts.push(text);
    }
    for (const name of ['aria-label', 'placeholder', 'aria-valuetext']) {
      for (const element of document.querySelectorAll(`[${name}]`)) {
        const text = element.getAttribute(name);
        if (!element.closest('[hidden]') && !text.includes('¤')) texts.push(`${name}: ${text}`);
      }
    }
    return texts;
  });
  return found.filter(text => !isFromSchedule(text));
}

async function thirdLanguage() {
  const french = {ui: mark(english.ui), tags: mark(english.tags)};
  delete french.ui.taste.pull; // fehlt und kommt deshalb aus dem Englischen
  const page = await open('fr-CA', {
    async prepare(context) {
      const json = {de: 'Deutsch', en: 'English', fr: 'Français'};
      await respondWith('**/locales/index.json', {json})(context);
      await respondWith('**/locales/fr.json', {json: french})(context);
    },
  });
  check('Dritte Sprache nur über Dateien', (await pageLanguage(page)) === 'fr');
  const checkTexts = async view => {
    const texts = await builtInTexts(page);
    check('Kein fest eingebauter Text: ' + view, !texts.length, texts.slice(0, 4).join(' | '));
  };

  await checkTexts('Swipen');
  await page.click('[data-swipe="1"]');
  await page.waitForTimeout(400);
  if (await page.evaluate(() => document.querySelector('#dialog').open)) {
    await checkTexts('Gegenüberstellung');
    await page.keyboard.press('Escape');
  }

  await goTo(page, 'plan');
  await page.click('#settings summary');
  await page.click('#engel summary');
  await page.click('#engelPaste');
  await page.waitForTimeout(100);
  await checkTexts('Plan mit Meldung');
  const [start, stop] = [chosen.ts, chosen.ts + 3600].map(ts => new Date(ts * 1000));
  const shift = {SID: 1, start_date: start, end_date: stop, Name: chosen.room};
  await page.fill('#engelInput', JSON.stringify([shift]));
  await page.waitForTimeout(100);
  await checkTexts('Plan mit Schicht');
  await page.click('#toastOk');
  await page.click('[data-compare]');
  await checkTexts('Vergleich');
  await page.keyboard.press('Escape');
  await page.locator('.title[data-open]').first().click();
  await checkTexts('Dialog');
  await page.keyboard.press('Escape');

  await goTo(page, 'interessen');
  await page.click('#rejected summary');
  await page.waitForTimeout(50);
  const texts = await builtInTexts(page);
  const onlyMissing = texts.length === 1 && texts[0] === english.ui.taste.pull;
  check('Interessen: nur der fehlende Schlüssel kommt aus dem Englischen', onlyMissing, texts.join(' | '));
  const dates = [await page.textContent('#rejected .sr'), await page.textContent('#day0')];
  check(
    'Datum in der dritten Sprache',
    dates.every(date => /décembre/.test(date)),
  );
}

async function englishLayout(width, colorScheme) {
  const page = await open('en-GB', {viewport: {width, height: 760}, colorScheme});
  const checkView = async name => {
    const overflows = await page.evaluate(() => {
      const elements = [...document.querySelectorAll('main, button, a, select, .day')];
      return [
        document.documentElement.scrollWidth - innerWidth,
        ...elements
          .filter(element => element.offsetWidth && !element.closest('[hidden]'))
          .map(element => element.scrollWidth - element.clientWidth),
      ];
    });
    check(`Kein Überlauf ${width} ${name}`, Math.max(...overflows) <= 1, Math.max(...overflows));
    await checkAxe(page, `${width} ${name}`);
    await screenshot(page, `en-${width}-${name}`);
  };
  const isOneLine = await page.evaluate(() =>
    [...document.querySelectorAll('#bar a, #bar button')].every(element => element.offsetHeight < 62),
  );
  check('Leiste einzeilig ' + width, isOneLine);

  await checkView('swipe');
  await goTo(page, 'plan');
  await page.click('#engel summary');
  await page.click('#settings summary');
  await checkView('plan');
  await page.click('[data-compare]');
  await checkView('duel');
  await page.keyboard.press('Escape');
  await goTo(page, 'interessen');
  await checkView('taste');
}

run({
  Browsersprache: browserLanguage,
  Umschalten: switchLanguage,
  'Kaputte Eingaben': brokenInput,
  'Dritte Sprache': thirdLanguage,
  'Englische Darstellung': () =>
    Promise.all([
      englishLayout(320, 'dark'),
      englishLayout(360, 'light'),
      englishLayout(390, 'dark'),
      englishLayout(768, 'light'),
      englishLayout(1280, 'dark'),
    ]),
});

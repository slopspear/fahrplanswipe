// Mein Fahrplan: Aufbau, Suche, verlegte Vorträge, „Läuft gerade“, leerer Plan
const {START, check, checkAxe, end, focused, goTo, isSingle, openApp} = require('./lib/browser');
const {readVotes, run, screenshot, storeSchedule, stored, talks} = require('./lib/browser');

const short = talks.filter(talk => talk.track && isSingle(talk) && talk.min < 90);
const allNo = Object.assign({}, ...talks.map(talk => stored(talk, -1)));
const reload = async page => {
  await page.reload();
  await page.waitForSelector('#plan h1:not(:empty)');
  await page.waitForTimeout(200);
};

const LAYOUTS = [
  [320, 'dark'],
  [390, 'light'],
  [1000, 'dark'],
];
const crossesMidnight = talk => {
  const day = ts => new Date(ts * 1000).toLocaleDateString('de-DE', {timeZone: 'Europe/Berlin'});
  return day(talk.ts) !== day(end(talk));
};
async function leftoverTalks(width, colorScheme) {
  const votes = talks
    .filter(talk => talk.track)
    .map((talk, i) => stored(talk, i % 9 || crossesMidnight(talk) ? 0.5 : 1));
  const page = await openApp({
    votes: Object.assign({}, ...votes),
    hash: '#plan',
    viewport: {width, height: 800},
    colorScheme,
  });
  const dated = await page.locator('ul.rows .row').evaluateAll(rows =>
    rows.map(row => {
      const time = row.querySelector('.time');
      const day = row.querySelector('.day');
      const start = new Date(row.querySelector('time').dateTime);
      const format = options => start.toLocaleDateString('de-DE', {timeZone: 'Europe/Berlin', ...options});
      const short = `${format({weekday: 'short'}).slice(0, 2)} ${format({day: 'numeric'}).match(/\d+/)}.`;
      const hasLongDay = time.textContent.includes(format({weekday: 'long'}));
      return day?.textContent === short && hasLongDay && day.offsetWidth <= time.clientWidth;
    }),
  );
  const datedInPlan = await page.locator('ol.rows .day').count();
  check(`${width} Vorträge ohne Platz`, dated.length > 5 && dated.every(Boolean) && !datedInPlan, dated.length);
  await page.evaluate(() => document.querySelector('ul.rows').previousElementSibling.scrollIntoView());
  await screenshot(page, 'plan-' + width);
}

async function layout() {
  for (const [width, colorScheme] of LAYOUTS) {
    const page = await openApp({
      votes: stored(short[40], 1),
      hash: '#plan',
      viewport: {width, height: 780},
      colorScheme,
    });
    const top = await page.locator('#day0').evaluate(element => element.getBoundingClientRect().top);
    check(`${width} Der erste Tag steht auf dem ersten Bildschirm`, top < 640, Math.round(top));
    await screenshot(page, 'oben-' + width);
    await page.click('#toTools');
    const heading = await focused(page);
    check(`${width} Sprung zu Kalender und Einstellungen`, heading.id === 'tools' && (await page.isVisible('#ics')));
    await screenshot(page, 'unten-' + width);
  }
}

async function search() {
  const wanted = short.find(
    talk => talk.who.length && talk.lang === 'en' && !talk.langs.includes('de') && !talk.into.length,
  );
  const page = await openApp({votes: {'#lang': [1, 1]}, hash: '#plan'});
  await page.fill('#search', wanted.t.slice(0, 1));
  check('Ein Zeichen sucht noch nicht', !(await page.locator('#hitCount').count()));
  await page.focus('#search');
  await page.fill('#search', `${wanted.who[0]} ${wanted.t}`.toUpperCase());
  const row = page.locator(`#planBody [data-open="${wanted.id}"]`);
  check('Findet Person und Titel, auch in anderer Sprache', (await row.count()) === 1);
  check('Fokus bleibt im Feld', (await focused(page)).id === 'search');
  await page.context().clock.runFor(1000);
  check('Trefferzahl angesagt', /^\d+ Treffer/.test(await page.textContent('#say')), await page.textContent('#say'));

  await page.click(`#planBody [data-set="1"][data-id="${wanted.id}"]`);
  await page.waitForTimeout(150);
  check('Aus der Suche gewählt', (await readVotes(page))[wanted.t][0] === 1 && (await row.count()) === 1);
  await page.fill('#search', 'gibtesnichtxyz');
  check('Ohne Treffer', (await page.textContent('#hitCount')) === '0 Treffer');
  await page.fill('#search', 'er');
  check('Höchstens 20 Treffer', (await page.locator('#planBody .row').count()) === 20);
  await page.fill('#search', '');
  check('Leeres Feld zeigt wieder den Plan', (await row.count()) === 1 && (await page.locator('#day0').count()) === 1);
}

// Der mitgelieferte Fahrplan ändert sich zwischen zwei Besuchen
async function movedTalks() {
  const [first, second, unrated] = short.slice(20);
  const page = await openApp({
    votes: {...stored(first, 1), ...stored(second, 2)},
    hash: '#plan',
  });
  check(
    'Unverändert: keine Meldung',
    !(await page.isVisible('#toast')) && !(await page.textContent('#plan')).includes('Verlegt'),
  );

  const change = {
    [first.id]: {ts: first.ts + 1800},
    [second.id]: {room: 'Neuer Raum'},
    [unrated.id]: {room: 'Anderswo'},
  };
  const schedule = talks.map(talk => ({...talk, ...change[talk.id]}));
  await storeSchedule(page, JSON.stringify(schedule));
  await reload(page);
  const message = await page.textContent('#toast p');
  check('Meldung nennt beide', message.includes(first.t) && message.includes('Neuer Raum'), message);
  check('Nicht Gewähltes bleibt still', !message.includes(unrated.t));
  const rowOf = talk => page.locator('.row', {has: page.locator(`[data-open="${talk.id}"]`)});
  check('Zeile nennt den alten Raum', (await rowOf(second).textContent()).includes(`, ${second.room}.`));
  await screenshot(page, 'verlegt');
  await page.click('#toastOk');
  await reload(page);
  check('Meldung nur einmal', !(await page.isVisible('#toast')));
  check('Hinweis in der Zeile bleibt', (await rowOf(first).textContent()).includes('Verlegt, vorher'));
}

async function runningNow() {
  const [chosen] = talks.filter(talk => isSingle(talk) && talk.min >= 30 && talk.min < 90 && talk.ts > START + 7200);
  const page = await openApp({votes: stored(chosen, 1), hash: '#plan'});
  const tag = page.locator('.row', {has: page.locator(`[data-open="${chosen.id}"]`)}).locator('.soon');
  const tick = async ts => {
    await page.context().clock.fastForward((ts - (await page.evaluate(() => Date.now() / 1000))) * 1000);
    await page.context().clock.runFor(20000);
    await page.waitForTimeout(100);
  };
  check('Lange vorher ohne Hinweis', await tag.isHidden());
  await tick(chosen.ts - 21 * 60);
  check('Kurz vorher', /^In 2[01] min$/.test(await tag.textContent()), await tag.textContent());
  await tick(chosen.ts + 60);
  check('Läuft gerade', (await tag.textContent()) === 'Läuft gerade' && (await tag.isVisible()));
  await screenshot(page, 'laeuft');
  await tick(end(chosen) + 60);
  check('Danach weg', !(await tag.count()));
}

async function emptyPlan() {
  let page = await openApp({votes: {'#hurdle': [95, 1]}, hash: '#plan'});
  await page.click('#only');
  check('Ohne Bewertungen', (await page.textContent('#planBody')).includes('Dein Plan entsteht'));
  page = await openApp({votes: allNo, hash: '#plan'});
  check('Alles bewertet', (await page.textContent('#planBody')).includes('steht nichts mehr'));
  await goTo(page, 'swipen');
  check('Karte leer', (await page.textContent('#deck')).includes('keine weiteren Vorträge für dich'));
}

// Auf der Karte, im Plan und in der Gegenüberstellung
async function notRecorded() {
  const tagged = short.filter(talk => talk.norec);
  const pairs = tagged.flatMap(a => short.filter(b => !b.norec && b.ts === a.ts).map(b => [a, b]));
  const [live, recorded] = pairs[0];
  for (const colorScheme of ['dark', 'light']) {
    const page = await openApp({votes: {...stored(live, 1), ...stored(recorded, 1)}, hash: '#plan', colorScheme});
    const rowOf = talk => page.locator('.row', {has: page.locator(`[data-open="${talk.id}"]`)});
    check('Zeile markiert', (await rowOf(live).locator('.norec').textContent()) === 'Nicht aufgezeichnet');
    check('Aufgezeichnetes ohne Markierung', !(await rowOf(recorded).locator('.norec').count()));
    await rowOf(live).scrollIntoViewIfNeeded();
    await screenshot(page, 'norec-plan-' + colorScheme);
    await page
      .locator('.clash', {has: rowOf(live)})
      .locator('[data-compare]')
      .click();
    check('Gegenüberstellung: eine Seite markiert', (await page.locator('.duel .norec').count()) === 1);
    await checkAxe(page, 'Gegenüberstellung ' + colorScheme);
    await screenshot(page, 'norec-vergleich-' + colorScheme);
    await page.keyboard.press('Escape');
    await page.click(`[data-open="${live.id}"]`);
    check('Karte markiert', await page.isVisible('#dialog header .norec'));
    await checkAxe(page, 'Karte ' + colorScheme);
    await screenshot(page, 'norec-karte-' + colorScheme);
  }
}

run({
  'Ohne Aufzeichnung': notRecorded,
  Aufbau: layout,
  Suche: search,
  Verlegt: movedTalks,
  'Läuft gerade': runningNow,
  'Leerer Plan': emptyPlan,
  async 'Ohne Platz'() {
    for (const [width, colorScheme] of LAYOUTS) await leftoverTalks(width, colorScheme);
  },
});

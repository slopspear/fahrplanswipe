// Die wichtigsten Wege vom ersten Besuch an, in Chromium, Firefox und WebKit
const {apiSchedule, check, end, focused, goTo, isSingle, openApp, readVotes, run, talks} = require('./lib/browser');

const cardTitle = page => page.textContent('#deck h2');
const ratingOf = async (page, title) => (await readVotes(page))[title]?.[0];

async function swipe(page) {
  check('Fahrplan geladen, Karte da', !!(await cardTitle(page)));
  await page.waitForSelector('#ask');
  await page.click('[data-lang="3"]');
  for (const [key, value] of Object.entries({ArrowRight: 1, ArrowLeft: -1, ArrowDown: 0.5, ArrowUp: 2})) {
    const title = await cardTitle(page);
    await page.keyboard.press(key);
    await page.waitForTimeout(350);
    check('Taste ' + key, (await ratingOf(page, title)) === value);
    await page.keyboard.press('Escape'); // mögliche Gegenüberstellung schließen
  }

  const title = await cardTitle(page);
  const box = await page.locator('#deck header').boundingBox();
  await page.mouse.move(box.x + 60, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 220, box.y + 22, {steps: 6});
  await page.mouse.up();
  await page.waitForTimeout(350);
  check('Ziehen nach rechts heißt Ja', (await ratingOf(page, title)) === 1);
  await page.keyboard.press('Escape');
  await page.click('#undo');
  check('Zurück', (await cardTitle(page)) === title && !(await ratingOf(page, title)));
}

async function planAndSearch(page) {
  const chosen = talks.filter(talk => isSingle(talk) && talk.min >= 30 && talk.min <= 60)[200];
  const other = talks.find(
    talk =>
      talk !== chosen && isSingle(talk) && talk.room !== chosen.room && talk.ts < end(chosen) && end(talk) > chosen.ts,
  );
  await goTo(page, 'plan');
  check('Plan hat Einträge', (await page.locator('#planBody .row').count()) > 3);
  for (const talk of [chosen, other]) {
    await page.fill('#search', talk.t);
    await page.click(`#planBody [data-open="${talk.id}"]`);
    await page.click('#dialog [data-set="1"]');
    await page.waitForTimeout(100);
  }
  const text = await page.textContent('#dialog');
  check('Überschneidung wird gegenübergestellt', text.includes(chosen.t) && text.includes(other.t));
  await page.click('[data-keep="both"]');
  await page.fill('#search', '');
  check('Gemeinsamer Kasten im Plan', (await page.locator('.clash', {hasText: other.t}).count()) === 1);
  const isWide = await page.evaluate(() => {
    const main = document.querySelector('main');
    return main.scrollWidth > main.clientWidth;
  });
  check('Kein Überlauf', !isWide);
}

async function interests(page) {
  await goTo(page, 'interessen');
  await page.fill('#word', 'Fahrrad');
  await page.click('#addKeyword [value="1"]'); // Enter schließt in WebKit erst die Vorschlagsliste
  await page.waitForTimeout(150);
  check('Stichwort eingeschaltet', (await ratingOf(page, '#K:Fahrrad')) === 1);
  check('Fokus bleibt im Feld', (await focused(page)).id === 'word', (await focused(page)).tag);
  await page.selectOption('#lang', 'en');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  check('Auf Englisch umgeschaltet', (await page.textContent('#interessen h1')) === 'Your interests');

  const before = JSON.stringify(await readVotes(page));
  await page.reload();
  await page.waitForSelector('#interessen h1');
  check('Bewertungen überstehen den Neustart', JSON.stringify(await readVotes(page)) === before);
}

run({
  async Grundablauf() {
    const page = await openApp({schedule: null, votes: {'#lang': [0, 1]}, respond: () => apiSchedule()});
    await swipe(page);
    await planAndSearch(page);
    await interests(page);
  },
});

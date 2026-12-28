// Hinweis auf die neue Adresse: erscheint einmal, kopiert die Daten, ist in den Einstellungen wieder zu öffnen
const {
  check,
  checkAxe,
  focused,
  goTo,
  isSingle,
  openApp,
  openTab,
  readVotes,
  run,
  screenshot,
  stored,
  talks,
} = require('./lib/browser');

const NEW_ADDRESS = 'https://slopspear.github.io/fahrplanswipe/';
const votes = stored(talks.find(isSingle), 2);
const fresh = {'-umzug': ''};
const isShown = page => page.isVisible('#moveNotice');
const permissions = ['clipboard-read', 'clipboard-write'];

async function onceAndCopy() {
  const page = await openApp({votes, storage: fresh, permissions});
  check('Hinweis erscheint', await isShown(page));
  check('Fokus auf der Überschrift', (await focused(page)).id === 'dialogTitle');
  check('Link führt zur neuen Adresse', (await page.getAttribute('#moveNotice a', 'href')) === NEW_ADDRESS);
  await checkAxe(page, 'Umzug');
  await page.click('#moveCopy');
  await page.waitForSelector('#dialog #toast:not([hidden])');
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  check('Alle Daten kopiert', JSON.stringify(copied) === JSON.stringify(await readVotes(page)));
  await page.click('#moveNotice [data-close]');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(350);
  check('App bleibt benutzbar', Object.keys(await readVotes(page)).length > Object.keys(copied).length);
  await page.reload();
  await page.waitForSelector('#deck .card');
  await page.waitForTimeout(300);
  check('Kein zweites Mal', !(await isShown(page)));

  // Andere Adresse, leerer Speicher: Die kopierten Daten kommen an
  const other = await openApp({votes: {}, hash: '#interessen'});
  await other.fill('#data', JSON.stringify(copied));
  await other.click('#paste');
  const [title] = Object.keys(votes);
  check('Daten lassen sich einfügen', (await readVotes(other))[title][0] === 2);
}

async function fromSettings() {
  const page = await openApp({votes, hash: '#plan'});
  check('Schon gesehen: kein Hinweis', !(await isShown(page)));
  await page.click('#settings summary');
  await page.click('#moveOpen');
  check('Knopf öffnet den Hinweis', await isShown(page));
  await page.keyboard.press('Escape');
  check('Fokus zurück auf dem Knopf', (await focused(page)).id === 'moveOpen');
}

async function afterLanguageQuestion() {
  const page = await openApp({votes: {'#lang': [0, 1]}, storage: fresh});
  check('Erst die Frage nach der Sprache', (await page.isVisible('#ask')) && !(await isShown(page)));
  await page.click('[data-lang="3"]');
  await page.waitForSelector('#moveNotice');
  await page.click('#moveNotice [data-close]');
  await page.waitForTimeout(100);
  check('Danach der Hinweis, dann Ruhe', !(await page.evaluate(() => document.getElementById('dialog').open)));
}

async function clipboardBlocked() {
  const init = () => (navigator.clipboard.writeText = () => Promise.reject(new Error('gesperrt')));
  const page = await openApp({votes, storage: fresh, init});
  await page.click('#moveCopy');
  await page.waitForSelector('#moveData');
  const selected = await page.evaluate(() => {
    const field = document.getElementById('moveData');
    return field.value.slice(field.selectionStart, field.selectionEnd);
  });
  check('Zwischenablage gesperrt: Text markiert', selected === JSON.stringify(await readVotes(page)));
}

async function layout() {
  const sizes = [
    [320, 568],
    [360, 740],
    [390, 780],
    [768, 1024],
    [1280, 800],
    [740, 360],
  ];
  for (const [width, height] of sizes) {
    for (const [locale, colorScheme] of [
      ['de-DE', 'dark'],
      ['en-GB', 'light'],
    ]) {
      const page = await openApp({storage: fresh, viewport: {width, height}, locale, colorScheme});
      const problems = await page.evaluate(() => {
        const card = document.getElementById('moveNotice');
        const box = card.getBoundingClientRect();
        const cut = [...card.querySelectorAll('button, .btn')].filter(button => {
          button.scrollIntoView({block: 'nearest'});
          const {left, right, top, bottom} = button.getBoundingClientRect();
          return left < box.left || right > box.right || top < 0 || bottom > innerHeight;
        });
        return [...cut.map(button => button.textContent), card.scrollWidth > card.clientWidth && 'Überlauf'].filter(
          Boolean,
        );
      });
      check(`Darstellung ${width}×${height} ${locale}`, !problems.length, problems.join());
      await screenshot(page, `umzug-${width}-${locale}`);
      if (width === 390) await checkAxe(page, `Umzug ${colorScheme}`);
      await page.context().close();
    }
  }
}

run({
  'Einmal und kopieren': onceAndCopy,
  'Aus den Einstellungen': fromSettings,
  'Nach der Sprachfrage': afterLanguageQuestion,
  'Zwischenablage gesperrt': clipboardBlocked,
  Darstellung: layout,
});

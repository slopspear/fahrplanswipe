// Überschneidungen: Warnung nach dem Swipe, Gegenüberstellung, gemeinsamer Kasten
const {check, checkAxe, focused, isSingle, openApp, readVotes, run, screenshot, talks} = require('./lib/browser');

const candidates = talks.filter(talk => talk.track && talk.min >= 30 && talk.min <= 60 && isSingle(talk));
const isParallel = (a, b) => a !== b && a.ts === b.ts && a.room !== b.room;
const earlier = candidates.find(a => candidates.some(b => isParallel(a, b)));
const newer = candidates.find(talk => isParallel(talk, earlier));
const unrelated = candidates.find(talk => talk.ts > earlier.ts + 86400);

// Alles außer den offenen Vorträgen ist bewertet, damit genau der gewünschte auf der Karte liegt
function openWith(open, chosen, options = {}) {
  const votes = {};
  for (const talk of talks) {
    if (open.includes(talk)) continue;
    votes[talk.t] = [chosen.includes(talk) ? 1 : -1, chosen.indexOf(talk) + 2, talk.id];
  }
  return openApp({votes, reducedMotion: 'reduce', ...options});
}
async function press(page, key = 'ArrowRight') {
  await page.keyboard.press(key);
  await page.clock.runFor(300);
  await page.waitForTimeout(50);
}
const rating = async (page, talk) => (await readVotes(page))[talk.t]?.[0];
const isDialogOpen = page => page.evaluate(() => document.querySelector('#dialog').open);
const boxCount = page => page.locator('.clash').count();
const focusText = async page => {
  const {tag, label} = await focused(page);
  return `${tag} ${label}`;
};

async function noWarning() {
  let page = await openWith([unrelated], [earlier]);
  await press(page);
  check('Ohne Überschneidung keine Warnung', !(await isDialogOpen(page)) && (await rating(page, unrelated)) === 1);
  page = await openWith([newer], [earlier]);
  await press(page, 'ArrowLeft');
  check('Nein warnt nicht', !(await isDialogOpen(page)));
  page = await openWith([newer], [earlier]);
  await press(page, 'ArrowDown');
  check('Vielleicht warnt nicht', !(await isDialogOpen(page)));
}

async function decide(keep, expected) {
  const page = await openWith([newer], [earlier]);
  await press(page);
  const text = await page.textContent('#dialog');
  const showsBoth = text.includes(newer.t) && text.includes(earlier.t) && text.includes('gleichzeitig');
  check('Swipe warnt, beide Seiten sichtbar', (await isDialogOpen(page)) && showsBoth, await focusText(page));
  await press(page, 'ArrowLeft');
  check('Pfeiltaste ändert dahinter nichts', await isDialogOpen(page));

  await page.click(`[data-keep=${keep}]`);
  await page.waitForTimeout(80);
  const ratings = [await rating(page, newer), await rating(page, earlier)];
  const settled = ratings.join() === expected.join() && !(await isDialogOpen(page));
  check(keep + ' behalten', settled, await page.textContent('#toast p'));
  check('Fokus nicht verloren', !(await focusText(page)).startsWith('BODY'), await focusText(page));
  await page.click('a[href="#plan"]');
  await page.waitForSelector('#plan:not([hidden]) .row');
  check('Kasten nur bei beiden', (await boxCount(page)) === (keep === 'both' ? 1 : 0));

  if (keep === 'both') return;
  await page.evaluate(() => (location.hash = ''));
  await page.click('#undo');
  const undone = !(await rating(page, newer)) && (await rating(page, earlier)) === 1;
  check('Zurück nimmt Swipe und Entscheidung zurück', undone);
}

async function escapeAndShift() {
  let page = await openWith([newer], [earlier]);
  await press(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(80);
  const both = (await rating(page, newer)) === 1 && (await rating(page, earlier)) === 1;
  check('Escape behält beide', both, await focusText(page));

  const shift = {id: 'engel-1', t: 'Bar', room: 'Foyer', ts: newer.ts, min: 60, url: '', shift: true};
  page = await openWith([newer], [], {storage: {'-engel': JSON.stringify({at: 5, list: [shift]})}});
  await press(page);
  const onlyOld = !(await page.locator('[data-keep=new]').count());
  check('Warnung bei Engelschicht', (await isDialogOpen(page)) && onlyOld, await page.textContent('[data-keep=old]'));
  await page.click('[data-keep=old]');
  check('Schicht geht vor', (await rating(page, newer)) === 0.5);
}

async function checkLayout(page, name) {
  await checkAxe(page, name);
  const overflows = await page.evaluate(() => [
    document.documentElement.scrollWidth - innerWidth,
    ...[...document.querySelectorAll('#dialog, .clash')].map(element => element.scrollWidth - element.clientWidth),
  ]);
  check('Kein Überlauf ' + name, Math.max(...overflows) <= 0, overflows.join());
}
async function layouts() {
  const sizes = [
    [320, 640, 'dark'],
    [390, 780, 'light'],
    [360, 740, 'dark'],
    [768, 1024, 'light'],
    [1280, 800, 'dark'],
    [740, 360, 'light'],
  ];
  for (const [width, height, colorScheme] of sizes) {
    const page = await openWith([newer], [earlier], {viewport: {width, height}, colorScheme});
    await press(page);
    await checkLayout(page, 'Gegenüberstellung ' + width);
    const reachable = await page.evaluate(() =>
      [...document.querySelectorAll('[data-keep]')].every(button => {
        const box = button.getBoundingClientRect();
        const onTop = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        const inside = box.top >= 0 && box.bottom <= innerHeight && box.height >= 24;
        return inside && button.scrollWidth <= button.clientWidth && button.contains(onTop);
      }),
    );
    check('Alle Knöpfe erreichbar ' + width, reachable);
    await screenshot(page, 'k-duell-' + width);

    await page.click('[data-keep=both]');
    await page.click('a[href="#plan"]');
    await page.click('#toastOk');
    await checkLayout(page, 'Kasten ' + width);
    await page.evaluate(() => document.querySelector('.clash').scrollIntoView({block: 'center'}));
    await screenshot(page, 'k-kasten-' + width);
  }
}

async function compareInPlan() {
  const page = await openWith([], [earlier, newer], {hash: '#plan'});
  await page.click('[data-compare]');
  const newSide = await page.textContent('.duel .cols > div');
  check('Vergleichen im Plan: zuletzt Gewähltes ist neu', newSide.includes(newer.t));
  await page.click('[data-keep=old]');
  await page.waitForTimeout(80);
  const focus = await focusText(page);
  check('Im Plan aufgelöst, Fokus auf dem Behaltenen', !(await boxCount(page)) && focus.includes(earlier.t), focus);
  await page.click('#toastUndo');
  check('Rückgängig stellt den Kasten wieder her', (await boxCount(page)) === 1);
}

// A und C überschneiden sich nur mit B. Zuletzt gewählt ist A, das Paar B-C muss trotzdem erreichbar sein
async function compareChain() {
  const [a, b, c] = [0, 45, 90].map((offset, i) => ({
    ...candidates[i],
    id: 'kette-' + 'ABC'[i],
    t: 'Kette ' + 'ABC'[i],
    ts: earlier.ts + offset * 60,
    min: 60,
    room: 'Raum ' + i,
  }));
  const schedule = [...talks.filter(talk => !candidates.slice(0, 3).includes(talk)), a, b, c];
  const page = await openApp({
    votes: Object.fromEntries([b, c, a].map((talk, i) => [talk.t, [1, i + 1, talk.id]])),
    hash: '#plan',
    schedule,
  });
  const seen = new Set();
  for (let i = 0; i < 2; i++) {
    await page.click('.clash [data-compare]');
    seen.add((await page.locator('.duel h3').allTextContents()).sort().join());
    await page.click('[data-keep=both]');
  }
  const expected = ['Kette A,Kette B', 'Kette B,Kette C'];
  check(
    '16 Kette A-B-C: jedes Paar erreichbar',
    [...seen].sort().join('|') === expected.join('|'),
    [...seen].join('|'),
  );
}

run({
  'Keine Warnung': noWarning,
  'Neue behalten': () => decide('new', [1, 0.5]),
  'Alte behalten': () => decide('old', [0.5, 1]),
  'Beide behalten': () => decide('both', [1, 1]),
  'Escape und Schicht': escapeAndShift,
  Darstellung: layouts,
  'Vergleichen im Plan': compareInPlan,
  Kette: compareChain,
});

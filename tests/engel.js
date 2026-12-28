// Engelschichten von Hand einfügen
const {KEY, check, focused, iso, openApp, run, screenshot, stored, talks} = require('./lib/browser');

const chosen = talks.filter(talk => talk.track && talk.min >= 30 && talk.min <= 60)[40];
const shift = (id, ts, hours, title = '') => ({
  id: id + 900,
  SID: id,
  name: 'Bar',
  shifttype_name: 'Bar',
  title,
  Name: 'Foyer',
  link: 'https://engel.example/shifts?shift_id=' + id,
  start: ts,
  end: ts + hours * 3600,
  start_date: iso(ts),
  end_date: iso(ts + hours * 3600),
});
const nextDay = shift(2, chosen.ts + 86400, 3);
const TWO_SHIFTS = JSON.stringify([shift(1, chosen.ts - 1800, 2, '<img src=x onerror=window.X=1> [Tor]'), nextDay]);
const ONE_SHIFT = JSON.stringify([nextDay]);

async function openPlan({saved, ...options} = {}) {
  const page = await openApp({
    votes: stored(chosen, 2),
    storage: saved ? {'-engel': saved} : {},
    hash: '#plan',
    ...options,
  });
  await page.click('#engel summary');
  return page;
}
async function pasteFromClipboard(page, text) {
  await page.evaluate(text => navigator.clipboard.writeText(text), text);
  await page.click('#engelPaste');
  await page.waitForTimeout(200);
}
const isChosenPlanned = page =>
  page.evaluate(
    title => [...document.querySelectorAll('ol.rows .title')].some(element => element.textContent === title),
    chosen.t,
  );
const blockedCount = page => page.locator('ol.rows .tag', {hasText: 'Engelschicht'}).count();
const message = page => page.textContent('#toast p');
const savedShifts = page => page.evaluate(key => localStorage[key + '-engel'], KEY);
const showShifts = page => page.evaluate(() => document.querySelector('#engel').scrollIntoView());

async function fromClipboard() {
  const page = await openPlan({permissions: ['clipboard-read', 'clipboard-write']});
  check('Vorher im Plan', await isChosenPlanned(page));
  check('Feld zunächst verborgen', await page.isHidden('#engelInput'));
  const exportUrl = await page.getAttribute('#engelOpen', 'href');
  check('Schritt 1 führt zum Export', exportUrl === 'https://engel.events.ccc.de/shifts-json-export');
  await showShifts(page);
  await screenshot(page, 'engel1');

  await pasteFromClipboard(page, TWO_SHIFTS);
  const boxes = page.locator('.clash', {hasText: 'Engelschicht'});
  const isBlocked = (await blockedCount(page)) === 2 && (await boxes.count()) === 1;
  check('Ein Tipp fügt ein und blockt', isBlocked, await message(page));
  check('Fokus bleibt auf dem Knopf', (await focused(page)).id === 'engelPaste');
  const box = await page.textContent('.clash');
  check('Gewählter Vortrag mit Schicht in einem Kasten', box.includes(chosen.t) && box.includes('Bar: <img'));
  check('Schadcode bleibt Text', !(await page.evaluate(() => window.X)));

  const url = 'https://engel.events.ccc.de/shifts-json-export?key=x';
  for (const text of ['', url, '{"message":"Forbidden"}', '[1, 2]', '[kaputt']) {
    await pasteFromClipboard(page, text);
    const rejected = (await message(page)).includes('keine Schichten');
    check('Abgelehnt, alter Stand bleibt: ' + text, rejected && (await blockedCount(page)) === 2);
  }

  await pasteFromClipboard(page, 'Quelltext\n' + ONE_SHIFT + '\n');
  const replaced = (await blockedCount(page)) === 1 && (await isChosenPlanned(page));
  check('Neuer Stand ersetzt alten, Beiwerk stört nicht', replaced, await message(page));
  await page.reload();
  await page.waitForSelector('#engel');
  check('Bleibt nach Neustart', (await blockedCount(page)) === 1);
  const transferable = await page.evaluate(key => localStorage[key], KEY);
  check('Nicht in den übertragbaren Daten', !transferable.includes('Foyer'));

  await page.click('#engel summary');
  await pasteFromClipboard(page, '[]');
  check('Keine Schichten mehr', (await blockedCount(page)) === 0 && (await message(page)).startsWith('0'));
  await page.click('#engelRemove');
  check('Entfernen', !(await savedShifts(page)));
}

async function byHand() {
  const page = await openPlan({colorScheme: 'light'});
  await page.click('#engelPaste');
  await page.waitForTimeout(150);
  check('Zwischenablage gesperrt: Feld mit Fokus', (await focused(page)).id === 'engelInput');
  await page.click('#toastOk');
  await showShifts(page);
  await screenshot(page, 'engel2');
  await page.fill('#engelInput', TWO_SHIFTS);
  await page.waitForTimeout(150);
  check('Einfügen ins Feld genügt', (await blockedCount(page)) === 2 && (await page.isHidden('#engelInput')));
}

async function savedBefore() {
  // Eine frühere Version hat die Adresse samt Schlüssel gespeichert
  const list = [{id: 'engel-1', t: 'Bar', room: 'Foyer', ts: chosen.ts, min: 60}];
  const old = JSON.stringify({url: 'https://e/?key=geheim', at: 5, msg: 'x', list});
  const shifts = await savedShifts(await openPlan({saved: old}));
  check('Vorversion: Schichten bleiben, Schlüssel gelöscht', !shifts.includes('geheim') && shifts.includes('Foyer'));

  for (const saved of ['kaputt', 'null', '[]', '{"list":[null]}', '{"at":5,"list":[{"t":"x"}]}']) {
    const page = await openPlan({saved});
    check('Start trotz kaputtem Speicher: ' + saved, (await blockedCount(page)) === 0);
  }
}

run({Zwischenablage: fromClipboard, 'Von Hand': byHand, 'Gespeicherter Stand': savedBefore});

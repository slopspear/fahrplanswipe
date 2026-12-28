// Barrierefreiheit: axe in jeder Ansicht, Tastatur, Fokus, Ansagen, Zoom, große Schrift, Zielgrößen
const {check, checkAxe, focused, goTo, openApp, run, screenshot} = require('./lib/browser');

// Kurzform „id oder Element|Beschriftung“
const focusLabel = async page => {
  const {id, tag, label} = await focused(page);
  return `${id || tag}|${label.slice(0, 45)}`;
};
const announcement = async page => {
  await page.waitForTimeout(90);
  return page.textContent('#say');
};
async function rateWithKeys(page, keys) {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(260);
    await page.keyboard.press('Escape'); // mögliche Gegenüberstellung schließen
  }
}

async function axeInAllViews(colorScheme, width) {
  const page = await openApp({colorScheme, viewport: {width, height: 780}});
  const arrows = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'];
  await rateWithKeys(page, [...arrows, ...arrows]);
  const checkView = name => checkAxe(page, `${colorScheme} ${width} ${name}`);
  await checkView('swipen');

  await page.click('a[href="#plan"]');
  await page.click('#settings summary');
  await page.click('#engel summary');
  await page.click('#engelPaste');
  await page.waitForTimeout(80);
  await checkView('engelfeld');

  const shift = {
    SID: 1,
    shifttype_name: 'Bar',
    title: '',
    Name: 'Foyer',
    link: 'https://e.example/s',
    start_date: '2096-01-01T10:00:00Z',
    end_date: '2096-01-01T12:00:00Z',
  };
  await page.fill('#engelInput', JSON.stringify([shift]));
  await page.waitForTimeout(80);
  await page.click('#toastOk');
  await checkView('plan');

  await page.click('button.title');
  await page.waitForTimeout(80);
  await checkView('dialog');
  await page.keyboard.press('Escape');

  await page.click('.row [data-set="-1"]');
  await page.waitForTimeout(80);
  await checkView('toast');
  await page.click('#toastOk');

  await page.fill('#search', 'er');
  await checkView('suche');
  await screenshot(page, `suche-${colorScheme}-${width}`);

  await page.click('a[href="#interessen"]');
  await page.click('[data-key]');
  await checkView('interessen');
}

async function keyboardOnCard(page) {
  await page.keyboard.press('Tab');
  check('Sprunglink zuerst', (await focusLabel(page)).includes('Zum Inhalt'));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  check('Sprung zum Inhalt', (await focusLabel(page)).startsWith('main'));
  await page.keyboard.press('Tab');
  check('dann Beschreibung', (await focusLabel(page)).includes('Beschreibung'), await focusLabel(page));

  await page.focus('[data-swipe="1"]');
  const title = await page.textContent('.card h2');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  check('Bewertung angesagt', (await announcement(page)).startsWith('Ja: ' + title), await page.textContent('#say'));
  check('Fokus bleibt auf Ja', (await focusLabel(page)).endsWith('|Ja'));

  await page.focus('.card .text');
  await page.click('[data-swipe="-1"]');
  await page.waitForTimeout(300);
  await page.focus('.card .text');
  await page.keyboard.press('Alt+ArrowUp');
  await page.focus('#undo');
  await page.keyboard.press('Enter');
  check('Zurück angesagt', (await announcement(page)).startsWith('Zurückgenommen'), await focusLabel(page));
  await page.focus('#undo');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  check('Letztes Zurück: Fokus auf Karte', (await focusLabel(page)).startsWith('H2'), await focusLabel(page));

  const info = await page.textContent('#info');
  await page.focus('nav a');
  await page.keyboard.press('Control+ArrowRight');
  await page.waitForTimeout(300);
  check('Strg+Pfeil bewertet nicht', info === (await page.textContent('#info')));
}

async function keyboardInPlan(page) {
  await page.focus('a[href="#plan"]');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  check('Ansichtswechsel: Überschrift, Titel', (await focusLabel(page)) === 'H1|Mein Fahrplan', await page.title());

  await page.focus('#settings summary');
  await page.keyboard.press('Enter');
  await page.selectOption('#lead', '15');
  await page.waitForTimeout(80);
  check('Auswahl: Kasten offen', await page.evaluate(() => document.querySelector('#settings').open));
  await page.focus('#hurdle');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(80);
  const hurdleText = await page.getAttribute('#hurdle', 'aria-valuetext');
  check('Regler behält Fokus', (await focusLabel(page)).startsWith('hurdle'), hurdleText);

  await page.focus('#only');
  await page.keyboard.press('Enter');
  const pressed = await page.getAttribute('#only', 'aria-pressed');
  check('Umschalter behält Fokus', (await focusLabel(page)).startsWith('only') && pressed === 'true');
  await page.keyboard.press('Enter');

  await page.focus('[data-day="1"]');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  check('Tagessprung', (await focusLabel(page)).startsWith('day1'), await focusLabel(page));

  const opener = page.locator('button.title').nth(2);
  const title = (await opener.textContent()).trim();
  await opener.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  check('Dialog: Fokus auf Titel', (await focusLabel(page)) === 'dialogTitle|' + title.slice(0, 45));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(80);
  check('Dialog zu: Fokus zurück', (await focusLabel(page)).includes(title.slice(0, 30)));

  await page.keyboard.press('Enter');
  await page.waitForTimeout(60);
  await page.click('#dialog [data-set="2"]');
  await page.waitForTimeout(80);
  const inList = (await focusLabel(page)).startsWith('BUTTON');
  const announced = (await announcement(page)).startsWith('Unbedingt');
  check('Im Dialog bewertet: Fokus in Liste', inList && announced, await focusLabel(page));

  const remove = page.locator('.row [data-set="-1"]').nth(1);
  const label = await remove.getAttribute('aria-label');
  await remove.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  const after = await focusLabel(page);
  check('Nein: Fokus bleibt in Liste', after.startsWith('BUTTON'), `${label} -> ${after}`);
  await page.focus('#toastUndo');
  await page.keyboard.press('Enter');
  const undone = (await announcement(page)).startsWith('Zurückgenommen');
  check('Rückgängig', undone && (await page.textContent('#plan')).includes(label.slice('Nein: '.length)));
}

async function keyboardInInterests(page) {
  await page.click('a[href="#interessen"]');
  await page.fill('#data', 'halb');
  await page.focus('[data-key^="T:"]');
  const before = await focusLabel(page);
  await page.keyboard.press('Enter');
  const after = await focusLabel(page);
  check('Themenschalter', after.endsWith(': An'), `${before} -> ${after}`);
  check('Eingabe überlebt Neuzeichnen', (await page.inputValue('#data')) === 'halb');

  await page.fill('#word', 'Löten');
  await page.focus('#addKeyword [value="-1"]');
  await page.keyboard.press('Enter');
  check('29 Stichwort: Feld ist wieder leer', (await page.inputValue('#word')) === '');
  check('29 Stichwort: angesagt', (await announcement(page)) === 'Löten: Aus', await page.textContent('#say'));
  check('29 Stichwort: Fokus im Feld', (await focused(page)).id === 'word');
}

async function keyboard() {
  const page = await openApp();
  await keyboardOnCard(page);
  await rateWithKeys(page, ['ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowLeft']);
  await keyboardInPlan(page);
  await keyboardInInterests(page);
}

const TEXT_SPACING = `
  * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important }
  p { margin-bottom: 2em !important }`;
const LAYOUTS = [
  {name: '400 % Zoom (320x256)', viewport: {width: 320, height: 256}},
  {name: 'Schrift 200 %', css: 'html { font-size: 200% }'},
  {name: 'Textabstände', css: TEXT_SPACING},
  {name: 'Quer', viewport: {width: 740, height: 360}},
];
// Überstand der Ansicht und Zahl der abgeschnittenen Elemente
const measureOverflow = () => {
  const main = document.querySelector('main');
  const elements = document.querySelector('section:not([hidden])').querySelectorAll('button, h1, h2, .tag');
  const cut = [...elements].filter(element => {
    const box = element.getBoundingClientRect();
    if (!box.width) return false;
    const clipped = element.scrollWidth > element.clientWidth + 2 && !element.closest('.sr');
    return box.right > innerWidth + 1 || clipped;
  });
  return [main.scrollWidth - main.clientWidth, cut.length];
};
const allReachable = () => {
  const main = document.querySelector('main').getBoundingClientRect();
  return [...document.querySelectorAll('#swipen button, .card .text')].every(element => {
    element.scrollIntoView({block: 'nearest'});
    const box = element.getBoundingClientRect();
    return box.top >= main.top - 1 && Math.min(box.bottom, box.top + 44) <= main.bottom + 1;
  });
};
async function zoomAndSpacing() {
  for (const {name, css, ...options} of LAYOUTS) {
    const page = await openApp(options);
    if (css) await page.addStyleTag({content: css});
    const overflows = [];
    for (const view of ['swipen', 'plan', 'interessen']) {
      await goTo(page, view);
      overflows.push(await page.evaluate(measureOverflow));
    }
    await goTo(page, 'swipen');
    const reachable = await page.evaluate(allReachable);
    const fits = overflows.every(([over, cut]) => over <= 0 && !cut);
    check(name, fits && reachable, `${JSON.stringify(overflows)} erreichbar ${reachable}`);
  }
}

// Kleines Telefon mit doppelter Schrift: Sprunglink nicht zu sehen, Bewerten ohne Scrollen möglich
async function largeTextOnSmallPhone() {
  const page = await openApp({viewport: {width: 320, height: 640}});
  await page.addStyleTag({content: 'html { font-size: 200% }'});
  const visible = await page.evaluate(() => {
    const main = document.querySelector('main').getBoundingClientRect();
    const buttons = [...document.querySelectorAll('[data-swipe]')].map(button => button.getBoundingClientRect());
    return {link: document.querySelector('.skip').getBoundingClientRect().bottom, main: main.bottom, buttons};
  });
  check('Große Schrift: Sprunglink verborgen', visible.link <= 0, visible.link);
  const bottoms = visible.buttons.map(box => Math.round(box.bottom));
  check(
    'Große Schrift: Bewertungstasten sichtbar',
    Math.max(...bottoms) <= visible.main + 1,
    `${bottoms} ${visible.main}`,
  );
  await screenshot(page, 'gross-320');
}

async function motionAndTargets() {
  const calm = await openApp({reducedMotion: 'reduce'});
  await calm.keyboard.press('ArrowRight');
  const transform = await calm.evaluate(() => document.querySelector('.card').style.transform);
  check('Weniger Bewegung', !transform);

  const page = await openApp({forcedColors: 'active'});
  await goTo(page, 'plan');
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button, a:not(p a), summary, input, select')]
      .map(element => [element, element.getBoundingClientRect()])
      .filter(([, box]) => box.width && (box.height < 24 || box.width < 24))
      .map(([element, box]) => element.outerHTML.slice(0, 60) + box.height),
  );
  check('Ziele mind. 24 px', !small.length, small.join());
}

run({
  axe: () =>
    Promise.all([
      axeInAllViews('dark', 390),
      axeInAllViews('dark', 1100),
      axeInAllViews('light', 390),
      axeInAllViews('light', 1100),
    ]),
  Tastatur: keyboard,
  'Zoom und Abstände': zoomAndSpacing,
  'Große Schrift': largeTextOnSmallPhone,
  'Bewegung und Ziele': motionAndTargets,
});

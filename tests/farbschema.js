// Farbschema: System, eigene Wahl, Vorgabe des Rahmens, zweiter Tab. Dazu die Navigationsleiste in allen Breiten
const {KEY, check, focused, openApp, openTab, run} = require('./lib/browser');

const BACKGROUND = {dark: 'rgb(3, 18, 2)', light: 'rgb(223, 238, 213)'};
const BAR = {dark: '#031202', light: '#dfeed5'};
const background = page => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const modeLabel = page => page.getAttribute('#mode', 'aria-label');

async function colorScheme(system) {
  const other = system === 'dark' ? 'light' : 'dark';
  const page = await openApp({colorScheme: system});
  const shows = async (scheme, target = page) => (await background(target)) === BACKGROUND[scheme];

  check(`${system} Standard folgt System`, (await shows(system)) && (await modeLabel(page)).endsWith('Auto'));
  await page.emulateMedia({colorScheme: other});
  check('Systemwechsel live', await shows(other));
  await page.emulateMedia({colorScheme: system});

  await page.focus('#mode');
  await page.keyboard.press('Enter');
  check('1. Tipp sichtbar', await shows(other), await modeLabel(page));
  await page.waitForTimeout(90);
  const announced = (await page.textContent('#say')).startsWith('Farbschema');
  check('Ansage, Fokus', announced && (await focused(page)).id === 'mode');

  // Merkt sich die erste Farbe des neuen Tabs. Vor dem Laden von style.css zeichnet der Browser nichts
  await page.context().addInitScript(() => {
    const remember = () => {
      if (document.body && document.styleSheets.length)
        window.firstColor ??= getComputedStyle(document.body).backgroundColor;
    };
    new MutationObserver(remember).observe(document, {childList: true, subtree: true});
  });
  const second = await openTab(page.context());
  const firstColor = await second.evaluate(() => window.firstColor);
  check('Bleibt nach Neustart, kein Aufblitzen', firstColor === BACKGROUND[other]);
  const barColors = await page.evaluate(() =>
    [...document.querySelectorAll('[name=theme-color]')].map(meta => meta.content).join(),
  );
  check('Statusleiste', barColors === `${BAR[other]},${BAR[other]}`);

  await page.click('#mode');
  const label = await modeLabel(page);
  check('2. Tipp fest wie System', (await shows(system)) && !label.endsWith('Auto'), label);
  await second.waitForTimeout(100);
  check('Zweiter Tab folgt', await shows(system, second));
  await page.click('#mode');
  check('3. Tipp Auto', (await modeLabel(page)).endsWith('Auto'));

  await page.evaluate(theme => (document.documentElement.dataset.theme = theme), other);
  check('Vorgabe des Rahmens gilt bei Auto', await shows(other));
  await page.click('#mode');
  check('Eigene Wahl schlägt Vorgabe', await shows(system));
}

async function bar() {
  const sizes = [
    [320, 600],
    [1000, 700],
    [740, 360],
  ];
  for (const [width, height] of sizes) {
    const page = await openApp({viewport: {width, height}, colorScheme: 'dark'});
    const fits = await page.evaluate(() =>
      [...document.querySelectorAll('#bar a, #bar button')].every(element => {
        const box = element.getBoundingClientRect();
        return element.scrollWidth <= element.clientWidth && box.right <= innerWidth && box.height >= 44;
      }),
    );
    check('Leiste ' + width, fits);
  }
  for (const width of [320, 360, 390]) {
    const page = await openApp({viewport: {width, height: 700}});
    const heights = await page.evaluate(() =>
      [...document.querySelectorAll('#bar a, #bar button')].map(element => element.offsetHeight),
    );
    check(
      'Leiste einzeilig ' + width,
      heights.every(height => height < 62),
      heights.join(),
    );
  }
}

async function refreshBehindDialog() {
  const page = await openApp();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(260);
  }
  await page.keyboard.press('Escape');
  await page.click('a[href="#plan"]');
  for (const step of ['Escape', '2', '-1']) {
    await page.locator('button.title').nth(1).click();
    // Neuzeichnen durch einen anderen Tab
    await page.evaluate(key => dispatchEvent(new StorageEvent('storage', {key, newValue: localStorage[key]})), KEY);
    if (step === 'Escape') await page.keyboard.press(step);
    else await page.click(`#dialog [data-set="${step}"]`);
    await page.waitForTimeout(120);
    const {tag, label} = await focused(page);
    check('Neu gezeichnet bei offenem Fenster, dann ' + step, tag !== 'BODY', `${tag} ${label.slice(0, 30)}`);
  }
}

run({
  'System dunkel': () => colorScheme('dark'),
  'System hell': () => colorScheme('light'),
  Leiste: bar,
  Fenster: refreshBehindDialog,
});

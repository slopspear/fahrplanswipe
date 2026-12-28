// Bedienung und Störfälle: Touch, Auffrischung, Zeitablauf, mehrere Tabs, kaputte Daten, Speicherfehler
const fs = require('fs');
const http = require('http');
const path = require('path');
const {BASE_URL, KEY, START, check, end, focused, goTo, isSingle, iso, newContext} = require('./lib/browser');
const {
  apiSchedule,
  openApp,
  openTab,
  readVotes,
  run,
  screenshot,
  storeSchedule,
  stored,
  talks,
} = require('./lib/browser');

const open = options => openApp({reducedMotion: 'reduce', ...options});
const short = talks.filter(talk => talk.track && isSingle(talk) && talk.min < 90);
const without = title => talks.filter(talk => talk.t !== title);
const renamed = (title, prefix) => talks.map(talk => (talk.t === title ? {...talk, t: prefix + title} : talk));

// Uhr in Schritten von 20 Sekunden vorstellen, so oft prüft die App
async function passMinutes(page, minutes) {
  for (let i = 0; i < minutes * 3; i++) {
    await page.context().clock.runFor(20000);
    await page.waitForTimeout(minutes > 9 ? 8 : 30);
  }
  await page.waitForTimeout(250);
}
const cardTitle = page => page.textContent('#deck h2').catch(() => '');
const ratedCount = async page => +(await page.textContent('#info')).match(/\d+/)[0];
const message = page => page.textContent('#toast p');
async function swipeKey(page, key) {
  await page.keyboard.press(key);
  await page.waitForTimeout(400);
}

async function touch() {
  const page = await open({hasTouch: true, isMobile: true});
  const devtools = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => devtools.send('Input.dispatchTouchEvent', {type, touchPoints});
  const drag = async (selector, dx, dy) => {
    const box = await page.locator(selector).first().boundingBox();
    const x = box.x + box.width / 2 - dx / 2;
    const y = box.y + Math.min(box.height / 2, 200) - dy / 2;
    await send('touchStart', [{x, y}]);
    for (let i = 1; i <= 10; i++) {
      await send('touchMove', [{x: x + (dx * i) / 10, y: y + (dy * i) / 10}]);
      await page.waitForTimeout(16);
    }
    await send('touchEnd', []);
    await page.waitForTimeout(400);
  };

  for (const selector of ['#deck .text', '#deck header']) {
    for (const dx of [180, -180]) {
      const before = await ratedCount(page);
      await drag(selector, dx, 6);
      const direction = dx > 0 ? 'rechts' : 'links';
      check(`1 Wischen auf ${selector} nach ${direction}`, (await ratedCount(page)) === before + 1);
      await page.keyboard.press('Escape');
    }
  }

  const isShort = () => {
    const text = document.querySelector('#deck .text');
    return text.scrollHeight < text.clientHeight + 80;
  };
  for (let i = 0; i < 15 && (await page.evaluate(isShort)); i++) {
    await page.click('[data-swipe="-1"]');
    await page.waitForTimeout(300);
  }
  const before = await ratedCount(page);
  await drag('#deck .text', 0, -120);
  const scrolled = await page.evaluate(() => document.querySelector('#deck .text').scrollTop);
  check('1 Text senkrecht weiter scrollbar', scrolled > 20 && (await ratedCount(page)) === before);
}

async function talkLanguage() {
  // Gesprochen, übersetzt oder ohne Angabe
  const understood = (talk, language) => !talk.langs.length || [...talk.langs, ...talk.into].includes(language);
  const firstStart = {votes: {'#lang': [0, 1]}};
  const nextLanguages = async page => {
    const found = [];
    for (let i = 0; i < 12; i++) {
      const title = await cardTitle(page);
      found.push(talks.find(talk => talk.t === title));
      await page.click('[data-swipe="-1"]');
      await page.waitForTimeout(280);
    }
    return found;
  };

  let page = await open(firstStart);
  check('Frage beim ersten Öffnen', (await page.isVisible('#ask')) && (await focused(page)).id === 'dialogTitle');
  await page.click('[data-lang="1"]');
  await page.waitForTimeout(100);
  check('Fokus nach der Wahl auf der Karte', (await focused(page)).tag === 'H2');
  const german = await nextLanguages(page);
  check(
    'Nur deutsche Vorträge',
    german.every(talk => understood(talk, 'de')),
    german.map(talk => talk.lang).join(),
  );
  await page.reload();
  await page.waitForSelector('#deck .card');
  await page.waitForTimeout(200);
  check('Frage kommt nur einmal', !(await page.isVisible('#ask')));

  await goTo(page, 'interessen');
  await page.focus('#talkLang');
  await page.selectOption('#talkLang', '2');
  const switched = (await focused(page)).id === 'talkLang' && (await readVotes(page))['#lang'][0] === 2;
  check('Umstellen unter Interessen, Fokus bleibt', switched);
  await goTo(page, 'swipen');
  const english = await nextLanguages(page);
  check(
    'Nur englische Vorträge',
    english.every(talk => understood(talk, 'en')),
    english.map(talk => talk.lang).join(),
  );

  page = await open(firstStart);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  check('Schließen heißt beide', (await readVotes(page))['#lang'][0] === 3);

  const isEnglish = talk => !understood(talk, 'de');
  const chosen = talks.find(talk => isEnglish(talk) && talk.min < 100 && talk.ts > START + 10 * 3600);
  const others = talks.filter(talk => isEnglish(talk) && talk !== chosen).slice(0, 30);
  const votes = Object.assign({'#lang': [1, 1]}, stored(chosen, 1), ...others.map(talk => stored(talk, 0.5)));
  page = await open({votes, hash: '#plan'});
  await page.click('#settings summary');
  await page.locator('#hurdle').fill('5');
  await page.waitForTimeout(200);
  const suggested = await page.evaluate(() =>
    [...document.querySelectorAll('ol.rows .row')]
      .filter(row => !row.querySelector('.tag.filled:not(.soon)'))
      .map(row => row.querySelector('[data-open]').dataset.open),
  );
  const noEnglish = suggested.every(id =>
    understood(
      talks.find(talk => talk.id === id),
      'de',
    ),
  );
  const interpreted = suggested.filter(id => talks.find(talk => talk.id === id).lang === 'en');
  check('Übersetzte Vorträge zählen mit', interpreted.length > 0, interpreted.length);
  const ownStays = (await page.textContent('#plan')).includes(chosen.t);
  check(
    'Vorschläge nur in der gewählten Sprache, eigene Wahl bleibt',
    suggested.length > 3 && noEnglish && ownStays,
    suggested.length,
  );
}

async function congressEnd() {
  const closing = Math.max(...talks.map(end));
  const chosen = talks.find(talk => talk.track && talk.min < 100);
  let requests = 0;
  const respond = () => {
    requests++;
    return 500;
  };
  const plan = await open({votes: {...stored(chosen, 1), '#lead': [10, 1]}, respond, hash: '#plan'});
  const closingLine = await plan.textContent('.closing');
  const endTime = new Date(closing * 1000).toLocaleTimeString('de-DE', {timeZone: 'Europe/Berlin', timeStyle: 'short'});
  check('Plan nennt das Ende', closingLine.includes(endTime + ' Ende des 40C3'), closingLine);
  const deck = await openTab(plan.context());
  check('Vorher wird abgerufen', requests > 0);

  await plan.context().clock.setSystemTime(closing * 1000 - 5000);
  await passMinutes(plan, 1);
  requests = 0;
  await passMinutes(plan, 90);
  check('Nach dem Ende keine Abrufe', requests === 0, requests);
  const rowCount = () => plan.locator('#plan .row').count();
  const isReview = (await plan.textContent('#plan')).includes('Der 40C3 ist vorbei') && (await rowCount()) === 1;
  check('Offener Plan wird zum Rückblick', isReview && !(await plan.locator('#ics').count()));
  const notice = (await deck.textContent('#deck')).includes('Der 40C3 ist vorbei');
  check('Offene Karte wird zum Hinweis', notice && !(await deck.locator('#swipen button:visible').count()));
  await screenshot(plan, 'ende-plan');
  await screenshot(deck, 'ende-swipe');

  await plan.reload();
  await plan.waitForSelector('#plan .row');
  await passMinutes(plan, 1);
  check('Nach Neustart ebenso', requests === 0 && (await rowCount()) === 1);
}

async function goneAndExport() {
  const long = talks.find(talk => talks.filter(other => other.t === talk.t).every(other => other.min > 240));
  const gone = '<b>Gestrichen</b> "x"';
  const votes = {
    [gone]: [2, 1, 'weg-1'],
    'Abgelehnt und weg': [-1, 1, 'weg-2'],
    'Vielleicht und weg': [0.5, 1, 'weg-3'],
    ...stored(long, 1),
    '#lead': [10, 1],
  };
  const page = await open({votes, hash: '#plan'});
  const listed = await page.locator('#gone h3').allTextContents();
  check('15 Gestrichener Vortrag wird genannt', listed.join() === gone);
  await screenshot(page, 'gestrichen');

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#ics')]);
  const calendar = fs.readFileSync(await download.path(), 'utf8').replace(/\r\n /g, '');
  const eventCount = calendar.match(/BEGIN:VEVENT/g).length;
  check('30 Termin über 4 Stunden im Export', calendar.includes('UID:' + long.id) && eventCount === 1);

  await page.focus('#gone button');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  const removed = !(await page.locator('#gone').count()) && (await readVotes(page))[gone]?.[0] === 0;
  check('15 Entfernen', removed && (await focused(page)).inPlan, await message(page));
  await page.reload();
  await page.waitForSelector('#plan h1');
  await page.waitForTimeout(200);
  check('15 Bleibt entfernt', !(await page.locator('#gone').count()));
}

async function descriptionSpace() {
  const sizes = [
    [360, 640, 0.5],
    [390, 664, 0.5],
    [390, 844, 0.65],
    [740, 360, 0.4],
  ];
  for (const [width, height, min] of sizes) {
    const page = await open({viewport: {width, height}, hasTouch: true, isMobile: true});
    const shares = [];
    for (let i = 0; i < 6; i++) {
      const share = await page.evaluate(() => {
        const card = document.querySelector('#deck .card').getBoundingClientRect();
        const text = document.querySelector('#deck .text div[lang]').getBoundingClientRect();
        return (card.bottom - text.top) / card.height;
      });
      shares.push(share);
      await page.click('[data-swipe="-1"]');
      await page.waitForTimeout(300);
    }
    const average = shares.reduce((a, b) => a + b) / shares.length;
    check(`Beschreibung bekommt den Großteil der Karte ${width}x${height}`, average >= min, average.toFixed(2));
  }
}

async function cardFollowsSchedule() {
  let page = await open();
  const before = await ratedCount(page);
  await page.context().clock.fastForward(5 * 3600 * 1000);
  await passMinutes(page, 1);
  await page.click('[data-swipe="-1"]');
  await page.waitForTimeout(350);
  check('2 Nach fünf Stunden: Knopf bewertet', (await ratedCount(page)) === before + 1);

  let schedule = null;
  page = await open({respond: () => schedule});
  const title = await cardTitle(page);
  await page.focus('#deck h2');
  schedule = apiSchedule(renamed(title, 'Umbenannt: '));
  await passMinutes(page, 3);
  const follows = (await cardTitle(page)) === 'Umbenannt: ' + title;
  check('2 Umbenannt: Karte zieht nach, Fokus bleibt', follows && (await focused(page)).tag === 'H2');
  await swipeKey(page, 'ArrowRight');
  check('2 Umbenannt: Bewertung zählt', (await readVotes(page))['Umbenannt: ' + title]?.[0] === 1);

  schedule = null;
  page = await open({respond: () => schedule});
  const cancelled = await cardTitle(page);
  const box = await page.locator('#deck header').boundingBox();
  await page.mouse.move(box.x + 150, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 20, {steps: 4});
  schedule = apiSchedule(without(cancelled));
  await passMinutes(page, 3);
  check('2 Gestrichen beim Ziehen: Karte bleibt in der Hand', (await cardTitle(page)) === cancelled);
  await page.mouse.move(box.x + 160, box.y + 20);
  await page.mouse.up();
  await page.waitForTimeout(100);
  const next = await cardTitle(page);
  check('2 Losgelassen: nächste Karte', next && next !== cancelled);

  await page.evaluate(() => (document.querySelector('#deck .card').marked = true));
  await passMinutes(page, 2);
  const untouched = await page.evaluate(() => document.querySelector('#deck .card').marked);
  check('2 Unveränderte Karte wird nicht neu gezeichnet', (await cardTitle(page)) === next && untouched);
}

async function undo() {
  const [chosen] = short;
  const value = async page => (await readVotes(page))[chosen.t][0];
  const page = await open({votes: stored(chosen, 1), hash: '#plan'});
  const remove = `[data-set="-1"][data-id="${chosen.id}"]`;
  await page.click(remove);
  check('3 Meldung bietet Rückgängig', await page.isVisible('#toastUndo'));
  await page.click('a[href="#swipen"]');
  await page.waitForSelector('#swipen:not([hidden]) .card');
  await swipeKey(page, 'ArrowLeft');
  check('3 Nach weiterem Swipe weg', !(await page.isVisible('#toastUndo')));
  await page.click('#undo');
  await page.click('#undo');
  check('3 Zurück geht der Reihe nach', (await value(page)) === 1);

  await page.click('a[href="#plan"]');
  await page.click(remove);
  await page.click('#toastUndo');
  check('3 Direktes Rückgängig wirkt', (await value(page)) === 1);
}

async function midnight() {
  const day = ts => new Date(ts * 1000).toLocaleDateString('de-DE', {timeZone: 'Europe/Berlin'});
  const single = talks.filter(talk => talk.min <= 240 && isSingle(talk));
  const crossing = (a, b) => b.ts > a.ts && b.ts < end(a) - 600 && day(a.ts) !== day(b.ts) && a.room !== b.room;
  const before = single.find(a => single.some(b => crossing(a, b)));
  const after = single.find(b => crossing(before, b));

  const page = await open({votes: {...stored(before, 1), ...stored(after, 1)}, hash: '#plan'});
  const boxes = await page.locator('.clash').allTextContents();
  const together = boxes.length === 1 && boxes[0].includes(before.t) && boxes[0].includes(after.t);
  check('4 Kasten über Mitternacht', together, `${before.t} / ${after.t}`);
  check('4 Abweichender Tag steht dabei', (await page.locator('.clash .day').count()) === 1);
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll('ol.rows .title')].map(title => title.dataset.open),
  );
  check('4 Jeder Termin nur einmal', new Set(ids).size === ids.length);
}

async function serverErrors() {
  const answers = {
    'HTTP 500': 500,
    unvollständig: apiSchedule(talks.slice(0, 50)),
    kaputt: '{"schedule":',
  };
  for (const [name, answer] of Object.entries(answers)) {
    let requests = 0;
    const respond = () => {
      requests++;
      return answer;
    };
    const page = await open({respond});
    await passMinutes(page, 30);
    check('5 Abrufe in 30 Minuten bei ' + name, requests >= 3 && requests <= 6, requests);
    check('5 Fahrplan bleibt', !!(await cardTitle(page)));
  }

  let requests = 0;
  const respond = () => {
    requests++;
    return apiSchedule();
  };
  const page = await open({respond});
  await passMinutes(page, 20);
  const first = requests;
  await page.context().clock.fastForward(2 * 3600 * 1000);
  await passMinutes(page, 1);
  check('5 Normal alle zwei Stunden', first === 1 && requests === 2, `${first}/${requests}`);
}

async function storedSchedule() {
  const outdated = JSON.stringify(talks.map(({kw, tp, ...talk}) => talk));
  const bodies = {'kein JSON': '{kaputt', 'altes Format': outdated, leer: '[]', null: 'null'};
  for (const [name, body] of Object.entries(bodies)) {
    const page = await open({respond: () => apiSchedule()});
    await storeSchedule(page, body, START * 1000);
    await page.reload();
    await page.waitForSelector('#deck .card').catch(() => {});
    const failed = await page.locator('#deck [role=alert]').count();
    check('6 Start trotz Stand: ' + name, (await cardTitle(page)) && !failed);
  }
}

// Ohne Fahrplan steht der Hinweis in jeder Ansicht, nicht nur auf der Karte
async function scheduleMissing() {
  for (const view of ['plan', 'interessen']) {
    const page = await openApp({schedule: null, respond: () => 500});
    await goTo(page, view);
    check('13 Fahrplan fehlt, Hinweis nach Wechsel zu ' + view, await page.isVisible(`#${view} [role=alert]`));
    await page.reload();
    await page.waitForTimeout(400);
    check('13 Fahrplan fehlt, Hinweis bei Start in ' + view, await page.isVisible(`#${view} [role=alert]`));
  }
}

async function firstVisit() {
  let requests = 0;
  let answer = null;
  const respond = () => {
    requests++;
    return answer;
  };
  const page = await openApp({schedule: null, respond});
  check('Erster Besuch ohne Netz: Hinweis und Knopf', await page.isVisible('#deck [data-reload]'));
  answer = apiSchedule();
  await page.click('#deck [data-reload]');
  await page.waitForSelector('#deck .card');
  check('Erneut geladen: Karte erscheint', !!(await cardTitle(page)));
  requests = 0;
  await page.reload();
  await page.waitForSelector('#deck .card');
  await passMinutes(page, 5);
  check('Danach kommt der Fahrplan vom Gerät', requests === 0, requests);
  await goTo(page, 'plan');
  check('Stand wird genannt', (await page.textContent('#plan')).includes('Stand des Fahrplans: So 27.'));
}

async function doubtfulSchedule() {
  const chosen = short[60];
  let answer = apiSchedule(talks.filter((talk, i) => i % 4 || talk === chosen).filter(talk => talk !== chosen));
  const page = await open({votes: stored(chosen, 1), respond: () => answer, hash: '#plan'});
  await passMinutes(page, 1);
  check('Stark gekürzter Fahrplan wird abgelehnt', !(await page.locator('#gone').count()));
  check('Noch kein Hinweis auf alten Stand', !(await page.locator('.stale').count()));
  await passMinutes(page, 32);
  check('Alter Stand wird gemeldet', await page.isVisible('.stale'), await page.textContent('.stale').catch(() => ''));
  await screenshot(page, 'veraltet');

  const parsed = JSON.parse(apiSchedule());
  Object.values(parsed.schedule.conference.days[0].rooms)[0][0].date = '';
  answer = JSON.stringify(parsed);
  await passMinutes(page, 64);
  check('Ein kaputter Termin hält nichts auf, Hinweis verschwindet', !(await page.locator('.stale').count()));
}

async function hiddenTab() {
  let requests = 0;
  const respond = () => {
    requests++;
    return 500;
  };
  const init = () => Object.defineProperty(document, 'hidden', {get: () => !window.visible});
  let page = await open({init, respond});
  await passMinutes(page, 5);
  check('Unsichtbarer Tab ruft nichts ab', requests === 0, requests);
  await page.evaluate(() => {
    window.visible = true;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  check('Sichtbar geworden: Abruf', requests === 1, requests);
  requests = 0;
  page = await open({init, respond, votes: {'#lead': [10, 1]}});
  await passMinutes(page, 1);
  check('Mit Erinnerung auch unsichtbar', requests > 0, requests);
}

async function notificationsBlocked() {
  const init = () => Object.defineProperty(Notification, 'permission', {get: () => 'denied'});
  const page = await open({init, votes: {'#lead': [10, 1]}, hash: '#plan'});
  check('Gesperrte Benachrichtigungen werden erklärt', (await page.textContent('#leadNote')).includes('gesperrt'));
}

async function twoTabs() {
  let schedule = null;
  const page = await open({respond: () => schedule});
  const second = await openTab(page.context());
  await second.route(/^https:/, route => route.abort());
  const title = await cardTitle(second);
  schedule = apiSchedule(renamed(title, 'Neu: '));
  await passMinutes(page, 4);
  check('7 Zweiter Tab übernimmt den Stand', (await cardTitle(second)) === 'Neu: ' + title, await cardTitle(second));

  // Ein eingefrorener Tab verpasst die Ereignisse des anderen
  const frozen = await openTab(page.context());
  await frozen.evaluate(() => addEventListener('storage', e => e.stopImmediatePropagation(), {capture: true}));
  await frozen.evaluate(key => {
    const votes = JSON.parse(localStorage[key]);
    votes['Im anderen Tab'] = [2, Date.now(), 'x'];
    localStorage[key] = JSON.stringify(votes); // löst in diesem Tab kein Ereignis aus
  }, KEY);
  await swipeKey(frozen, 'ArrowLeft');
  check('22 Bewertung des anderen Tabs bleibt', (await readVotes(frozen))['Im anderen Tab']?.[0] === 2);
}

async function agingPlan() {
  const chosen = short.filter((_, i) => i % 6 === 0);
  const page = await open({votes: Object.assign({}, ...chosen.map(talk => stored(talk, 1))), hash: '#plan'});
  const endedCount = async () => {
    const now = await page.evaluate(() => Date.now() / 1000);
    const ids = await page.evaluate(() =>
      [...document.querySelectorAll('#plan ol [data-open]')].map(title => title.dataset.open),
    );
    return ids.filter(id => end(talks.find(talk => talk.id === id)) <= now).length;
  };
  const target = page.locator(`#plan [data-open="${chosen[Math.floor(chosen.length * 0.7)].id}"]`);
  const top = () => target.evaluate(element => element.getBoundingClientRect().top);

  await target.evaluate(element => element.scrollIntoView());
  const before = await top();
  await page.context().clock.fastForward(6 * 3600 * 1000);
  await passMinutes(page, 1);
  check('8 Beendetes verschwindet von selbst', (await endedCount()) === 0);
  const after = await top();
  check('8 Leseposition bleibt', Math.abs(after - before) < 3, `${before} ${after}`);

  await page.click('#engel summary');
  await page.evaluate(() => (document.querySelector('#engelBox').hidden = false));
  await page.fill('#engelInput', 'halb');
  await page.context().clock.fastForward(6 * 3600 * 1000);
  await passMinutes(page, 1);
  check('8 Eingabe wird nicht gestört', (await page.inputValue('#engelInput')) === 'halb');
}

async function changeRejected() {
  const rejected = talks.filter(talk => isSingle(talk) && talk.min < 90)[30];
  const page = await open({votes: stored(rejected, -1), hash: '#interessen'});
  await page.click('#rejected summary');
  await page.click(`#rejected [data-open="${rejected.id}"]`);
  await page.click('#dialog [data-set="1"]');
  await page.waitForTimeout(80);
  const changed = (await readVotes(page))[rejected.t][0] === 1;
  check('9 Nein nachträglich in Ja geändert', changed && !(await page.locator('#rejected').count()));
  check('9 Fokus nicht verloren', (await focused(page)).tag !== 'BODY');
}

async function navigationWithLargeText() {
  const isClean = () => {
    const items = [...document.querySelectorAll('#bar a, #bar button')];
    const boxes = items.map(item => {
      const range = document.createRange();
      range.selectNodeContents(item);
      return range.getBoundingClientRect();
    });
    const inside = boxes.every(box => box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight + 1);
    const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
    const separate = boxes.every((a, i) => boxes.slice(i + 1).every(b => apart(a, b)));
    return inside && separate && items.every(item => item.scrollWidth <= item.clientWidth);
  };
  for (const width of [320, 360, 390, 768]) {
    for (const hash of ['', '#plan']) {
      const page = await open({viewport: {width, height: 780}, hash});
      await page.addStyleTag({content: 'html { font-size: 200% }'});
      await page.waitForTimeout(100);
      check(`10 Navigation bei 200 % Schrift, ${width} ${hash}`, await page.evaluate(isClean));
      await screenshot(page, `nav-${width}${hash.slice(1)}`);
    }
  }
}

async function cancelledInDialog() {
  let schedule = null;
  const [chosen] = short;
  const page = await open({votes: stored(chosen, 0.5), respond: () => schedule, hash: '#plan'});
  await page.click(`[data-open="${chosen.id}"]`);
  schedule = apiSchedule(without(chosen.t));
  await passMinutes(page, 3);
  await page.click('#dialog [data-set="2"]');
  await page.waitForTimeout(100);
  check('14 Gestrichen bei offenem Dialog: Meldung', (await message(page)) === 'Unbedingt: ' + chosen.t);
  check('14 Gestrichen bei offenem Dialog: Bewertung bleibt', (await readVotes(page))[chosen.t][0] === 2);
  await page.click('#toastUndo');
  check('14 Rückgängig', (await readVotes(page))[chosen.t][0] === 0.5);
}

async function reminders() {
  const talk = talks.find(talk => talk.track && isSingle(talk) && talk.ts > START + 3600 && talk.min <= 60);
  const page = await open({votes: {...stored(talk, 2), '#lead': [10, 1]}, hash: '#plan'});
  await page.click('button.title');
  await page.context().clock.setSystemTime((talk.ts - 9 * 60) * 1000);
  await passMinutes(page, 1);
  const clickable = await page.evaluate(() => {
    const box = document.querySelector('#toastOk').getBoundingClientRect();
    return document.elementFromPoint(box.x + 5, box.y + 5)?.id === 'toastOk';
  });
  const isReminder = async () => (await page.isVisible('#toast')) && (await message(page)).includes(talk.t);
  check('17 Erinnerung über offenem Dialog, bedienbar', (await isReminder()) && clickable);
  await screenshot(page, 'erinnerung');
  await page.click('#dialog [data-close]');
  await page.waitForTimeout(100);
  check('17 Bleibt nach dem Schließen', await isReminder());

  await page.locator('[data-set="1"]').first().click();
  await page.keyboard.press('Escape');
  const replaced = !(await isReminder());
  await page.context().clock.runFor(15000);
  check('17 Kommt nach einer kurzen Meldung wieder', replaced && (await isReminder()), await message(page));
  await page.click('#toastOk');
  check('17 OK beendet sie', !(await page.isVisible('#toast')));
}

async function transfer() {
  // Browser fragen nur einmal nach der Erlaubnis, hier wird die Frage nur gezählt
  const init = () => {
    window.asked = 0;
    Object.defineProperty(Notification, 'permission', {get: () => 'default'});
    Notification.requestPermission = async () => window.asked++;
  };
  const page = await open({init, hash: '#interessen'});
  const paste = async data => {
    await page.fill('#data', data);
    await page.click('#paste');
    return message(page);
  };
  const before = JSON.stringify(await readVotes(page));
  for (const data of ['', '[]', '{"x":[]}', '{"x":[99,1]}', '{"x":["1",1]}', 'null', '5']) {
    const rejected = (await paste(data)).includes('keine gültigen Daten');
    check('23 Abgelehnt: ' + data, rejected && JSON.stringify(await readVotes(page)) === before);
  }

  const [talk] = short;
  await paste(JSON.stringify({[talk.t]: [1, 9e15, talk.id], Unsinn: [7, 1], '#lead': [10, 5]}));
  const votes = await readVotes(page);
  const now = await page.evaluate(() => Date.now());
  check('23 Zeit aus der Zukunft gilt als jetzt', votes[talk.t][1] <= now && !votes.Unsinn, votes[talk.t][1]);
  check('18 Übertragene Erinnerung fragt nach der Erlaubnis', (await page.evaluate(() => window.asked)) === 1);
}

async function storageFull() {
  const page = await open({
    init: () => {
      Storage.prototype.setItem = () => {
        throw new DOMException('voll', 'QuotaExceededError');
      };
    },
  });
  await page.context().clock.runFor(3000);
  check('21 Ohne Bewertung keine Warnung', !(await page.isVisible('#toast')));
  await swipeKey(page, 'ArrowLeft');
  await page.context().clock.runFor(2000);
  check('21 Warnung nach der Bewertung', (await message(page)).startsWith('Speichern klappt'));
  await page.click('#toastOk');
  await swipeKey(page, 'ArrowLeft');
  await page.context().clock.runFor(2000);
  check('21 Nur einmal', !(await page.isVisible('#toast')));
}

async function installed() {
  const license = fs.readFileSync(path.join(__dirname, '../LICENSE'), 'utf8');
  const served = await (await fetch(BASE_URL + 'LICENSE.txt')).text();
  check('31 Lizenz liegt auf der Website', license === served);

  const context = await newContext({serviceWorkers: 'allow'});
  const headers = {'access-control-allow-origin': '*'};
  await context.route(/^https:/, route =>
    route.fulfill({body: apiSchedule(), contentType: 'application/json', headers}),
  );
  const page = await context.newPage();
  // Caches der Vorversion und eines anderen Projekts auf derselben Domain
  await page.goto(BASE_URL + 'LICENSE.txt');
  await page.evaluate(async base => {
    await (await caches.open('app-0123456789ab')).put(base + 'build.js', new Response(''));
    await (await caches.open('app-shell')).put('/anderes-projekt/index.html', new Response('x'));
  }, BASE_URL);
  await page.goto(BASE_URL);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const names = await page.evaluate(() => caches.keys());
  check('26 Cache der Vorversion gelöscht', !names.includes('app-0123456789ab'), names.join());
  check('26 Cache eines anderen Projekts bleibt', names.includes('app-shell'));

  await page.goto(BASE_URL + 'LICENSE.txt');
  const text = await page.textContent('body');
  check('31 Auch nach der Installation lesbar', text.includes('MITNC-1.1'));
  await context.setOffline(true);
  await page.goto(BASE_URL + '#plan');
  await page.waitForSelector('#plan h1');
  check('31 Offline-Start geht weiter', true);
}

// Eigener kleiner Server, der zwischendurch eine neue Version ausliefert
async function newVersion() {
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json'};
  const folder = path.join(__dirname, '../site');
  let version = 'alt';
  const server = http.createServer((request, response) => {
    const name = new URL(request.url, 'http://x').pathname.slice(1) || 'index.html';
    let body = fs.readFileSync(path.join(folder, name));
    if (name === 'sw.js') body = String(body).replace(/VERSION = '[^']*'/, `VERSION = '${version}'`);
    response.setHeader('content-type', types[path.extname(name)] || 'application/octet-stream');
    response.end(body);
  });
  await new Promise(resolve => server.listen(0, resolve));

  const context = await newContext({serviceWorkers: 'allow'});
  const headers = {'access-control-allow-origin': '*'};
  await context.route(/^https:/, route => route.fulfill({body: apiSchedule(), headers}));
  await context.addInitScript(() => Object.defineProperty(document, 'hidden', {get: () => !!window.away}));
  const page = await context.newPage();
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload();
  await page.waitForSelector('#deck .card, #deck .end');
  version = 'neu';
  await page.evaluate(async () => {
    window.old = true;
    const changed = new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve));
    await (await navigator.serviceWorker.getRegistration()).update();
    await changed;
  });
  await page.waitForTimeout(300);
  check('10 Neue Version stört nicht bei der Benutzung', await page.evaluate(() => window.old));
  const leave = () =>
    page.evaluate(() => {
      window.away = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
  await page.click('#ask [data-lang="3"]');
  await page.click('#moveNotice [data-close]');
  await goTo(page, 'interessen');
  await page.fill('#data', 'halb');
  await leave();
  await page.waitForTimeout(300);
  check('10 Halb Getipptes bleibt', (await page.inputValue('#data')) === 'halb');
  await page.fill('#data', '');
  await leave();
  await page.waitForFunction(() => !window.old).catch(() => {});
  check('10 Neue Version lädt, sobald niemand hinsieht', !(await page.evaluate(() => window.old)));
  server.close();
}

async function contentSecurity() {
  const page = await open();
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.injected = true';
    document.body.append(script);
    document.querySelector('#say').innerHTML = '<img src=x onerror="window.injected = true">';
  });
  await page.waitForTimeout(300);
  check('27 Eingeschleustes Skript läuft nicht', !(await page.evaluate(() => window.injected)));
}

run({
  Touch: touch,
  Vortragssprache: talkLanguage,
  Kongressende: congressEnd,
  'Gestrichen und Export': goneAndExport,
  Platz: descriptionSpace,
  Karte: cardFollowsSchedule,
  Rückgängig: undo,
  Mitternacht: midnight,
  Serverfehler: serverErrors,
  'Gespeicherter Stand': storedSchedule,
  'Fahrplan fehlt': scheduleMissing,
  'Erster Besuch': firstVisit,
  'Zweifelhafter Fahrplan': doubtfulSchedule,
  'Unsichtbarer Tab': hiddenTab,
  'Benachrichtigungen gesperrt': notificationsBlocked,
  Tabs: twoTabs,
  'Alter Plan': agingPlan,
  'Nein ändern': changeRejected,
  Navigation: navigationWithLargeText,
  'Gestrichen im Dialog': cancelledInDialog,
  Erinnerung: reminders,
  Übertragung: transfer,
  'Speicher voll': storageFull,
  Installation: installed,
  'Neue Version': newVersion,
  Schutz: contentSecurity,
});

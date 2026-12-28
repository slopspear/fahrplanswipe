// Gemeinsamer Aufbau der Browsertests: feste Uhr vor Kongressbeginn, keine fremden Abrufe, gespeicherte Bewertungen.
// Anderer Browser: BROWSER=firefox oder webkit
// Vorher in einem zweiten Terminal: npm start
const playwright = require('playwright');
const {apiSchedule, iso, talks} = require('./schedule');

const BASE_URL = process.env.ZIEL || 'http://localhost:8123/';
const KEY = 'c3-swipe-40c3';
const START = Math.min(...talks.map(talk => talk.ts)) - 3600; // Unix-Sekunden, eine Stunde vor dem ersten Vortrag

const end = talk => talk.ts + talk.min * 60;
const isSingle = talk => talks.filter(other => other.t === talk.t).length === 1;
const stored = (talk, value, time = 1) => ({[talk.t]: [value, time, talk.id]});

let browser;
let failed = 0;
function check(name, passed, info = '') {
  if (!passed) failed++;
  console.log(passed ? 'ok  ' : 'FEHL', name, info);
}

// Führt die Teile nacheinander aus. Bricht einer ab, laufen die übrigen trotzdem
async function run(parts) {
  browser = await playwright[process.env.BROWSER || 'chromium'].launch();
  for (const [name, part] of Object.entries(parts)) {
    try {
      await part();
    } catch (e) {
      check(name + ' abgebrochen', false, e.message.slice(0, 300));
    }
  }
  await browser.close();
  console.log('FEHLER', failed);
  process.exitCode = failed ? 1 : 0;
}

const newContext = options =>
  browser.newContext({locale: 'de-DE', viewport: {width: 390, height: 780}, serviceWorkers: 'block', ...options});

// votes: gespeicherte Bewertungen, die Frage nach der Vortragssprache gilt als beantwortet,
// der Hinweis auf den Umzug als gesehen
// schedule: Fahrplan auf dem Gerät, schon so alt, dass die App sofort einen neuen abruft. null: erster Besuch
// storage: weitere Einträge {'-engel': '…'}, respond: Antwort auf den Abruf des Fahrplans (Text, Statuscode oder null)
// prepare: weitere Vorbereitung am Kontext, init: Skript vor dem Start der Seite
async function openApp({
  votes = {},
  schedule = talks,
  storage = {},
  hash = '',
  respond = () => null,
  prepare,
  init,
  ...options
} = {}) {
  const context = await newContext(options);
  context.setDefaultTimeout(8000);
  await context.route(/^https:/, route => fulfillSchedule(route, respond(route.request())));
  await prepare?.(context);
  await context.clock.install({time: START * 1000});
  const entries = {'': JSON.stringify({'#lang': [3, 1], ...votes}), '-umzug': '1', ...storage};
  await context.addInitScript(
    ([key, entries]) => {
      if (localStorage.getItem(key)) return; // nur beim ersten Start
      for (const [suffix, value] of Object.entries(entries)) localStorage.setItem(key + suffix, value);
    },
    [KEY, entries],
  );
  if (init) await context.addInitScript(init);
  return openTab(context, hash, schedule);
}
// Von einer Seite derselben Adresse aus, bevor die App startet
async function storeSchedule(page, body, time = START * 1000 - 2.5 * 3600 * 1000) {
  await page.evaluate(
    async ([body, time]) => {
      const cache = await caches.open('fahrplan');
      await cache.put('stand', new Response(body, {headers: {'x-time': time}}));
    },
    [body, time],
  );
}
function fulfillSchedule(route, answer) {
  const headers = {'access-control-allow-origin': '*'};
  if (answer === null) return route.abort();
  if (typeof answer === 'number') return route.fulfill({status: answer, headers});
  return route.fulfill({body: answer, contentType: 'application/json', headers});
}
async function openTab(context, hash = '', schedule = null) {
  const page = await context.newPage();
  page.on('pageerror', e => check('Skriptfehler', false, e.message));
  if (schedule) {
    await page.goto(BASE_URL + 'LICENSE.txt');
    await storeSchedule(page, JSON.stringify(schedule));
  }
  await page.goto(BASE_URL + hash);
  await page.waitForSelector(
    hash ? 'section:not([hidden]) :is(h1:not(:empty), [role=alert])' : '#deck .card, #deck [role=alert]',
  );
  await page.waitForTimeout(150);
  return page;
}

async function goTo(page, view) {
  await page.evaluate(hash => (location.hash = hash), view);
  await page.waitForSelector(`#${view}:not([hidden])`);
  await page.waitForTimeout(100);
}
const readVotes = page => page.evaluate(key => JSON.parse(localStorage[key]), KEY);
const focused = page =>
  page.evaluate(() => {
    const element = document.activeElement;
    return {
      id: element.id,
      tag: element.tagName,
      label: element.getAttribute('aria-label') || element.textContent.trim(),
      inPlan: !!element.closest('#plan'),
    };
  });
// Screenshots nur auf Wunsch: BILD=Ordner node tests/….js
async function screenshot(page, name) {
  if (process.env.BILD) await page.screenshot({path: `${process.env.BILD}/${name}.png`});
}

// WCAG A/AA und Best Practices
const axeSource = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
async function checkAxe(page, name) {
  await page.evaluate(axeSource);
  const violations = await page.evaluate(async () => {
    const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
    const result = await axe.run(document, {runOnly: tags});
    return result.violations.map(
      ({id, nodes: [node]}) => `${id}: ${node.html.slice(0, 120)} ${node.any[0]?.message || ''}`,
    );
  });
  check('axe ' + name, !violations.length, violations.join('\n     '));
}

module.exports = {
  apiSchedule,
  BASE_URL,
  KEY,
  START,
  check,
  checkAxe,
  end,
  focused,
  goTo,
  isSingle,
  iso,
  newContext,
  openApp,
  openTab,
  readVotes,
  run,
  screenshot,
  storeSchedule,
  stored,
  talks,
};

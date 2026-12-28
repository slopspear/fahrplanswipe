// Betrieb im Rahmen eines anderen Dienstes, der window.claude mit Datenbank und Downloads anbietet
const {BASE_URL, check, isSingle, newContext, openApp, readVotes, run, stored, talks} = require('./lib/browser');

const [first, second] = talks.filter(talk => talk.track && isSingle(talk));
const SAVE_DELAY = 1300; // etwas mehr als die Wartezeit der App vor dem Schreiben

// Server mit einem Dokument, alle verbundenen Geräte bekommen jede Änderung
class FakeServer {
  constructor(document = null) {
    this.document = document;
    this.devices = [];
    this.writes = 0;
    this.online = true;
  }
  async write(document) {
    this.document = document;
    this.writes++;
    if (this.online) await this.broadcast();
  }
  async broadcast() {
    for (const page of this.devices) await page.evaluate(document => window.deliver(document), this.document);
  }
  async connect(options = {}) {
    const page = await openApp({
      ...options,
      init: () => {
        const doc = {
          set: document => window.writeToServer(document),
          onSnapshot(next) {
            window.deliver = document => next({exists: !!document, data: () => document, metadata: {fromCache: false}});
            window.readFromServer().then(window.deliver);
          },
        };
        const services = {db: {doc: () => doc}, user: {id: async () => 'test'}};
        window.claude = {use: async name => services[name]};
      },
      prepare: async context => {
        await options.prepare?.(context);
        await context.exposeFunction('readFromServer', () => this.document);
        await context.exposeFunction('writeToServer', document => this.write(document));
      },
    });
    this.devices.push(page);
    await this.settle();
    return page;
  }
  async settle() {
    for (let i = 0; i < 4; i++) {
      for (const page of this.devices) await page.clock.runFor(SAVE_DELAY);
      await this.devices[0].waitForTimeout(100);
    }
  }
}
const vote = (page, talk, value) => page.evaluate(([title, value]) => window.vote(title, value), [talk.t, value]);

async function concurrentWrites() {
  const server = new FakeServer();
  const phone = await server.connect();
  const laptop = await server.connect();

  // Beide schreiben, bevor sie voneinander hören: Das zweite Schreiben überdeckt das erste
  server.online = false;
  await vote(phone, first, 1);
  await phone.clock.runFor(SAVE_DELAY);
  await vote(laptop, second, 2);
  await laptop.clock.runFor(SAVE_DELAY);
  const lost = !JSON.parse(server.document.votes)[first.t];
  server.online = true;
  await server.broadcast();
  await server.settle();

  const isComplete = votes => votes[first.t]?.[0] === 1 && votes[second.t]?.[0] === 2;
  check('19 Gleichzeitig geschrieben: Server hat beide', lost && isComplete(JSON.parse(server.document.votes)));
  const onDevices = [await readVotes(phone), await readVotes(laptop)];
  check('19 Beide Geräte haben beide', onDevices.every(isComplete));
}

// Zwei Geräte mit verschiedenen Ständen des Fahrplans dürfen sich nicht endlos gegenseitig überschreiben
async function renamedOnOneDevice() {
  const server = new FakeServer();
  await server.connect({votes: stored(first, 1)});
  const renamed = talks.map(talk => (talk === first ? {...talk, t: 'Neu: ' + talk.t} : talk));
  const other = await server.connect({
    schedule: renamed,
  });
  check('Umbenannt: Bewertung kommt an', (await readVotes(other))['Neu: ' + first.t]?.[0] === 1);
  const before = server.writes;
  await server.settle();
  await server.settle();
  check('Umbenannt: danach Ruhe', server.writes === before, `${before} -> ${server.writes}`);
}

async function brokenDocument() {
  for (const document of [{votes: '{kaputt'}, {votes: null}, {}]) {
    const server = new FakeServer(document);
    const page = await server.connect();
    await vote(page, first, 1);
    await server.settle();
    const saved = JSON.parse(server.document.votes)[first.t]?.[0] === 1;
    check('20 Kaputtes Dokument wird ersetzt: ' + JSON.stringify(document), saved);
  }
}

async function insideFrame() {
  const context = await newContext({serviceWorkers: 'allow'});
  const foreign = [];
  await context.route(/^https:/, route => {
    foreign.push(route.request().url());
    return route.abort();
  });
  await context.route(BASE_URL + 'talks.json', route => route.fulfill({json: talks}));
  await context.route(BASE_URL + 'rahmen.html', route =>
    route.fulfill({
      contentType: 'text/html',
      body: `<iframe src="${BASE_URL}#plan" width="390" height="780"></iframe>`,
    }),
  );
  await context.addInitScript(
    ([key, votes]) => {
      localStorage[key] ||= votes;
      window.saved = [];
      const downloads = {save: async file => window.saved.push(file)};
      window.claude = {use: async name => ({downloads})[name]};
    },
    ['c3-swipe-40c3', JSON.stringify({'#lang': [3, 1], ...stored(talks.at(-1), 1)})],
  );
  const page = await context.newPage();
  page.on('pageerror', e => check('Skriptfehler', false, e.message));
  await page.clock.install({time: (talks[0].ts - 3600) * 1000});
  await page.goto(BASE_URL + 'rahmen.html');
  const frame = page.frames()[1];
  await frame.waitForSelector('#plan h1');
  await frame.click('#moveNotice [data-close]');
  await frame.click('#ics');
  await page.waitForTimeout(300);

  const [file] = await frame.evaluate(() => window.saved);
  check('Rahmen: Kalender über den Dienst gespeichert', file?.data.includes('BEGIN:VEVENT'), file?.filename);
  check('Rahmen: keine fremden Abrufe', !foreign.length, foreign.join());
  const workers = await frame.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
  check('Rahmen: kein Service Worker', workers === 0);
  const policy = await frame.locator('meta[http-equiv]').count();
  check('Rahmen: keine eigene Sicherheitsrichtlinie', policy === 0);
}

run({
  'Gleichzeitiges Schreiben': concurrentWrites,
  Umbenannt: renamedOnOneDevice,
  'Kaputtes Dokument': brokenDocument,
  Rahmen: insideFrame,
});

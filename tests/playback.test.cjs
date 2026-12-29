const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const path = require('node:path');

function loadSource(name) {
  return stripTypeScriptTypes(fs.readFileSync(path.join(__dirname, '../src', name), 'utf8'))
    .replace(/^import .*;$/gm, '').replace(/^export /gm, '');
}

function app() {
  let observer;
  let clock = 0;
  let nextTimer = 1;
  const timers = new Map();
  const calls = [];
  const screen = {
    open: () => calls.push('open'),
    cleanup: () => calls.push('clear'),
    update: (artist, title) => calls.push([artist, title]),
    close: () => calls.push('close'),
  };
  const signals = {};
  vm.runInNewContext(loadSource('index.ts'), {
    parseMetadata: () => ({ subscribe: (value) => { observer = value; } }),
    ScreenFactory: () => screen,
    console: { log() {}, warn() {}, error(error) { throw error; } },
    process: { env: {}, on: (name, fn) => { signals[name] = fn; }, exit() {} },
    setTimeout: (fn, delay) => { const id = nextTimer++; timers.set(id, { at: clock + delay, fn }); return id; },
    clearTimeout: (id) => timers.delete(id),
  });
  return {
    calls,
    send: (type, payload = '') => observer.next({ type, payload }),
    tick(ms) {
      const end = clock + ms;
      while (true) {
        const due = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); clock = due[1].at; due[1].fn();
      }
      clock = end;
    },
    end: () => observer.complete(),
    stop: () => signals.SIGTERM(),
  };
}

function track(a) { a.send('artist', 'Example artist'); a.send('title', 'Example title'); }

test('startup clears the opened screen', () => {
  assert.deepEqual(app().calls, ['open', 'clear']);
});

test('a long playing track is not cleared because metadata is silent', () => {
  const a = app(); track(a); a.tick(600000);
  assert.equal(a.calls.filter(x => x === 'clear').length, 1);
});

test('session end clears only after 30 seconds', () => {
  const a = app(); track(a); a.send('session-end'); a.tick(29999);
  assert.equal(a.calls.length, 3); a.tick(1); assert.equal(a.calls.at(-1), 'clear');
});

test('repeated pause notifications do not postpone clearing', () => {
  const a = app(); track(a); a.send('playback-paused'); a.tick(20000);
  a.send('playback-paused'); a.tick(10000); assert.equal(a.calls.at(-1), 'clear');
});

test('resume cancels pending clear and restores the same track after clearing', () => {
  const a = app(); track(a); a.send('playback-paused'); a.tick(10000);
  a.send('playback-resumed'); a.tick(30000);
  assert.equal(a.calls.filter(x => x === 'clear').length, 1);
  a.send('playback-paused'); a.tick(30000); assert.equal(a.calls.at(-1), 'clear');
  a.send('playback-resumed'); assert.deepEqual(a.calls.at(-1), ['Example artist', 'Example title']);
});

test('metadata while paused does not redraw the cleared screen', () => {
  const a = app(); track(a); a.send('playback-paused'); a.tick(30000);
  track(a); assert.equal(a.calls.at(-1), 'clear');
  a.send('playback-resumed'); assert.deepEqual(a.calls.at(-1), ['Example artist', 'Example title']);
});

test('new session cancels the previous idle timer', () => {
  const a = app(); a.send('session-end'); a.tick(20000);
  a.send('session-begin'); track(a); a.tick(30000);
  assert.deepEqual(a.calls.at(-1), ['Example artist', 'Example title']);
});

test('EOF schedules clearing and shutdown cancels timers', () => {
  const a = app(); track(a); a.end(); a.tick(30000); assert.equal(a.calls.at(-1), 'clear');
  a.send('playback-paused'); a.stop(); const count = a.calls.length; a.tick(30000);
  assert.equal(a.calls.length, count); assert.equal(a.calls.at(-1), 'close');
});

test('parser recognizes playback signals and keeps track metadata compatible', () => {
  const ctx = { Buffer, Observable: class {} };
  vm.createContext(ctx); vm.runInContext(loadSource('metadata.ts') + '\nthis.parse = parseXml;', ctx);
  const item = (code, type = 'ssnc', text = '') => `<item><type>${Buffer.from(type).toString('hex')}</type><code>${Buffer.from(code).toString('hex')}</code><length>${Buffer.byteLength(text)}</length><data encoding="base64">${Buffer.from(text).toString('base64')}</data></item>`;
  for (const code of ['paus', 'pfls']) assert.equal(ctx.parse(item(code)).metadata.type, 'playback-paused');
  for (const code of ['pres', 'prsm', 'pffr']) assert.equal(ctx.parse(item(code)).metadata.type, 'playback-resumed');
  assert.equal(ctx.parse(item('pend')).metadata.type, 'session-end');
  assert.equal(ctx.parse(item('pbeg')).metadata.type, 'session-begin');
  assert.equal(ctx.parse(item('paus', 'core')).metadata, null);
  assert.equal(ctx.parse(item('minm', 'core', '曲名')).metadata.payload, '曲名');
  assert.equal(ctx.parse(item('paus').slice(0, -3)).consumed, 0);
});

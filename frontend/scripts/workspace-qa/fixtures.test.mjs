import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fixtureResponse, standardSession, operatorSession, adminSession, resetFixtures, SCENARIOS } from './fixtures.mjs';

const get = (path, scenario = 'populated', session = adminSession) => fixtureResponse({ url: new URL(path, 'https://aidss-workspace.invalid'), scenario, session });

test('unknown APIs and unapproved mutations never get a successful fixture', () => {
  assert.equal(get('/api/not-a-real-route'), undefined);
  for (const path of ['/trader/v1/orders', '/trader/v1/credentials', '/api/admin/ai-providers']) {
    assert.equal(fixtureResponse({ url: path, method: 'POST', session: operatorSession }), undefined);
  }
});

test('sessions use real role values and deny restricted reads', () => {
  assert.deepEqual([standardSession.role, operatorSession.role, adminSession.role], ['viewer', 'trader', 'admin']);
  assert.equal(get('/api/admin/users', 'populated', standardSession).status, 403);
  assert.equal(get('/trader/v1/status', 'populated', standardSession).status, 403);
  assert.equal(get('/trader/v1/status', 'populated', operatorSession).body.data.trading_state, 'HALTED');
});

test('requests are independent clones with unknown, valid zero and stale data distinct', () => {
  const partial = get('/api/monitoring/quotes', 'partial').body;
  assert.equal(partial[0].price, null);
  assert.equal(get('/api/portfolio/analysis').body.risk.current_drawdown, 0);
  partial[0].price = 'corrupted';
  assert.notEqual(get('/api/monitoring/quotes', 'partial').body[0].price, 'corrupted');
  assert.equal(get('/trader/v1/status', 'stale').body.meta.stale, true);
  assert.equal(get('/trader/v1/status').body.meta.stale, false);
});

test('failed and unavailable reads remain failures while the session and halted shell stay inspectable', () => {
  assert.equal(get('/api/watchlist', 'failed').status, 500);
  assert.equal(get('/api/watchlist', 'unavailable').status, 503);
  assert.equal(get('/api/watchlist', 'empty').body.length, 0);
  assert.equal(get('/api/auth/me', 'failed').status, 200);
  assert.equal(get('/trader/v1/status', 'failed').body.data.trading_state, 'HALTED');
});

test('dashboard saves preserve order and account isolation; failed saves keep stored state', () => {
  resetFixtures();
  const save = (widgets, scenario = 'populated') => fixtureResponse({ url: '/api/me/dashboard', method: 'PUT', session: standardSession, scenario, body: { widgets } });
  assert.deepEqual(save(['alerts', 'watchlist']).body.widgets, ['alerts', 'watchlist']);
  assert.equal(save(['portfolio'], 'failed').status, 503);
  assert.deepEqual(get('/api/me/dashboard', 'populated', standardSession).body.widgets, ['alerts', 'watchlist']);
  assert.equal(get('/api/me/dashboard', 'populated', operatorSession).body.widgets.length, 5);
  assert.equal(save(['alerts', 'alerts']).status, 422);
  resetFixtures();
});

test('committed synthetic responses support six scenarios without a generator or backend', () => {
  const seed = JSON.parse(readFileSync(new URL('./fixture-data.json', import.meta.url), 'utf8')).responses;
  for (const path of Object.keys(seed)) {
    if (path.includes('{') && !path.includes('{ticker}') && !path.includes('{strategy_id}')) continue;
    const actual = path.replace('{ticker}', 'BBCA').replace('{strategy_id}', 'swing_v1');
    for (const scenario of SCENARIOS) assert.ok(get(actual, scenario), actual + ': ' + scenario);
  }
});

import { readFileSync } from 'node:fs';

/** Synthetic offline examples only. Never import this module into the application. */
const seed = JSON.parse(readFileSync(new URL('./fixture-data.json', import.meta.url), 'utf8')).responses;
export const SCENARIOS = ['populated', 'empty', 'partial', 'unavailable', 'failed', 'stale'];
const user = (role) => ({ id: `workspace-fixture-${role}`, email: `${role}@example.test`, full_name: `Synthetic ${role}`, role, is_active: true, mfa_enabled: false });
export const standardSession = user('viewer');
export const operatorSession = user('trader');
export const adminSession = user('admin');
const widgets = ['watchlist', 'portfolio', 'market_overview', 'alerts', 'stock_picks'];
const stamp = '2026-12-30T09:00:00Z';
const unknown = { data_source: null, latest_data_at: null, is_delayed: null };
const layouts = new Map();
const response = (body, status = 200) => ({ status, body });

function keyFor(path) {
  if (Object.hasOwn(seed, path)) return path;
  return path
    .replace(new RegExp('/assets/(BBCA|TLKM)/'), '/assets/{ticker}/')
    .replace(new RegExp('/(strategies|strategy-defs)/(swing_v1|ema_adx)/'), '/$1/{strategy_id}/');
}

function emptyValue(key, value) {
  if (Array.isArray(value)) return [];
  if (value?.items) return { ...value, items: [], total: 0 };
  if (value?.data) {
    if (Array.isArray(value.data)) value.data = [];
    else for (const field of Object.keys(value.data)) if (Array.isArray(value.data[field])) value.data[field] = [];
    if (key === '/trader/v1/portfolio') { value.data.paper.positions = []; value.data.backtests = []; }
    return value;
  }
  if (key === '/api/market-overview') { value.session_date = null; value.completeness.status = 'no_data'; }
  if (key === '/api/portfolio') value.holdings = [];
  if (key === '/api/stock-picks') Object.assign(value, { picks: [], considered: 0, insufficient_history: [] });
  if (key === '/api/journal/summary') return { entries: 0, by_decision: {}, first_entry_at: null, linked_to_recommendation: 0 };
  if (key === '/api/me/risk-profile') return null;
  if (key === '/api/admin/overview') Object.assign(value, { inventory: {}, attention: [], ingestion: {}, ai_usage: {} });
  if (key === '/api/admin/queue') value.by_status = {};
  if (key === '/api/providers') return { active: {}, registered: {} };
  if (key.endsWith('/indicators')) Object.assign(value, { snapshot: {}, features: {} });
  if (key.endsWith('/chat')) Object.assign(value, { answer: '', follow_up_questions: [] });
  if (key.endsWith('/forecast')) value.bars = [];
  return value;
}

function partialValue(key, value) {
  if (key === '/api/monitoring/quotes') Object.assign(value[0], { price: null, previous_close: null, quoted_at: null, observed_at: null, source: null });
  if (key === '/api/alerts') Object.assign(value[0], { observed_price: null, ...unknown });
  if (key.endsWith('/decisions')) Object.assign(value[0], { entry_price: null, settled_price: null, realized_return_pct: null, ...unknown });
  if (key.endsWith('/fundamentals')) value[0].value = null;
  if (key.endsWith('/candles')) return value.slice(-18).map((bar, index) => ({ ...bar, ...unknown, ...(index === 17 ? { close: '' } : {}) }));
  if (key.endsWith('/evidence')) { value.bars[0].c = ''; value.recommendation_provenance = unknown; value.levels[0].price = ''; }
  if (key.endsWith('/forecast')) { Object.assign(value, unknown); value.bars = value.bars.filter((_, index) => index !== 2); }
  if (key.endsWith('/chat')) Object.assign(value, { model: null, sources_used: [], follow_up_questions: [] });
  if (key.endsWith('/news')) Object.assign(value[0], { source_url: null, summary: null });
  if (key === '/api/market-scan') Object.assign(value.items[0], { close: null, ...unknown });
  if (key === '/trader/v1/portfolio') { Object.assign(value.data.paper, { drawdown_pct: null, start_equity_idr: null, latest_equity_idr: null }); Object.assign(value.data.paper.positions[0], { stop_price: null, target_price: null }); }
  if (key === '/trader/v1/signals/trades/summary') Object.assign(value.data, { overall: {}, episode_stats: {}, by_side: { LONG: { closed: 0 } } });
  if (key.endsWith('/analysis') && value.recommendation) Object.assign(value.recommendation, { target_price: null, suggested_stop: null, ...unknown });
  if (key.endsWith('/indicators')) { value.snapshot.indicators['rsi(period=14)'].value = null; value.snapshot.last_close = null; }
  if (key === '/api/portfolio/analysis') {
    Object.assign(value.risk, { var_95: null, max_drawdown: null, unavailable: { var_95: 'Synthetic: short history', max_drawdown: 'Synthetic: missing price' } });
    Object.assign(value.metrics, { priced_positions: 1, total_value: null, concentration_hhi: null });
    Object.assign(value.holdings[0], { last_price: null, market_value: null, valued_at_cost: true, ...unknown });
    value.correlation.matrix.BBCA.TLKM = null; value.correlation.matrix.TLKM.BBCA = null;
  }
  if (key === '/api/stock-picks') Object.assign(value.picks[0], { close: null, ...unknown });
  if (key === '/api/market-overview') { value.breadth.advancers = null; value.totals.total_value = null; Object.assign(value.top_movers.gainers[0], { close: null, change_pct: null }); }
  if (key === '/api/admin/budget') Object.assign(value, { ceiling: null, utilisation: null });
  if (key === '/api/screens') value[0].last_match_count = null;
  if (key === '/api/agenda') value.items[0].detail = null;
  if (key === '/api/journal') value[0].ticker = null;
  if (key.includes('/shares/') && value[0]) value[0].note = null;
  if (key === '/api/watchlist') value[0].name = null;
  if (key.startsWith('/trader/') && value?.meta) value.meta.stale = true;
  return value;
}

function staleValue(value) {
  if (!value || typeof value !== 'object') return value;
  for (const [key, field] of Object.entries(value)) {
    if (key === 'stale') value[key] = true;
    else if (['as_of', 'latest_data_at', 'quoted_at', 'observed_at', 'generated_at'].includes(key) && field !== null) value[key] = '2026-01-01T09:00:00Z';
    else if (typeof field === 'object') staleValue(field);
  }
  return value;
}

export function resetFixtures() { layouts.clear(); }

export function fixtureResponse({ url, method = 'GET', scenario = 'populated', session = standardSession, body }) {
  if (!SCENARIOS.includes(scenario)) throw new Error(`Unknown fixture scenario: ${scenario}`);
  const path = new URL(url, 'https://aidss-workspace.invalid').pathname;
  const readPosts = ['/api/chat', '/api/screens/preview', '/api/portfolio/simulate', '/api/assets/BBCA/forecast'];
  if (method !== 'GET' && !(method === 'PUT' && path === '/api/me/dashboard') && !(method === 'POST' && readPosts.includes(path))) return undefined;
  if (path === '/api/auth/me' && method === 'GET') return response(session);
  if (path === '/api/notifications/unread-count' && method === 'GET') return response({ unread: 1 });
  if (path === '/api/me/dashboard' && ['GET', 'PUT'].includes(method)) {
    if (method === 'PUT') {
      if (['failed', 'unavailable'].includes(scenario)) return response({ detail: 'Synthetic layout save failure' }, 503);
      const parsed = typeof body === 'string' ? JSON.parse(body) : body;
      if (!Array.isArray(parsed?.widgets) || parsed.widgets.some(id => !widgets.includes(id)) || new Set(parsed.widgets).size !== parsed.widgets.length) return response({ detail: 'Invalid synthetic widget list' }, 422);
      layouts.set(session.id, [...parsed.widgets]);
    }
    return response({ widgets: layouts.get(session.id) ?? (scenario === 'empty' ? [] : widgets), available_widgets: widgets, is_default: !layouts.has(session.id), updated_at: layouts.has(session.id) ? stamp : null });
  }
  if (path.startsWith('/api/admin/') && session.role !== 'admin') return response({ detail: 'Synthetic permission denied' }, 403);
  if (path.startsWith('/trader/v1/') && !['trader', 'admin'].includes(session.role)) return response({ error: { code: 'forbidden', message: 'Synthetic permission denied' } }, 403);
  // Only explicitly exercised read-like POSTs exist. No order, provider or credential mutation is accepted.
  if (method !== 'GET' && !(method === 'POST' && readPosts.includes(path))) return undefined;
  const key = keyFor(path);
  if (!Object.hasOwn(seed, key)) return undefined;
  // The shell keeps a known halted status so route failures remain inspectable. Stale status is explicit.
  if (key !== '/trader/v1/status' && ['failed', 'unavailable'].includes(scenario)) return response({ detail: `Synthetic ${scenario} response`, error: { code: 'fixture_unavailable', message: `Synthetic ${scenario} response` } }, scenario === 'failed' ? 500 : 503);
  if (scenario === 'empty' && ['/api/assets/{ticker}/analysis', '/api/assets/{ticker}/strategy', '/api/assets/{ticker}/evidence'].includes(key)) return response({ detail: 'Synthetic: no analysis recorded' }, 404);
  let value = structuredClone(seed[key]);
  if (scenario === 'empty') value = emptyValue(key, value);
  if (scenario === 'partial') value = partialValue(key, value);
  if (scenario === 'stale') value = staleValue(value);
  return response(value);
}

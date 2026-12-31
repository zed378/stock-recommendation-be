/**
 * Signed-in browser cases from App.tsx and the workspace design's route coverage.
 * Session names select local fixtures; they are not application role values.
 * Public/auth routes and negative cases are deliberately outside this matrix.
 */
export const locales = ['id', 'en'];
export const widths = [360, 390, 768, 1440, 1920];

export const routes = [
  { id: 'dashboard', path: '/dashboard', family: 'home', session: 'standard' },
  { id: 'watchlist', path: '/watchlist', family: 'watchlist', session: 'standard' },
  { id: 'picks', path: '/picks', family: 'discovery', session: 'standard' },
  { id: 'market-overview', path: '/market-overview', family: 'discovery', session: 'standard' },
  { id: 'screens', path: '/screens', family: 'discovery', session: 'standard' },
  { id: 'asset-default', path: '/assets/BBCA', family: 'asset', session: 'standard' },
  { id: 'asset-overview', path: '/assets/BBCA?tab=overview', family: 'asset', session: 'standard' },
  { id: 'asset-technical', path: '/assets/BBCA?tab=technical', family: 'asset', session: 'standard' },
  { id: 'asset-fundamental', path: '/assets/BBCA?tab=fundamental', family: 'asset', session: 'standard' },
  { id: 'asset-analysis', path: '/assets/BBCA?tab=analysis', family: 'asset', session: 'standard' },
  { id: 'asset-forecast', path: '/assets/BBCA?tab=forecast', family: 'asset', session: 'standard' },
  { id: 'asset-news', path: '/assets/BBCA?tab=news', family: 'asset', session: 'standard' },
  { id: 'asset-decisions', path: '/assets/BBCA?tab=decisions', family: 'asset', session: 'standard' },
  { id: 'portfolio', path: '/portfolio', family: 'portfolio', session: 'standard' },
  { id: 'journal', path: '/journal', family: 'portfolio', session: 'standard' },
  { id: 'monitoring', path: '/monitoring', family: 'follow-up', session: 'standard' },
  { id: 'agenda', path: '/agenda', family: 'follow-up', session: 'standard' },
  { id: 'chat', path: '/chat', family: 'conversation', session: 'standard' },
  { id: 'market-chat', path: '/market-chat', family: 'conversation', session: 'standard' },
  { id: 'profile', path: '/profile', family: 'account', session: 'standard' },
  { id: 'shared', path: '/shared', family: 'account', session: 'standard' },
  { id: 'admin-default', path: '/admin', family: 'admin', session: 'admin' },
  { id: 'admin-overview', path: '/admin/overview', family: 'admin', session: 'admin' },
  { id: 'admin-users', path: '/admin/users', family: 'admin', session: 'admin' },
  { id: 'admin-news', path: '/admin/news', family: 'admin', session: 'admin' },
  { id: 'admin-issuers', path: '/admin/issuers', family: 'admin', session: 'admin' },
  { id: 'admin-queue', path: '/admin/queue', family: 'admin', session: 'admin' },
  { id: 'admin-providers', path: '/admin/providers', family: 'admin', session: 'admin' },
  { id: 'admin-settings', path: '/admin/settings', family: 'admin', session: 'admin' },
  { id: 'admin-budget', path: '/admin/budget', family: 'admin', session: 'admin' },
  { id: 'admin-audit', path: '/admin/audit', family: 'admin', session: 'admin' },
  { id: 'trader', path: '/trader', family: 'trader', session: 'operator' },
  { id: 'trader-approvals', path: '/trader/approvals', family: 'trader', session: 'operator' },
  { id: 'trader-strategies', path: '/trader/strategies', family: 'trader', session: 'operator' },
  { id: 'trader-parameters', path: '/trader/parameters', family: 'trader', session: 'operator' },
  { id: 'trader-paper', path: '/trader/paper', family: 'trader', session: 'operator' },
  { id: 'trader-credentials', path: '/trader/credentials', family: 'trader', session: 'operator' },
  { id: 'trader-signals', path: '/trader/signals', family: 'trader', session: 'operator' },
  { id: 'trader-limits', path: '/trader/limits', family: 'trader', session: 'operator' },
];

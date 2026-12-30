import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { AuthContext, type Auth } from "@/auth/context";
import { I18nContext, type I18n } from "@/i18n/context";
import { id as idMessages, type MessageKey } from "@/i18n/messages";
import { Landing } from "@/pages/Landing";

const guestAuth = {
  user: null,
  loading: false,
  signIn: async () => {},
  signUp: async () => {},
  signOut: () => {},
  expiredNotice: false,
  dismissExpiredNotice: () => {},
} as unknown as Auth;

const idI18n: I18n = {
  locale: "id",
  setLocale: () => {},
  t: (key: MessageKey, values?: Record<string, string | number>) => {
    let msg: string = idMessages[key] ?? key;
    if (values) {
      for (const [k, v] of Object.entries(values)) {
        msg = msg.replaceAll(`{${k}}`, String(v));
      }
    }
    return msg;
  },
  n: (v) => String(v ?? "-"),
  money: (v) => String(v ?? "-"),
  pct: (v) => String(v ?? "-"),
  date: (v) => String(v ?? "-"),
  dateTime: (v) => String(v ?? "-"),
};

/**
 * Renders the default Indonesian public landing page to HTML at build time so
 * visitors and crawlers receive content before JavaScript runs.
 */
export function renderLandingHtml(): string {
  return renderToString(
    <StaticRouter location="/">
      <I18nContext.Provider value={idI18n}>
        <AuthContext.Provider value={guestAuth}>
          <Landing />
        </AuthContext.Provider>
      </I18nContext.Provider>
    </StaticRouter>,
  );
}

import { en as enMessages, id as idMessages } from "@/i18n/messages";

/**
 * Single reviewed source for public status facts displayed on the landing page.
 *
 * Keeping status dates and repository sources here stops outdated prose from
 * lingering across components. The Trader entry is reviewed by hand (never
 * fetched from the Trader service); registration uses the live endpoint.
 */
export type PublicStatus = {
  id: "registration" | "trader" | "market-data";
  summary: { id: string; en: string };
  lastChecked: string; // YYYY-MM-DD
  source: string; // repository record supporting the statement
};

const TRADER_LAST_CHECKED = "2026-12-17";

function fillDate(template: string, date: string): string {
  return template.replaceAll("{date}", date);
}

export const TRADER_STATUS: PublicStatus = {
  id: "trader",
  summary: {
    id: fillDate(idMessages["landing.trader.body"], TRADER_LAST_CHECKED),
    en: fillDate(enMessages["landing.trader.body"], TRADER_LAST_CHECKED),
  },
  // Pending owner confirmation (decision L1). Do not add order claims here.
  lastChecked: TRADER_LAST_CHECKED,
  source: "CLAUDE.md; MEMORY/records/2026-12-17-master-key-permission.md",
};

export const MARKET_DATA_STATUS: PublicStatus = {
  id: "market-data",
  summary: {
    id: idMessages["landing.layer.data.delay"],
    en: enMessages["landing.layer.data.delay"],
  },
  lastChecked: "2026-12-30",
  source: "frontend/src/i18n/messages.ts (login.point3.body); README.md",
};

export const REGISTRATION_STATUS: PublicStatus = {
  id: "registration",
  summary: {
    id: idMessages["landing.cta.registrationClosed"],
    en: enMessages["landing.cta.registrationClosed"],
  },
  lastChecked: "2026-12-30",
  source: "src/aidss/api/routes/auth.py (/auth/registration-status)",
};

export const PUBLIC_STATUS: ReadonlyArray<PublicStatus> = [
  REGISTRATION_STATUS,
  TRADER_STATUS,
  MARKET_DATA_STATUS,
];

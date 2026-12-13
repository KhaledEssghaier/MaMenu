// Vocabulaire métier commun au frontend et au backend.
// Ces listes reprennent exactement les types de la base (schéma `app`,
// fichier database/migrations/20261213000001_schema_initial.sql).
// Si un type change dans la base, il change ici aussi.

export const LOCALES = ["fr", "ar", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";
export const RTL_LOCALES: readonly Locale[] = ["ar"];

export const STAFF_ROLES = ["manager", "waiter", "chef"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const PLANS = ["standard", "premium"] as const;
export type Plan = (typeof PLANS)[number];

export const SUBSCRIPTION_STATUSES = ["trial", "active", "suspended", "expired"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const ORDER_TYPES = ["table", "takeaway", "online"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

/**
 * Chaîne des statuts : Envoyée (« Nouvelle » au comptoir) → En attente →
 * En préparation → Prête → Servie. Deux fins possibles en plus :
 * annulée par le client (avant acceptation) ou refusée par le comptoir.
 */
export const ORDER_STATUSES = [
  "new",
  "waiting",
  "preparing",
  "ready",
  "served",
  "cancelled_by_client",
  "refused",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Passages de statut autorisés. Toute autre transition est refusée. */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  new: ["waiting", "refused", "cancelled_by_client"],
  waiting: ["preparing"],
  preparing: ["ready"],
  ready: ["served"],
  served: [],
  cancelled_by_client: [],
  refused: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export const STATIONS = ["kitchen", "bar"] as const;
export type Station = (typeof STATIONS)[number];

/** Fonctions réservées à la formule Premium. */
export const PREMIUM_FEATURES = ["kitchen_screen", "tv_screen", "customers_page"] as const;
export type PremiumFeature = (typeof PREMIUM_FEATURES)[number];

/** Le PIN d'un employé : exactement 4 chiffres (même règle que la base). */
export const PIN_PATTERN = /^[0-9]{4}$/;

/** Les prix sont en dinars tunisiens, avec 3 décimales (millimes). */
export const CURRENCY = "TND";
export const PRICE_DECIMALS = 3;

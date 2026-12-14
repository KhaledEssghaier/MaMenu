/**
 * Carte des microservices : nom, préfixe public derrière la gateway,
 * port en local, variable d'adresse et ce dont le service est responsable.
 * C'est la seule source de vérité : la gateway et la documentation la lisent.
 */
export interface ServiceDefinition {
  name: string;
  /** Préfixe public : /api/<route>/... est transmis à ce service */
  route: string;
  port: number;
  /** Variable d'environnement de la gateway qui donne l'adresse du service */
  urlEnv: string;
  /** Tables de la base dont le service est propriétaire */
  tables: readonly string[];
  /** Étape de développement où le service est construit */
  step: number;
  description: string;
}

export const GATEWAY_PORT = 4000;

export const SERVICES = [
  {
    name: "auth-service",
    route: "auth",
    port: 4001,
    urlEnv: "AUTH_SERVICE_URL",
    tables: ["platform_admins", "staff", "admin_audit_log"],
    step: 1,
    description: "Connexions : patron par e-mail, équipe par nom et PIN, Admin avec double authentification",
  },
  {
    name: "establishment-service",
    route: "establishments",
    port: 4002,
    urlEnv: "ESTABLISHMENT_SERVICE_URL",
    tables: ["establishments", "themes", "dining_tables", "tv_screens"],
    step: 1,
    description: "Cafés et restaurants : fiche, équipe, tables et QR, personnalisation",
  },
  {
    name: "menu-service",
    route: "menu",
    port: 4003,
    urlEnv: "MENU_SERVICE_URL",
    tables: [
      "menu_schedules",
      "categories",
      "products",
      "product_schedules",
      "option_groups",
      "options",
      "upsell_rules",
      "menu_visits",
    ],
    step: 2,
    description: "Menu : catégories, produits, options, badges, menus selon l'heure, photos",
  },
  {
    name: "order-service",
    route: "orders",
    port: 4004,
    urlEnv: "ORDER_SERVICE_URL",
    tables: [
      "customers",
      "order_counters",
      "orders",
      "order_client_tokens",
      "order_items",
      "order_events",
      "order_messages",
      "table_calls",
    ],
    step: 3,
    description: "Commandes : prix figés, statuts, file d'attente, messages, appels serveur, temps réel",
  },
  {
    name: "notification-service",
    route: "notifications",
    port: 4005,
    urlEnv: "NOTIFICATION_SERVICE_URL",
    tables: ["push_subscriptions"],
    step: 3,
    description: "Notifications Web Push : commande prête, avis négatif",
  },
  {
    name: "review-service",
    route: "reviews",
    port: 4006,
    urlEnv: "REVIEW_SERVICE_URL",
    tables: ["reviews"],
    step: 4,
    description: "Avis clients, alerte d'avis négatif, statistiques",
  },
  {
    name: "billing-service",
    route: "billing",
    port: 4007,
    urlEnv: "BILLING_SERVICE_URL",
    tables: ["subscriptions", "subscription_payments"],
    step: 6,
    description: "Formules Standard et Premium, essai 14 jours, parrainage, paiements",
  },
] as const satisfies readonly ServiceDefinition[];

export type ServiceName = (typeof SERVICES)[number]["name"];

export function getService(name: ServiceName): ServiceDefinition {
  const service = SERVICES.find((s) => s.name === name);
  if (!service) throw new Error(`Service inconnu : ${name}`);
  return service;
}

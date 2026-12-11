import { serviceNamesShort } from "../lib/services";
import { PRODUCTION_APP_URL } from "./app-url";

export const SITE_TITLE = "SpoolSync";
export const SITE_BRAND_NAME = "SpoolSync";
export const SITE_DESCRIPTION = `Compare filament spool inventories across ${serviceNamesShort(7)} tools, then sync changes in your browser.`;
export const SITE_URL = "https://www.spoolsync.com";
/**
 * The dedicated inventory app runs on its own origin. Local builds and the end-to-end tests point
 * `PUBLIC_APP_URL` at a local app server instead.
 */
export const APP_URL: string = import.meta.env.PUBLIC_APP_URL || PRODUCTION_APP_URL;
export const AUTHOR_NAME = "SpoolSync";
export const TWITTER_HANDLE = "";
export const CONTACT_FORM_URL = "";
export const SOCIAL_LINKS: Record<string, string> = {};

/**
 * Load and Sync are one workflow (nothing can be synced before it is loaded), so the navigation has
 * a single "Inventory" entry that stays active on both pages.
 */
export const NAV_LINKS = [
  {
    href: APP_URL,
    label: "Inventory",
    text: "Inventory",
    icon: "material-symbols:inventory-2-outline",
    matchPaths: ["/load", "/sync", "/inventory"],
  },
  { href: "/", label: "Home", text: "Home", icon: "material-symbols:home-outline-rounded" },
  {
    href: "/resources",
    label: "Resources",
    text: "Resources",
    icon: "material-symbols:article-outline",
  },
  { href: "/cli", label: "CLI", text: "CLI", icon: "material-symbols:terminal" },
];

/** The three steps of the inventory workflow and the page each lives on. */
export const WORKFLOW_STEPS = [
  { id: "load", label: "Load", href: `${APP_URL}#/load`, hint: "Add exports or connect" },
  { id: "review", label: "Review", href: `${APP_URL}#/review`, hint: "Match and resolve" },
  { id: "apply", label: "Apply", href: `${APP_URL}#/apply`, hint: "Write or download" },
] as const;
export type WorkflowStepId = (typeof WORKFLOW_STEPS)[number]["id"];

import { serviceNamesShort } from "../features/services/services";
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

export const NAV_LINKS = [
  {
    href: APP_URL,
    label: "Inventory",
    text: "Inventory",
    icon: "material-symbols:inventory-2-outline",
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

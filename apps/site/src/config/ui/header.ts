import { SITE_BRAND_NAME } from "@spoolsync/web-shared/config/site";

import type { SiteHeaderConfig } from "~/components/starwind/types";

export const HEADER_UI_CONFIG: SiteHeaderConfig = {
  sticky: "fixed",
  variant: "default",
  glass: true,
  // The page chrome is the top navigation; the phone menu collapses beneath it. BaseLayout adds
  // the accent picker, changelog and install buttons through the `header-actions` slot.
  mobileVariant: "collapse",
  mobileMenuButtonStyle: "morph",
  mobileMenuAccentColor: "primary",
  unstyled: false,
  showThemeToggle: true,
  logo: {
    icon: "spoolsync",
    text: SITE_BRAND_NAME,
    class: "h-10 sm:h-12 text-xl font-bold text-foreground",
  },
  homeLinkAriaLabel: `${SITE_BRAND_NAME} — Home`,
  windowKey: "__simpleSiteHeaderManager",
};

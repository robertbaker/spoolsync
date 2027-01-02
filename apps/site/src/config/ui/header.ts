import type { SiteHeaderConfig } from "@r5industries/starwind-ui/types";
import { SITE_BRAND_NAME } from "@spoolsync/web-shared/config/site";

export const HEADER_UI_CONFIG: SiteHeaderConfig = {
  sticky: "fixed",
  variant: "default",
  glass: true,
  // The page chrome is the top navigation; the phone menu is the grid sheet. BaseLayout adds
  // the accent picker, changelog and install buttons through the `header-actions` slot.
  mobileVariant: "grid",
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

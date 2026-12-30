import type { SiteFooterConfig } from "@r5industries/starwind-ui/types";
import { APP_URL } from "@spoolsync/web-shared/config/site";

export const FOOTER_UI_CONFIG: SiteFooterConfig = {
  copyrightText: "Robert Baker and the contributors of SpoolSync · Open source under AGPL-3.0",
  homeLinkAriaLabel: "SpoolSync home",
  sections: [
    {
      id: "app",
      title: "App",
      links: [
        { href: `${APP_URL}#/load`, label: "Load inventories" },
        { href: `${APP_URL}#/review`, label: "Review and apply" },
        { href: "/cli", label: "CLI" },
      ],
    },
    {
      id: "resources",
      title: "Resources",
      links: [
        {
          href: "https://www.npmjs.com/package/spoolsync",
          label: "npm package",
          external: true,
        },
        { href: "https://github.com/robertbaker/spoolsync", label: "GitHub", external: true },
        { href: "https://ko-fi.com/spool_sync", label: "Support on Ko-fi", external: true },
        { href: "/credits", label: "Credits" },
      ],
    },
  ],
};

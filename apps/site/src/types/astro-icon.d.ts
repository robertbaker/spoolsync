// tsc (through the Astro content mapper) would otherwise type-check astro-icon's own Icon.astro,
// which does not pass noUncheckedIndexedAccess. Mapped in tsconfig.json; types only.
import type { HTMLAttributes } from "astro/types";

interface IconProps extends HTMLAttributes<"svg"> {
  name: string;
  "is:inline"?: boolean;
  title?: string;
  desc?: string;
  size?: number | string;
}

export declare const Icon: (props: IconProps) => unknown;

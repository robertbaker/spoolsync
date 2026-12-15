/// <reference types="astro/client" />

declare module "*.astro" {
  const Component: any;
  export default Component;
}

interface ImportMetaEnv {
  /** Address of the dedicated inventory app; defaults to the production host. */
  readonly PUBLIC_APP_URL?: string;
}

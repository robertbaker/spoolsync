import type { PwaController } from "@spoolsync/web-shared/features/offline/install-controller";

/**
 * Loopback hosts never get a service worker. The CLI (`spoolsync web`) serves the same build on
 * 127.0.0.1, usually on a new port each time, and a worker there would keep stale copies across CLI
 * upgrades and pile up a cache per port while adding nothing: the files are already local.
 */
export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "::1" ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  );
}

export interface RegistrationContext {
  production: boolean;
  hostname: string;
  protocol: string;
  supported: boolean;
}

/** Only production builds on a secure, non-loopback origin register the worker. */
export function shouldRegisterServiceWorker(context: RegistrationContext): boolean {
  return (
    context.production &&
    context.supported &&
    context.protocol === "https:" &&
    !isLoopbackHost(context.hostname)
  );
}

/**
 * Registers `sw.js` beside the page and reports a waiting update to the controller. A first install
 * claims the page without a reload; only an update the visitor asked for reloads it.
 */
export function registerServiceWorker(
  controller: PwaController,
  container: ServiceWorkerContainer,
  reload: () => void,
): void {
  let reloading = false;
  container.addEventListener("controllerchange", () => {
    if (!controller.applying || reloading) return;
    reloading = true;
    reload();
  });

  const watch = (registration: ServiceWorkerRegistration) => {
    const waitIfUpdate = (worker: ServiceWorker | null) => {
      // With no controller this is the first install, not an update.
      if (worker && container.controller) controller.updateWaiting(worker);
    };
    waitIfUpdate(registration.waiting);
    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      installing?.addEventListener("statechange", () => {
        if (installing.state === "installed") waitIfUpdate(installing);
      });
    });
  };

  container
    .register("./sw.js", { scope: "./", updateViaCache: "none" })
    .then(watch, () => undefined);
}

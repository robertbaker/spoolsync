<script lang="ts">
  import { SITE_URL } from "@spoolsync/web-shared/config/site";
  import { allServiceNames } from "@spoolsync/web-shared/features/services/services";

  import { tr } from "../../i18n";

  /** The links the website keeps in its footer, which the app has no other place for. */
  const REPOSITORY = "https://github.com/robertbaker/spoolsync";
  const links = [
    { label: "app.about.support", href: "https://ko-fi.com/spool_sync" },
    { label: "app.about.credits", href: new URL("credits", SITE_URL).href },
    { label: "app.about.privacy", href: new URL("privacy", SITE_URL).href },
    { label: "app.about.source", href: REPOSITORY },
    { label: "app.about.license", href: `${REPOSITORY}/blob/main/LICENSE` },
    { label: "app.about.issue", href: `${REPOSITORY}/issues/new` },
  ] as const;
</script>

<section class="settings-section" aria-labelledby="about-title">
  <div class="section-intro">
    <h2 id="about-title">{tr("app.about.title")}</h2>
  </div>
  <ul>
    {#each links as link (link.href)}
      <li><a href={link.href} target="_blank" rel="noopener noreferrer">{tr(link.label)}</a></li>
    {/each}
  </ul>
  <p>
    {tr("app.about.independent", { services: allServiceNames(undefined, "or", ["Bambu Lab"]) })}
  </p>
</section>

<style>
  .settings-section {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    padding: clamp(1.1rem, 2.4vw, 1.5rem);
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1.25rem;
    margin: 0.5rem 0;
    padding: 0;
    list-style: none;
  }
  a {
    display: inline-flex;
    min-block-size: 36px;
    align-items: center;
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  p {
    margin: 0;
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.55;
  }
</style>

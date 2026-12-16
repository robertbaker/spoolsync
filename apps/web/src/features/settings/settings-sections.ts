import type { MessageKey } from "@spoolsync/web-shared/i18n";

/**
 * The Settings page, grouped. `id` is the id of each section's heading, so the quick-jump bar can
 * find it; labels reuse the section titles.
 */
export interface SettingsSectionLink {
  id: string;
  label: MessageKey;
}

export interface SettingsGroup {
  id: string;
  label: MessageKey;
  sections: readonly SettingsSectionLink[];
}

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  {
    id: "personalize",
    label: "app.set.group.personalize",
    sections: [
      { id: "appearance-title", label: "app.theme.title" },
      { id: "preferences-title", label: "app.prefs.title" },
      { id: "ai-settings-title", label: "app.ai.title" },
    ],
  },
  {
    id: "data",
    label: "app.set.group.data",
    sections: [
      { id: "storage-title", label: "app.set.storage.title" },
      { id: "saved-data-title", label: "app.set.saved.title" },
      { id: "inventory-title", label: "app.set.inv.title" },
      { id: "transfer-title", label: "app.set.transfer.title" },
      { id: "backup-title", label: "app.set.backup.title" },
    ],
  },
  {
    id: "activity",
    label: "app.set.group.activity",
    sections: [
      { id: "activity-title", label: "app.set.hist.title" },
      { id: "changelog-title", label: "app.log.title" },
    ],
  },
  {
    id: "about",
    label: "app.set.group.about",
    sections: [{ id: "about-title", label: "app.about.title" }],
  },
];

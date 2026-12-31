import base from "@r5industries/presets/oxfmt";

export default {
  ...base,
  ignorePatterns: [...base.ignorePatterns, "packages/spoolsync-cli/README.md", "**/CHANGELOG.md"],
};

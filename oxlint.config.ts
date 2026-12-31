import base from "@r5industries/presets/oxlint";

export default {
  ...base,
  rules: {
    ...base.rules,
    // `x == null` is the intended test for null or undefined.
    eqeqeq: ["warn", "always", { null: "ignore" }],
  },
};

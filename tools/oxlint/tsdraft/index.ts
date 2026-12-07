import { eslintCompatPlugin } from "@oxlint/plugins";

import { timeLimitRule } from "./time-limit.ts";

/** This repository's own rules, beside the vendored anti-slop ones. */
const tsdraftPlugin = eslintCompatPlugin({
  meta: { name: "tsdraft" },
  rules: {
    "time-limit": timeLimitRule,
  },
});

export default tsdraftPlugin;

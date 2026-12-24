// The retro website client: plain ES5, no framework, no build step.
// Each module exports a source string; they are joined into one closure.

import { CORE } from "./site/core.js";
import { HOME } from "./site/home.js";
import { EXPLORE } from "./site/explore.js";
import { SOLO } from "./site/solo.js";
import { SHOP } from "./site/shop.js";
import { ACCOUNT } from "./site/account.js";
import { AUTH } from "./site/auth.js";
import { ADMIN } from "./site/admin.js";
import { SITE_MAIN } from "./site/main.js";

export const SITE_CLIENT = [
  "(function () {",
  CORE,
  HOME,
  EXPLORE,
  SOLO,
  SHOP,
  ACCOUNT,
  AUTH,
  ADMIN,
  SITE_MAIN,
  "})();",
].join("\n");

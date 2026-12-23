// The retro client: plain ES5, no framework, no build step. Served as one HTML
// page so a 3DS (or any old browser) can play the same rooms over WebSocket.
// Two zones: the top screen shows the state, the bottom screen holds the buttons.
//
// The client is split into ES5 libs under ./modules/. Each file exports a
// source string; they are joined here inside one closure, so they share state
// and every function declaration hoists across the whole script.

import { CORE } from "./modules/core.js";
import { DEVICE } from "./modules/device.js";
import { PAINT } from "./modules/paint.js";
import { STAGE } from "./modules/stage.js";
import { NET } from "./modules/net.js";
import { TOP } from "./modules/top.js";
import { BOTTOM } from "./modules/bottom.js";
import { MAIN } from "./modules/main.js";

export const RETRO_CLIENT = [
  "(function () {",
  CORE,
  DEVICE,
  PAINT,
  STAGE,
  NET,
  TOP,
  BOTTOM,
  MAIN,
  "})();",
].join("\n");

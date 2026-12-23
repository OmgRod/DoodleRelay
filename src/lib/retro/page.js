import { RETRO_CLIENT } from "./client.js";
import { SUGGESTIONS, SUBJECTS, ACTIONS, TWISTS } from "../relay/prompts.js";

/**
 * The whole retro page in one response: no bundler, no framework, nothing an
 * old browser has to parse. Two fixed zones — the top screen shows the state,
 * the bottom screen holds the buttons.
 */
export function renderRetroPage({ origin }) {
  const boot = JSON.stringify({
    appId: "",
    origin: origin || "",
    promptBank: { suggestions: SUGGESTIONS, subjects: SUBJECTS, actions: ACTIONS, twists: TWISTS },
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=320">
<title>Doodle Relay</title>
<style>
html,body{margin:0;padding:0;width:320px;background:#FAFAFF;color:#2C2249;font-family:Arial,Helvetica,sans-serif;font-size:12px}
#top{height:208px;overflow:hidden;background:#2C2249;color:#FAFAFF;padding:6px 8px}
#bottom{height:216px;overflow:hidden;padding:6px 8px}
.bar{font-size:10px;font-weight:bold;letter-spacing:1px;opacity:0.7;height:14px}
#roomLabel{float:left}
#phaseLabel{float:right}
.status{font-size:15px;font-weight:bold;line-height:1.2;height:36px;overflow:hidden;margin-top:2px}
.sub{font-size:10px;line-height:1.3;height:14px;overflow:hidden;opacity:0.75}
#board{display:none;margin-top:2px;background:#FAFAFF}
#list{display:none;height:104px;overflow:auto;margin-top:2px;background:#FAFAFF;color:#2C2249;padding:3px}
.line{font-size:11px;line-height:1.35;padding:1px 0;border-bottom:1px solid #E7E4F2}
.line.last{font-weight:bold}
.players{font-size:10px;opacity:0.75;height:14px;overflow:hidden;margin-top:2px}
.pad{padding:0}
.label{font-size:10px;font-weight:bold;letter-spacing:1px;opacity:0.55;margin-bottom:4px}
.field{display:block;width:286px;font-size:14px;padding:6px;border:1px solid #2C2249;background:#FFFFFF;color:#2C2249;margin-bottom:6px}
.btn{display:block;width:100%;padding:7px 0;border:0;background:#2C2249;color:#FAFAFF;font-family:inherit;font-size:13px;font-weight:bold;margin-bottom:5px}
.btn.alt{background:#E7E4F2;color:#2C2249}
.wait{font-size:12px;font-weight:bold;color:#2C2249;opacity:0.6;padding:10px 0}
.pad-canvas{display:block;margin:0 auto 2px auto;background:#FFFFFF;border:1px solid #2C2249}
.row{padding:0}
.dot{float:left;width:30px;height:20px;border:2px solid #E7E4F2;margin-right:2px;padding:0}
.dot.on{border-color:#2C2249}
.mini{float:left;padding:4px 7px;border:0;background:#E7E4F2;color:#2C2249;font-family:inherit;font-size:11px;font-weight:bold;margin-right:3px;margin-bottom:3px}
.mini.on,.mini.go{background:#FF488A;color:#FFFFFF}
.mini.num{padding:4px 4px;margin-right:2px}
.mini.off{background:#F4F2FA;color:#A9A3BC}
.row{margin-bottom:2px}
.btn.off{background:#C9C3DC}
.label .tag{float:right;font-weight:normal;opacity:0.8}
.clear{clear:both;height:0;font-size:0}
</style>
</head>
<body>
<div id="top">
  <div class="bar"><span id="roomLabel">NO ROOM</span><span id="phaseLabel"></span><div class="clear"></div></div>
  <div id="status" class="status">Loading…</div>
  <div id="sub" class="sub"></div>
  <canvas id="board" width="296" height="112"></canvas>
  <div id="list"></div>
  <div id="players" class="players"></div>
</div>
<div id="bottom"><div id="controls"></div></div>
<script>window.__RELAY__ = ${boot};</script>
<script>${RETRO_CLIENT}</script>
</body>
</html>`;
}
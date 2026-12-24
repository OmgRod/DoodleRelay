import { RETRO_CLIENT } from "./client.js";
import { SUGGESTIONS, SUBJECTS, ACTIONS, TWISTS } from "../relay/prompts.js";
import { renderRetroSite } from "./site.js";

const UMAMI_WEBSITE_ID = import.meta.env.VITE_UMAMI_WEBSITE_ID || "";

function readQuery(search, key) {
  const query = String(search || "").replace(/^\?/, "");
  for (const part of query.split("&")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq) === key) {
      try {
        return decodeURIComponent(part.slice(eq + 1).replace(/\+/g, " "));
      } catch {
        return part.slice(eq + 1);
      }
    }
  }
  return "";
}

/**
 * The whole retro page in one response: no bundler, no framework, nothing an
 * old browser has to parse. Two fixed zones sized to the 3DS screens at 320px
 * wide: the top screen (5:3) is 192px tall and shows the state, the bottom
 * touch screen (4:3) is 240px tall and holds the buttons.
 */
function renderGamePage({ origin, room, quick }) {
  const boot = JSON.stringify({
    appId: "",
    origin: origin || "",
    room: room || "",
    quick: !!quick,
    umami: UMAMI_WEBSITE_ID,
    promptBank: { suggestions: SUGGESTIONS, subjects: SUBJECTS, actions: ACTIONS, twists: TWISTS },
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=320">
<title>Doodle Relay</title>
<style>
html,body{margin:0;padding:0;width:320px;background:#FAFAFF;color:#2C2249;font-family:Arial,Helvetica,sans-serif;font-size:12px;-webkit-text-size-adjust:none}
#top{position:relative;width:320px;height:192px;overflow:hidden;background:#2C2249;color:#FAFAFF;padding:6px 8px;box-sizing:border-box}
#bottom{position:relative;width:320px;height:240px;overflow:hidden;background:#FAFAFF;padding:5px 8px;box-sizing:border-box}
.bar{font-size:10px;font-weight:bold;letter-spacing:1px;line-height:14px;height:14px;opacity:0.7}
#roomLabel{float:left}
#phaseLabel{float:right}
.status{font-size:15px;font-weight:bold;line-height:1.15;height:34px;overflow:hidden;margin-top:2px}
.sub{font-size:10px;line-height:14px;height:14px;overflow:hidden;opacity:0.75}
#board{display:none;margin-top:4px;background:#FAFAFF;border:0}
#list{display:none;height:106px;overflow:auto;margin-top:4px;background:#FAFAFF;color:#2C2249;padding:4px 6px;box-sizing:border-box}
.line{font-size:11px;line-height:1.4;padding:2px 0;border-bottom:1px solid #E7E4F2}
.line.last{font-weight:bold}
.players{font-size:10px;line-height:14px;height:14px;overflow:hidden;opacity:0.75;margin-top:2px}
.pad{padding:0}
.label{font-size:10px;font-weight:bold;letter-spacing:1px;opacity:0.55;margin-bottom:4px}
.label .tag{float:right;font-weight:normal;opacity:0.8}
.field{display:block;width:100%;font-size:14px;padding:6px 7px;border:1px solid #2C2249;background:#FFFFFF;color:#2C2249;margin:0 0 6px 0;box-sizing:border-box}
.btn{display:block;width:100%;padding:7px 0;border:0;background:#2C2249;color:#FAFAFF;font-family:inherit;font-size:13px;font-weight:bold;letter-spacing:0.3px;margin:0 0 5px 0;cursor:pointer}
.btn.alt{background:#E7E4F2;color:#2C2249;border:1px solid #D6D0E8}
.btn.off{background:#C9C3DC}
.wait{font-size:12px;font-weight:bold;color:#2C2249;opacity:0.6;padding:10px 0}
.pad-canvas{display:block;margin:0 auto 3px auto;background:#FFFFFF;border:1px solid #2C2249;touch-action:none}
.row{padding:0;margin-bottom:3px}
.dot{float:left;width:30px;height:18px;border:2px solid #E7E4F2;margin:0 2px 0 0;padding:0;cursor:pointer}
.dot.on{border-color:#2C2249}
.mini{float:left;padding:3px 7px;border:0;background:#E7E4F2;color:#2C2249;font-family:inherit;font-size:11px;font-weight:bold;margin:0 3px 3px 0;cursor:pointer}
.mini.on,.mini.go{background:#FF488A;color:#FFFFFF}
.mini.num{padding:3px 5px;margin-right:2px}
.mini.off{background:#F4F2FA;color:#A9A3BC}
.clear{clear:both;height:0;font-size:0}
#list .rslide{height:154px;overflow:hidden;text-align:center}
.rhead{font-size:10px;font-weight:bold;letter-spacing:1px;opacity:0.65;line-height:13px;margin:0 0 2px 0}
.rimg{display:block;margin:0 auto 2px auto;max-width:100%}
.rtext{font-size:13px;font-weight:bold;line-height:1.25;padding:3px 2px}
.rsub{font-size:11px;line-height:1.3;padding:2px}
.rdots{position:absolute;right:8px;bottom:5px;font-size:9px;font-weight:bold;opacity:0.6}
#roomLabel a{color:#FAFAFF;text-decoration:none}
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

export function renderRetroPage({ origin, path = "/retro", search = "" }) {
  const pathname = String(path || "/retro");

  if (pathname === "/retro/quick") {
    return renderGamePage({ origin, quick: true });
  }

  let room = "";
  const roomMatch = pathname.match(/^\/retro\/room\/([^/]+)\/?$/);
  if (roomMatch) room = decodeURIComponent(roomMatch[1] || "");
  if (!room) room = readQuery(search, "room");

  if (room) return renderGamePage({ origin, room });

  return renderRetroSite({ path: pathname, search, origin });
}

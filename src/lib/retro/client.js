// The retro client: plain ES5, no framework, no build step. Served as one HTML
// page so a 3DS (or any old browser) can play the same rooms over WebSocket.
// Two zones: the top screen shows the state, the bottom screen holds the buttons.

export const RETRO_CLIENT = `
(function () {
  var PALETTE = ["#2C2249", "#FF488A", "#FF923E", "#FFCE48", "#2ED598", "#4298ED", "#A35BE0", "#FAFAFF"];
  var SIZES = [0.007, 0.015, 0.028];
  var MODES = [["normal", "Normal"], ["score", "Score"], ["animation", "Animation"]];
  var DRAW_TIMES = [60, 90, 120];
  var PAD_W = 240;
  var PAD_H = 120;
  var BOARD_W = 296;
  var BOARD_H = 112;
  var MAX_PROMPT_HISTORY = 250;

  var CFG = window.__RELAY__ || {};
  var BANK = CFG.promptBank || {
    suggestions: ["A cat wearing a party hat", "A penguin on a skateboard", "A dragon who is late for work"],
    subjects: ["A cat", "A dog", "A penguin", "A robot"],
    actions: ["wearing a party hat", "on a skateboard", "at a tea party"],
    twists: ["", ", dramatically", ", on Mars"]
  };

  var room = cleanCode(readParam("room"));
  var name = "";
  var connId = randomId();
  var ws = null;
  var mq = null;
  var mode = "room";
  var waiting = 0;
  var state = null;
  var assignment = null;
  var uiKey = "";
  var padKey = "";
  var prevStage = "";
  var stateSig = "";
  var submittedKey = "";
  var hostDeclared = false;
  var strokes = [];
  var current = null;
  var painting = false;
  var color = 0;
  var size = 1;
  var notice = "";
  var kicked = false;
  var reconnectTimer = null;
  var promptHistory = [];

  function el(id) { return document.getElementById(id); }
  function now() { return new Date().getTime(); }

  function readParam(key) {
    var query = window.location.search || "";
    if (query.charAt(0) === "?") query = query.substring(1);
    var parts = query.split("&");
    for (var i = 0; i < parts.length; i++) {
      var eq = parts[i].indexOf("=");
      if (eq < 0) continue;
      if (parts[i].substring(0, eq) === key) return decodeURIComponent(parts[i].substring(eq + 1));
    }
    return "";
  }

  function cleanCode(raw) {
    var up = String(raw || "").toUpperCase();
    var out = "";
    for (var i = 0; i < up.length; i++) {
      var c = up.charAt(i);
      if ((c >= "A" && c <= "Z") || (c >= "0" && c <= "9")) out += c;
    }
    if (out.length === 8) out = out.substring(0, 4) + "-" + out.substring(4);
    return out;
  }

  function randomId() {
    var chars = "abcdef0123456789";
    var out = "";
    for (var i = 0; i < 32; i++) {
      if (i === 8 || i === 12 || i === 16 || i === 20) out += "-";
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  function trimStr(value) {
    var s = String(value === null || value === undefined ? "" : value);
    var a = 0;
    var b = s.length;
    while (a < b && s.charCodeAt(a) <= 32) a++;
    while (b > a && s.charCodeAt(b - 1) <= 32) b--;
    return s.substring(a, b);
  }

  function esc(value) {
    var s = String(value === null || value === undefined ? "" : value);
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === "&") out += "&amp;";
      else if (c === "<") out += "&lt;";
      else if (c === ">") out += "&gt;";
      else if (c === '"') out += "&quot;";
      else out += c;
    }
    return out;
  }

  function bindNode(node, evt, fn) {
    if (!node) return;
    if (node.addEventListener) node.addEventListener(evt, fn, false);
    else if (node.attachEvent) node.attachEvent("on" + evt, fn);
  }

  function bind(id, evt, fn) { bindNode(el(id), evt, fn); }

  function saveName(value) {
    try { window.localStorage.setItem("relayName", value); } catch (e) { /* ignore */ }
  }

  function readSavedName() {
    try { return trimStr(window.localStorage.getItem("relayName") || ""); } catch (e) { return ""; }
  }

  function pickOne(arr) {
    if (!arr || !arr.length) return "";
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function generateSuggestion() {
    if (Math.random() < 0.15) return pickOne(BANK.suggestions);
    return pickOne(BANK.subjects) + " " + pickOne(BANK.actions) + pickOne(BANK.twists);
  }

  function randomSuggestion(exclude) {
    for (var i = 0; i < 30; i++) {
      var pick = generateSuggestion();
      if (pick !== exclude && promptHistory.indexOf(pick) < 0) {
        promptHistory.push(pick);
        if (promptHistory.length > MAX_PROMPT_HISTORY) promptHistory.shift();
        return pick;
      }
    }
    return generateSuggestion();
  }

  function copyStrokes(list) {
    var out = [];
    if (!list || !list.length) return out;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s || !s.p) continue;
      var st = { c: s.c, s: s.s, p: s.p.slice(0) };
      if (s.hex) st.hex = s.hex;
      out.push(st);
    }
    return out;
  }

  function send(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  function mqSend(msg) {
    if (mq && mq.readyState === 1) mq.send(JSON.stringify(msg));
  }

  function postRooms(callback) {
    var done = false;
    function finish(data) {
      if (done) return;
      done = true;
      callback(data);
    }
    var xhr = null;
    try { xhr = new XMLHttpRequest(); } catch (e) { xhr = null; }
    if (xhr) {
      xhr.open("POST", "/api/relay/rooms", true);
      try { xhr.setRequestHeader("Content-Type", "application/json"); } catch (e2) { /* ignore */ }
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        var data = null;
        try { data = JSON.parse(xhr.responseText || "{}"); } catch (e3) { data = null; }
        finish(xhr.status >= 200 && xhr.status < 300 ? data : null);
      };
      xhr.onerror = function () { finish(null); };
      try { xhr.send("{}"); } catch (e4) { finish(null); }
      return;
    }
    if (window.fetch) {
      window.fetch("/api/relay/rooms", { method: "POST" })
        .then(function (res) { return res.json(); })
        .then(function (data) { finish(data); })
        ["catch"](function () { finish(null); });
      return;
    }
    finish(null);
  }

  /* ---------------- palette paint ---------------- */

  function paint(ctx, list, w, h, ar) {
    if (!ctx) return;
    ctx.fillStyle = "#FAFAFF";
    ctx.fillRect(0, 0, w, h);
    var ratio = Number(ar);
    if (!ratio || ratio <= 0) ratio = 4 / 3;
    var bw = w;
    var bh = h;
    var bx = 0;
    var by = 0;
    if (Math.abs(w / h - ratio) > 0.02) {
      if (ratio > w / h) {
        bh = w / ratio;
        by = (h - bh) / 2;
      } else {
        bw = h * ratio;
        bx = (w - bw) / 2;
      }
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    list = list || [];
    for (var i = 0; i < list.length; i++) {
      var st = list[i];
      if (!st || !st.p || st.p.length < 2) continue;
      var col = typeof st.hex === "string" && st.hex ? st.hex : (PALETTE[st.c] || PALETTE[0]);
      var sz = (typeof st.s === "number" && SIZES[st.s] !== undefined) ? SIZES[st.s] : SIZES[1];
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = Math.max(1.5, sz * bw);
      if (st.p.length === 2) {
        ctx.beginPath();
        if (ctx.arc) ctx.arc(bx + st.p[0] * bw, by + st.p[1] * bh, ctx.lineWidth / 2, 0, Math.PI * 2);
        else ctx.rect(bx + st.p[0] * bw, by + st.p[1] * bh, 1, 1);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(bx + st.p[0] * bw, by + st.p[1] * bh);
      for (var j = 2; j < st.p.length; j += 2) {
        ctx.lineTo(bx + st.p[j] * bw, by + st.p[j + 1] * bh);
      }
      ctx.stroke();
    }
  }

  function strokesToDataURL(strokes, ar) {
    var canvas = document.createElement("canvas");
    if (!canvas || !canvas.getContext) return "";
    canvas.width = 240;
    canvas.height = 180;
    var ctx = canvas.getContext("2d");
    paint(ctx, strokes || [], 240, 180, ar);
    try { return canvas.toDataURL(); } catch (e) { return ""; }
  }

  function paintPad() {
    var canvas = el("pad");
    if (!canvas || !canvas.getContext) return;
    paint(canvas.getContext("2d"), strokes, PAD_W, PAD_H, PAD_W / PAD_H);
  }

  function paintBoard(drawing, ar) {
    var canvas = el("board");
    if (!canvas || !canvas.getContext) return;
    paint(canvas.getContext("2d"), drawing || [], BOARD_W, BOARD_H, ar);
  }

  /* ---------------- stage helpers ---------------- */

  function stageKey() {
    if (!state) return "";
    if (state.phase === "prompts") return "prompts:" + (assignment && assignment.kind === "draw" ? "seed" : "write");
    if (state.phase === "turn") return "turn:" + state.turn;
    if (state.phase === "reveal") return "reveal:" + (state.reveal ? state.reveal.index : 0);
    return state.phase || "";
  }

  function stageDone() {
    if (assignment && assignment.done) return true;
    return !!submittedKey && submittedKey === stageKey();
  }

  function syncStage() {
    var key = stageKey();
    if (key !== prevStage) {
      prevStage = key;
      submittedKey = "";
      color = 0;
      size = 1;
    }
  }

  function isHost() {
    return !!(state && state.you && state.you.isHost);
  }

  function seatName(seatNo) {
    if (!state || !state.seats) return "Someone";
    for (var i = 0; i < state.seats.length; i++) {
      if (state.seats[i].seat === seatNo) return state.seats[i].name || "Someone";
    }
    return "Someone";
  }

  function seatsText() {
    if (!state || !state.seats) return "";
    var out = [];
    for (var i = 0; i < state.seats.length; i++) {
      var seat = state.seats[i];
      var label = esc(seat.name || "?");
      if (seat.isHost) label += "*";
      if (seat.isBot) label += "[B]";
      if (seat.done) label += "+";
      out.push(label);
    }
    return out.join(" \u00b7 ");
  }

  function seatsLobbySig() {
    if (!state || !state.seats) return "";
    var out = [];
    for (var i = 0; i < state.seats.length; i++) {
      var s = state.seats[i];
      out.push(String(s.seat) + (s.isBot ? "b" : "h") + (s.name || ""));
    }
    return out.join(",");
  }

  function settingsOf() {
    var s = (state && state.settings) || {};
    return {
      drawSeconds: Number(s.drawSeconds) || 60,
      guessSeconds: Number(s.guessSeconds) || 45,
      closingStep: !!s.closingStep
    };
  }

  function words(text) {
    var raw = String(text || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(" ");
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      if (raw[i].length > 2) out.push(raw[i]);
    }
    return out;
  }

  function verdictFor(book) {
    var pages = (book && book.pages) || [];
    var first = null;
    var last = null;
    var i;
    for (i = 0; i < pages.length; i++) {
      if (pages[i].kind === "prompt") { first = pages[i]; break; }
    }
    for (i = pages.length - 1; i >= 0; i--) {
      if (pages[i].kind === "guess") { last = pages[i]; break; }
    }
    if (state && state.mode === "animation" && !last) {
      return { title: "The loop closes", body: pages.length + " frames of suspicious motion." };
    }
    if (!last) return { title: "Nobody got that far", body: "The book stopped early. Bold." };
    var origin = words(first && first.text);
    var lastWords = words(last.text);
    var kept = false;
    for (i = 0; i < lastWords.length; i++) {
      if (origin.indexOf(lastWords[i]) >= 0) { kept = true; break; }
    }
    if (kept) return { title: "Still recognisable!", body: "The chain survived \u2014 barely." };
    return { title: "A brand new species", body: "The original prompt is now a distant ancestor." };
  }

  function revealHtml(book) {
    if (!book || !book.pages) return "";
    var html = "";
    for (var i = 0; i < book.pages.length; i++) {
      var page = book.pages[i];
      var who = seatName(page.seat);
      var action = page.kind === "prompt" ? "wrote the prompt" : (page.kind === "draw" ? "drew this" : "guessed");
      var last = i === book.pages.length - 1;
      html += '<div class="line' + (last ? " last" : "") + '">'
        + (i + 1) + ". " + esc(who) + " " + action;
      if (page.kind === "draw") {
        var dataUrl = strokesToDataURL(page.drawing || page.strokes, page.ar);
        html += dataUrl
          ? '<br><img src="' + dataUrl + '" width="112" height="84" style="border:1px solid #2C2249">'
          : "<br>[ drawing ]";
      } else {
        html += '<br>\u201c' + esc(page.text || "\u2014") + '\u201d';
      }
      html += "</div>";
    }
    if (state && state.mode === "score" && state.lastScores && state.lastScores.deltas) {
      html += '<div class="line">Points: ';
      var deltas = state.lastScores.deltas;
      for (var d = 0; d < deltas.length; d++) {
        var row = deltas[d];
        html += esc(seatName(row.seat)) + " +" + (Number(row.points) || 0) + " (" + (Number(row.total) || 0) + ") ";
      }
      html += "</div>";
    }
    var verdict = verdictFor(book);
    html += '<div class="line last">' + esc(verdict.title) + " \u2014 " + esc(verdict.body) + "</div>";
    return html;
  }

  /* ---------------- connection ---------------- */

  function openActor(actor, roomId, handlers) {
    if (!window.WebSocket) {
      handlers.fail("This browser cannot hold a live game connection.");
      return;
    }
    var actorPath = actor === "RelayRoom" ? "relay" : actor === "Matchmaker" ? "matchmaker" : actor.toLowerCase();
    var wsUrl = (window.location.protocol === "https:" ? "wss:" : "ws:") + "//" + window.location.host + "/api/actors/" + actorPath + "/" + roomId;
    var socket = new WebSocket(wsUrl);
    socket.onopen = function () { handlers.open(socket); };
    socket.onmessage = function (event) {
      var msg = null;
      try { msg = JSON.parse(event.data); } catch (e) { return; }
      if (msg && msg.type) handlers.message(msg);
    };
    socket.onclose = function () { handlers.close(); };
    socket.onerror = function () { handlers.fail("WebSocket connection failed."); };
  }

  function scheduleReconnect() {
    if (!room || reconnectTimer) return;
    reconnectTimer = setTimeout(function () {
      reconnectTimer = null;
      if (room && !ws) connect();
    }, 2000);
  }

  function connect() {
    if (!room) return;
    notice = "";
    kicked = false;
    hostDeclared = false;
    stateSig = "";
    prevStage = "";
    submittedKey = "";
    padKey = "";
    state = null;
    assignment = null;
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (ws) {
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.close();
      } catch (e) { /* ignore */ }
      ws = null;
    }
    draw();
    openActor("RelayRoom", room, {
      fail: function (text) {
        notice = text;
        draw();
      },
      open: function (socket) {
        ws = socket;
        notice = "";
        send({ type: "sync" });
        if (name) send({ type: "join", name: name });
        draw();
      },
      message: function (msg) {
        if (msg.type === "state") {
          var next = msg.state || null;
          var sig = next ? (next.phase + ":" + next.turn) : "";
          var changed = sig !== stateSig;
          if (changed) stateSig = sig;
          state = next;
          if (msg.assignment !== undefined) assignment = msg.assignment;
          else if (next && next.assignment !== undefined) assignment = next.assignment;
          else if (changed) assignment = null;
          syncStage();
          declareHost();
          draw();
        } else if (msg.type === "assignment") {
          assignment = msg.assignment || null;
          syncStage();
          draw();
        } else if (msg.type === "error") {
          if (msg.code === "room_not_found") {
            kicked = true;
            notice = "That room does not exist.";
            if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
            if (ws) {
              try { ws.onclose = null; ws.onerror = null; ws.close(); } catch (e) { /* ignore */ }
              ws = null;
            }
            room = "";
            state = null;
            assignment = null;
            prevStage = "";
            submittedKey = "";
            padKey = "";
            draw();
            return;
          }
          notice = msg.message || "Something went wrong.";
          draw();
        }
      },
      close: function () {
        ws = null;
        if (kicked) { kicked = false; return; }
        if (!room) { draw(); return; }
        notice = "Connection lost. Reconnecting\u2026";
        draw();
        scheduleReconnect();
      }
    });
  }

  function quickJoin() {
    mode = "quick";
    waiting = 0;
    notice = "";
    draw();
    openActor("Matchmaker", "quickjoin", {
      fail: function (text) {
        mode = "room";
        notice = text;
        draw();
      },
      open: function (socket) {
        mq = socket;
        mqSend({ type: "join" });
        draw();
      },
      message: function (msg) {
        if (msg.type === "waiting") {
          waiting = Number(msg.count) || 0;
          draw();
        } else if (msg.type === "matched" && msg.code) {
          stopQuick();
          room = cleanCode(msg.code);
          connect();
          draw();
        }
      },
      close: function () { mq = null; }
    });
  }

  function stopQuick() {
    if (mq) {
      try { mq.close(); } catch (e) { /* ignore */ }
      mq = null;
    }
    mode = "room";
  }

  function createRoom() {
    mode = "room";
    notice = "";
    draw();
    postRooms(function (data) {
      if (!data || !data.code) {
        notice = "Could not create a room.";
        draw();
        return;
      }
      room = cleanCode(data.code);
      connect();
      draw();
    });
  }

  // Bots use the room's built-in drawings when a retro device hosts, and the
  // modern host (if signed in with the AI permission) enables AI doodles.
  function declareHost() {
    if (hostDeclared || !state || !state.you || !state.you.isHost) return;
    hostDeclared = true;
    send({ type: "bot_ai", enabled: false });
  }

  /* ---------------- drawing ---------------- */

  function padPoint(ev) {
    var canvas = el("pad");
    if (!canvas) return null;
    var rect = canvas.getBoundingClientRect
      ? canvas.getBoundingClientRect()
      : { left: 0, top: 0, width: PAD_W, height: PAD_H };
    var cx = 0;
    var cy = 0;
    if (ev.touches && ev.touches.length) {
      cx = ev.touches[0].clientX;
      cy = ev.touches[0].clientY;
    } else if (ev.changedTouches && ev.changedTouches.length) {
      cx = ev.changedTouches[0].clientX;
      cy = ev.changedTouches[0].clientY;
    } else {
      cx = ev.clientX;
      cy = ev.clientY;
    }
    var w = rect.width || PAD_W;
    var h = rect.height || PAD_H;
    var x = (cx - rect.left) / w;
    var y = (cy - rect.top) / h;
    if (x < 0) x = 0;
    if (x > 1) x = 1;
    if (y < 0) y = 0;
    if (y > 1) y = 1;
    return { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
  }

  function padDown(ev) {
    if (ev.preventDefault) ev.preventDefault();
    if (stageDone()) return;
    var p = padPoint(ev);
    if (!p) return;
    current = { c: color, s: size, p: [p.x, p.y] };
    strokes.push(current);
    painting = true;
    paintPad();
  }

  function padMove(ev) {
    if (!painting || !current) return;
    if (ev.preventDefault) ev.preventDefault();
    var p = padPoint(ev);
    if (!p) return;
    var n = current.p.length;
    var lx = current.p[n - 2];
    var ly = current.p[n - 1];
    var dx = p.x - lx;
    var dy = p.y - ly;
    if (dx * dx + dy * dy < 0.000012) return;
    if (n > 3000) return;
    current.p.push(p.x, p.y);
    paintPad();
  }

  function padUp(ev) {
    if (!painting) return;
    if (ev && ev.preventDefault) ev.preventDefault();
    painting = false;
    current = null;
    paintPad();
    if (strokes.length) {
      send({ type: "draft", strokes: strokes, ar: PAD_W / PAD_H });
    }
  }

  function wirePad() {
    var canvas = el("pad");
    if (!canvas) return;
    bindNode(canvas, "touchstart", padDown);
    bindNode(canvas, "touchmove", padMove);
    bindNode(canvas, "touchend", padUp);
    bindNode(canvas, "mousedown", padDown);
    bindNode(canvas, "mousemove", padMove);
    bindNode(canvas, "mouseup", padUp);
    bindNode(canvas, "mouseout", padUp);
    paintPad();
  }

  function syncPadStrokes() {
    var key = stageKey();
    if (key === padKey) return;
    padKey = key;
    strokes = [];
    if (!assignment) return;
    var source = (assignment.mine && assignment.mine.length) ? assignment.mine : assignment.draft;
    if (source && source.length) strokes = copyStrokes(source);
  }

  function renderDrawPad(box) {
    syncPadStrokes();
    var html = '<div class="pad">'
      + '<canvas id="pad" class="pad-canvas" width="' + PAD_W + '" height="' + PAD_H + '"></canvas>'
      + '<div class="row">';
    for (var i = 0; i < PALETTE.length; i++) {
      html += '<button class="dot' + (color === i ? " on" : "") + '" data-c="' + i + '" style="background:' + PALETTE[i] + '"></button>';
    }
    html += '<div class="clear"></div></div>';
    html += '<div class="row">';
    var sizeLabels = ["Thin", "Med", "Thick"];
    for (i = 0; i < sizeLabels.length; i++) {
      html += '<button class="mini' + (size === i ? " on" : "") + '" data-size="' + i + '">' + sizeLabels[i] + '</button>';
    }
    html += '<button id="undoBtn" class="mini">Undo</button>'
      + '<button id="clearBtn" class="mini">Clear</button>'
      + '<div class="clear"></div></div>';
    html += '<button id="doneBtn" class="btn">Done drawing</button>'
      + '</div>';
    box.innerHTML = html;
    wirePad();
    var buttons = box.getElementsByTagName("button");
    for (var j = 0; j < buttons.length; j++) {
      (function (node) {
        var cval = node.getAttribute("data-c");
        if (cval !== null) {
          bindNode(node, "click", function () {
            color = parseInt(cval, 10) || 0;
            var all = box.getElementsByTagName("button");
            for (var k = 0; k < all.length; k++) {
              if (all[k].getAttribute("data-c") !== null) all[k].className = "dot";
            }
            node.className = "dot on";
          });
          return;
        }
        var sval = node.getAttribute("data-size");
        if (sval !== null) {
          bindNode(node, "click", function () {
            var nextSize = parseInt(sval, 10);
            if (isNaN(nextSize) || nextSize < 0 || nextSize > 2) nextSize = 1;
            size = nextSize;
            var all2 = box.getElementsByTagName("button");
            for (var k2 = 0; k2 < all2.length; k2++) {
              if (all2[k2].getAttribute("data-size") !== null) all2[k2].className = "mini";
            }
            node.className = "mini on";
          });
        }
      })(buttons[j]);
    }
    bind("undoBtn", "click", function () {
      if (!strokes.length) return;
      strokes = strokes.slice(0, strokes.length - 1);
      paintPad();
    });
    bind("clearBtn", "click", function () {
      strokes = [];
      paintPad();
      send({ type: "draft", strokes: strokes, ar: PAD_W / PAD_H });
    });
    bind("doneBtn", "click", function () {
      submittedKey = stageKey();
      send({
        type: "submit_drawing",
        strokes: strokes,
        ar: PAD_W / PAD_H,
        turn: state && state.turn !== undefined ? state.turn : 0
      });
      draw();
    });
  }

  /* ---------------- top screen ---------------- */

  function phaseHead() {
    if (!state) return "";
    if (state.phase === "lobby") return "LOBBY";
    if (state.phase === "prompts") {
      return (state.mode === "animation" || (assignment && assignment.kind === "draw")) ? "FRAME 1" : "PROMPTS";
    }
    if (state.phase === "turn") return assignment && assignment.kind === "guess" ? "GUESS" : "DRAW";
    if (state.phase === "reveal") return "REVEAL";
    return "";
  }

  function timeLeft() {
    var deadline = (assignment && assignment.deadline) || (state && state.deadline) || 0;
    if (!deadline) return "";
    var left = Math.round((deadline - now()) / 1000);
    if (left < 0) left = 0;
    return "\u00b7 " + left + "s";
  }

  function renderTop() {
    var statusText = "";
    var subText = "";
    var board = el("board");
    var list = el("list");
    var players = el("players");

    board.style.display = "none";
    list.style.display = "none";
    el("roomLabel").innerHTML = mode === "quick" ? "QUICK JOIN" : (room ? esc(room) : "NO ROOM");
    el("phaseLabel").innerHTML = state ? phaseHead() + " " + timeLeft() : "";

    if (!state) {
      players.innerHTML = "";
      if (mode === "quick") {
        statusText = "Finding a room\u2026";
        subText = waiting > 1 ? waiting + " players waiting" : "You are first in the queue";
      } else {
        statusText = room ? "Joining the room\u2026" : "Enter a room code";
        subText = room ? "" : "Or let Quick Join find players for you";
      }
    } else {
      players.innerHTML = seatsText();
      var you = state.you;
      var settings = settingsOf();
      var joined = !!(you && you.name);
      var modeLabel = "Normal";
      for (var m = 0; m < MODES.length; m++) {
        if (MODES[m][0] === state.mode) modeLabel = MODES[m][1];
      }
      var settingsText = modeLabel + " \u00b7 " + settings.drawSeconds + "s draw \u00b7 closing " + (settings.closingStep ? "on" : "off");

      if (!joined) {
        statusText = "What should we call you?";
        subText = "Type a name below to join the room.";
      } else if (state.phase === "lobby") {
        statusText = "Room " + room;
        subText = state.seats.length + " in the lobby \u2014 " + (you.isHost ? "you are the host" : "waiting for the host") + " \u00b7 " + settingsText;
      } else if (state.phase === "prompts") {
        if (assignment && assignment.kind === "draw") {
          if (stageDone()) {
            statusText = "Frame locked in";
            subText = "Waiting for the other first frames.";
            var seedShown = (assignment.mine && assignment.mine.length) ? assignment.mine : strokes;
            if (seedShown && seedShown.length) {
              board.style.display = "block";
              paintBoard(seedShown, assignment.ar || PAD_W / PAD_H);
            }
          } else {
            statusText = "Draw the first frame";
            subText = assignment.stageValue || "Draw anything you like \u2014 it starts the loop";
          }
        } else if (stageDone()) {
          var mine = assignment && assignment.mine ? assignment.mine : "";
          statusText = mine ? "\u201c" + mine + "\u201d" : "Prompt locked in";
          subText = "Someone is about to try to draw that.";
        } else {
          statusText = "Write a prompt";
          subText = "Something silly for the next player to draw";
        }
      } else if (state.phase === "turn") {
        if (!assignment) {
          statusText = "Passing the book\u2026";
          subText = "";
        } else if (assignment.kind === "draw") {
          if (state.mode === "animation") {
            statusText = "Redraw it";
            subText = assignment.stageValue || "Copy the frame before, then move it a little";
            if (assignment.reference && assignment.reference.length) {
              board.style.display = "block";
              paintBoard(assignment.reference, assignment.ar || 4 / 3);
            }
          } else if (stageDone()) {
            statusText = "Draw this";
            subText = "Doodle sent \u2014 waiting for the others.";
            var ownShown = (assignment.mine && assignment.mine.length) ? assignment.mine : strokes;
            if (ownShown && ownShown.length) {
              board.style.display = "block";
              paintBoard(ownShown, assignment.ar || PAD_W / PAD_H);
            }
          } else {
            statusText = "Draw: " + (assignment.prompt || "anything");
            subText = assignment.stageLabel || "Draw this";
          }
        } else {
          board.style.display = "block";
          paintBoard(assignment.drawing || [], assignment.ar || 4 / 3);
          statusText = "What is this drawing?";
          subText = stageDone() ? "Guess sent" : "Type your guess below";
        }
      } else if (state.phase === "reveal") {
        var reveal = state.reveal;
        if (!reveal || !reveal.book) {
          statusText = "The reveal";
          subText = "";
        } else {
          statusText = "Book " + ((reveal.index || 0) + 1) + " of " + reveal.total;
          subText = "The reveal \u2014 scroll for the verdict";
          list.style.display = "block";
          list.innerHTML = revealHtml(reveal.book);
        }
      }
    }

    el("status").innerHTML = esc(statusText);
    el("sub").innerHTML = notice ? esc(notice) : esc(subText);
  }

  /* ---------------- bottom screen ---------------- */

  function waiting(text) {
    return '<div class="pad"><div class="wait">' + esc(text) + "</div></div>";
  }

  function renderBottom() {
    var box = el("controls");
    var you = state ? state.you : null;

    if (mode === "quick") {
      box.innerHTML = '<div class="pad"><div class="label">Quick Join</div>'
        + '<div class="wait">' + esc(waiting > 1 ? waiting + " players waiting\u2026" : "Looking for players\u2026") + "</div>"
        + '<button id="cancelBtn" class="btn alt">Cancel</button></div>';
      bind("cancelBtn", "click", function () {
        stopQuick();
        notice = "";
        draw();
      });
      return;
    }

    if (!room) {
      box.innerHTML = '<div class="pad">'
        + '<div class="label">Room code</div>'
        + '<input id="codeInput" class="field" type="text" value="" />'
        + '<button id="codeBtn" class="btn">Join a room</button>'
        + '<button id="quickBtn" class="btn alt">Quick Join</button>'
        + '<button id="newBtn" class="btn alt">Create a room</button></div>';
      bind("codeBtn", "click", function () {
        var node = el("codeInput");
        var value = cleanCode(node ? node.value : "");
        if (value.length !== 9) {
          notice = "That code is 8 letters and numbers.";
          draw();
          return;
        }
        room = value;
        notice = "";
        connect();
        draw();
      });
      bind("quickBtn", "click", function () { quickJoin(); });
      bind("newBtn", "click", function () { createRoom(); });
      return;
    }

    if (!state) {
      box.innerHTML = '<div class="pad"><div class="label">Room ' + esc(room) + "</div>"
        + '<button id="againBtn" class="btn">Try again</button></div>';
      bind("againBtn", "click", function () { connect(); });
      return;
    }

    if (!you || !you.name) {
      box.innerHTML = '<div class="pad"><div class="label">Your name</div>'
        + '<input id="nameInput" class="field" type="text" maxlength="16" value="' + esc(name || readSavedName()) + '" />'
        + '<button id="nameBtn" class="btn">Join room</button></div>';
      bind("nameBtn", "click", function () {
        var node = el("nameInput");
        var value = trimStr(node ? node.value : "").replace(/ +/g, " ").substring(0, 16);
        if (!value) return;
        name = value;
        saveName(name);
        send({ type: "join", name: name });
      });
      return;
    }

    if (state.phase === "lobby") {
      if (!you.isHost) {
        box.innerHTML = '<div class="pad"><div class="label">Lobby</div>'
          + '<div class="wait">Waiting for the host to start\u2026</div></div>';
        return;
      }
      var settings = settingsOf();
      var html = '<div class="pad">';
      html += '<div class="label">Mode</div><div class="row">';
      for (var i = 0; i < MODES.length; i++) {
        html += '<button class="mini' + (state.mode === MODES[i][0] ? " on" : "") + '" data-mode="' + MODES[i][0] + '">' + MODES[i][1] + "</button>";
      }
      html += '<div class="clear"></div></div>';
      html += '<div class="label">Drawing time</div><div class="row">';
      for (i = 0; i < DRAW_TIMES.length; i++) {
        html += '<button class="mini' + (settings.drawSeconds === DRAW_TIMES[i] ? " on" : "") + '" data-time="' + DRAW_TIMES[i] + '">' + DRAW_TIMES[i] + "s</button>";
      }
      html += '<div class="clear"></div></div>';
      html += '<div class="row">'
        + '<button class="mini' + (settings.closingStep ? " on" : "") + '" id="closingBtn">Closing pass: ' + (settings.closingStep ? "On" : "Off") + "</button>"
        + '<button class="mini" id="botBtn">+ Add bot</button>'
        + '<div class="clear"></div></div>';
      var bots = [];
      for (i = 0; i < state.seats.length; i++) {
        if (state.seats[i].isBot) bots.push(state.seats[i]);
      }
      if (bots.length) {
        html += '<div class="row">';
        for (i = 0; i < bots.length; i++) {
          var bname = bots[i].name || "Bot";
          if (bname.length > 8) bname = bname.substring(0, 8);
          html += '<button class="mini" data-remove-bot="' + bots[i].seat + '">- ' + esc(bname) + "</button>";
        }
        html += '<div class="clear"></div></div>';
      }
      var canStart = state.seats.length >= 2;
      html += '<button id="startBtn" class="btn' + (canStart ? "" : " off") + '">' + (canStart ? "Start game" : "Add one more player or a bot") + "</button>";
      html += "</div>";
      box.innerHTML = html;
      var buttons = box.getElementsByTagName("button");
      for (var b = 0; b < buttons.length; b++) {
        (function (node) {
          var modeVal = node.getAttribute("data-mode");
          if (modeVal !== null) {
            bindNode(node, "click", function () { send({ type: "mode", mode: modeVal }); });
            return;
          }
          var timeVal = node.getAttribute("data-time");
          if (timeVal !== null) {
            bindNode(node, "click", function () {
              var current = settingsOf();
              send({
                type: "settings",
                drawSeconds: parseInt(timeVal, 10) || 60,
                guessSeconds: current.guessSeconds,
                closingStep: current.closingStep
              });
            });
            return;
          }
          var removeVal = node.getAttribute("data-remove-bot");
          if (removeVal !== null) {
            bindNode(node, "click", function () {
              send({ type: "remove_bot", seat: parseInt(removeVal, 10) });
            });
          }
        })(buttons[b]);
      }
      bind("closingBtn", "click", function () {
        var current = settingsOf();
        send({
          type: "settings",
          drawSeconds: current.drawSeconds,
          guessSeconds: current.guessSeconds,
          closingStep: !current.closingStep
        });
      });
      bind("botBtn", "click", function () { send({ type: "add_bot" }); });
      bind("startBtn", "click", function () {
        if (state.seats.length < 2) return;
        send({ type: "start" });
      });
      return;
    }

    if (state.phase === "prompts") {
      if (assignment && assignment.kind === "draw") {
        if (stageDone()) {
          box.innerHTML = waiting("Frame locked in. Waiting for the others\u2026");
          return;
        }
        renderDrawPad(box);
        return;
      }
      if (stageDone()) {
        box.innerHTML = waiting("Prompt locked in. Waiting for the others\u2026");
        return;
      }
      box.innerHTML = '<div class="pad"><div class="label">Write a prompt to draw</div>'
        + '<input id="promptInput" class="field" type="text" maxlength="80" value="" />'
        + '<div class="row"><button id="surpriseBtn" class="mini">Surprise me</button>'
        + '<button id="promptBtn" class="mini go">Lock it in</button><div class="clear"></div></div></div>';
      bind("surpriseBtn", "click", function () {
        var node = el("promptInput");
        if (node) node.value = randomSuggestion(node.value);
      });
      bind("promptBtn", "click", function () {
        var node = el("promptInput");
        var text = trimStr(node ? node.value : "").replace(/ +/g, " ").substring(0, 80);
        if (!text) return;
        submittedKey = stageKey();
        send({ type: "prompt", text: text });
        draw();
      });
      return;
    }

    if (state.phase === "turn") {
      if (!assignment) {
        box.innerHTML = waiting("Passing the book\u2026");
        return;
      }
      if (stageDone()) {
        box.innerHTML = waiting(
          assignment.kind === "draw"
            ? "Doodle sent. Waiting for the others\u2026"
            : "Guess sent. Waiting for the others\u2026"
        );
        return;
      }
      if (assignment.kind === "draw") {
        renderDrawPad(box);
        return;
      }
      box.innerHTML = '<div class="pad"><div class="label">Type what you see</div>'
        + '<input id="guessInput" class="field" type="text" maxlength="80" value="" />'
        + '<button id="guessBtn" class="btn">Send guess</button></div>';
      bind("guessBtn", "click", function () {
        var node = el("guessInput");
        var text = trimStr(node ? node.value : "").replace(/ +/g, " ").substring(0, 80);
        if (!text) return;
        submittedKey = stageKey();
        send({ type: "submit_guess", text: text, turn: state.turn });
        draw();
      });
      return;
    }

    if (state.phase === "reveal") {
      var reveal = state.reveal || {};
      var idx = reveal.index || 0;
      var total = reveal.total || 0;
      if (!you.isHost) {
        box.innerHTML = waiting("The host is flipping through the books\u2026");
        return;
      }
      var rhtml = '<div class="pad"><div class="label">Book ' + (idx + 1) + " of " + total + "</div>";
      if (total > 1) {
        rhtml += '<div class="row">';
        for (var r = 0; r < total; r++) {
          rhtml += '<button class="mini num' + (r === idx ? " on" : "") + '" data-book="' + r + '">' + (r + 1) + "</button>";
        }
        rhtml += '<div class="clear"></div></div>';
      }
      rhtml += '<div class="row">'
        + '<button id="prevBtn" class="mini' + (idx <= 0 ? " off" : "") + '">Previous</button>'
        + '<button id="nextBtn" class="mini go">' + (idx + 1 >= total ? "Back to the lobby" : "Next book") + "</button>"
        + '<div class="clear"></div></div></div>';
      box.innerHTML = rhtml;
      bind("prevBtn", "click", function () {
        if (idx > 0) send({ type: "reveal", index: idx - 1 });
      });
      bind("nextBtn", "click", function () {
        if (idx + 1 >= total) send({ type: "next_reveal" });
        else send({ type: "reveal", index: idx + 1 });
      });
      var bookButtons = box.getElementsByTagName("button");
      for (var bi = 0; bi < bookButtons.length; bi++) {
        (function (node) {
          var value = node.getAttribute("data-book");
          if (value === null) return;
          bindNode(node, "click", function () {
            var bookIdx = parseInt(value, 10) || 0;
            if (bookIdx !== idx) send({ type: "reveal", index: bookIdx });
          });
        })(bookButtons[bi]);
      }
      return;
    }
  }

  /* ---------------- render loop ---------------- */

  function computeUiKey() {
    var you = state ? state.you : null;
    var joined = !!(you && you.name);
    var settings = settingsOf();
    var reveal = state && state.reveal;
    return [
      state ? state.phase : "-",
      state ? state.mode : "-",
      state ? state.turn : "-",
      assignment ? assignment.kind : "-",
      stageDone() ? "1" : "0",
      you ? "1" : "0",
      joined ? "1" : "0",
      you ? you.seat : "-",
      you && you.isHost ? "h" : "-",
      reveal ? reveal.index : "-",
      state && state.phase === "lobby" ? String(settings.drawSeconds) + ":" + (settings.closingStep ? "1" : "0") : "-",
      state && state.phase === "lobby" && joined ? seatsLobbySig() : "-"
    ].join("|");
  }

  function draw() {
    if (!state) {
      uiKey = "";
      renderTop();
      renderBottom();
      return;
    }
    var key = computeUiKey();
    var rebuild = key !== uiKey;
    uiKey = key;
    renderTop();
    if (rebuild) renderBottom();
  }

  setInterval(function () {
    var label = el("phaseLabel");
    if (label && state) label.innerHTML = phaseHead() + " " + timeLeft();
  }, 1000);

  setInterval(function () {
    send({ type: "sync" });
    mqSend({ type: "sync" });
  }, 3000);

  setInterval(function () {
    if (!state || !assignment || stageDone()) return;
    var drawing =
      (state.phase === "prompts" && assignment.kind === "draw") ||
      (state.phase === "turn" && assignment.kind === "draw");
    if (drawing && strokes.length) {
      send({ type: "draft", strokes: strokes, ar: PAD_W / PAD_H });
    }
  }, 4000);

  if (room) connect();
  draw();
})();
`;

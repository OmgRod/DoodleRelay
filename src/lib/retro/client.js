// The retro client: plain ES5, no framework, no build step. Served as one HTML
// page so a 3DS (or any old browser) can play the same rooms over WebSocket.
// Two zones: the top screen shows the state, the bottom screen holds the buttons.

export const RETRO_CLIENT = `
(function () {
  var PALETTE = ["#2C2249", "#FF488A", "#FF923E", "#FFCE48", "#2ED598", "#4298ED", "#A35BE0", "#FAFAFF"];
  var SIZES = [0.007, 0.015, 0.028];
  var COLORS = [0, 1, 3, 5];
  var MODES = [["normal", "Normal"], ["score", "Score"], ["animation", "Animation"]];
  var PAD_W = 240;
  var PAD_H = 132;
  var BOARD_W = 296;
  var BOARD_H = 112;

  var CFG = window.__RELAY__ || {};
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
  var stateSig = "";
  var hostDeclared = false;
  var strokes = [];
  var current = null;
  var painting = false;
  var color = 0;
  var notice = "";

  function strokesToDataURL(strokes, ar) {
    var canvas = document.createElement("canvas");
    if (!canvas || !canvas.getContext) return "";
    canvas.width = 240;
    canvas.height = 180;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#FAFAFF";
    ctx.fillRect(0, 0, 240, 180);
    paint(ctx, strokes || [], 240, 180, ar);
    try { return canvas.toDataURL(); } catch (e) { return ""; }
  }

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

  function send(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  function mqSend(msg) {
    if (mq && mq.readyState === 1) mq.send(JSON.stringify(msg));
  }

  function randomCode() {
    var alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    var out = "";
    for (var i = 0; i < 8; i++) out += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    return out.substring(0, 4) + "-" + out.substring(4);
  }

  /* ---------------- connection ---------------- */

  // Connect directly to the local actor host via WebSocket.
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

  function connect() {
    notice = "";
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
          var sig = msg.state.phase + ":" + msg.state.turn;
          if (sig !== stateSig) {
            stateSig = sig;
            assignment = null;
          }
          state = msg.state;
          declareHost();
          draw();
        } else if (msg.type === "assignment") {
          assignment = msg.assignment;
          draw();
        } else if (msg.type === "error") {
          if (msg.code === "room_not_found") {
            notice = "That room does not exist.";
            if (ws) { try { ws.close(); } catch (e) {} ws = null; }
            room = "";
            state = null;
            assignment = null;
            return;
          }
          notice = msg.message || "Something went wrong.";
          draw();
        }
      },
      close: function () {
        ws = null;
        if (!room) { draw(); return; }
        notice = "Connection lost. Reload to rejoin.";
        draw();
      }
    });
  }

  // Matchmaking: wait in the queue until it hands back a room code, then join it.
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
      try { mq.close(); } catch (e) {}
      mq = null;
    }
    mode = "room";
  }

  function createRoom() {
    mode = "room";
    notice = "";
    draw();
    if (!window.fetch) {
      notice = "This browser cannot create a room.";
      draw();
      return;
    }
    fetch("/api/relay/rooms", { method: "POST" })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data || !data.code) throw new Error("no code");
        room = cleanCode(data.code);
        connect();
        draw();
      })
      .catch(function () {
        notice = "Could not create a room.";
        draw();
      });
  }

  // A 3DS host cannot plan AI doodles, so bots draw their built-in ones at once.
  function declareHost() {
    if (hostDeclared || !state || !state.you || !state.you.isHost) return;
    hostDeclared = true;
    send({ type: "bot_ai", enabled: false });
  }

  /* ---------------- drawing ---------------- */

  function paint(ctx, list, w, h, ar) {
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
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
    for (var i = 0; i < list.length; i++) {
      var st = list[i];
      if (!st || !st.p || st.p.length < 2) continue;
      ctx.strokeStyle = PALETTE[st.c] || PALETTE[0];
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = Math.max(1.5, (SIZES[st.s] || SIZES[1]) * bw);
      if (st.p.length === 2) {
        ctx.beginPath();
        if (ctx.arc) ctx.arc(bx + st.p[0] * bw, by + st.p[1] * bh, ctx.lineWidth / 2, 0, Math.PI * 2);
        else ctx.rect(bx + st.p[0] * bw, by + st.p[1] * bh, 1, 1);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(bx + st.p[0] * bw, by + st.p[1] * bh);
      for (var j = 2; j < st.p.length; j += 2) ctx.lineTo(bx + st.p[j] * bw, by + st.p[j + 1] * bh);
      ctx.stroke();
    }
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
    var p = padPoint(ev);
    if (!p) return;
    current = { c: color, s: 1, p: [p.x, p.y] };
    strokes.push(current);
    painting = true;
    paintPad();
  }

  function padMove(ev) {
    if (!painting || !current) return;
    if (ev.preventDefault) ev.preventDefault();
    var p = padPoint(ev);
    if (!p) return;
    current.p.push(p.x, p.y);
    paintPad();
  }

  function padUp(ev) {
    if (!painting) return;
    if (ev && ev.preventDefault) ev.preventDefault();
    painting = false;
    current = null;
    paintPad();
    send({ type: "draft", strokes: strokes });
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
    if (!assignment) return;
    var key = (state ? state.phase : "-") + ":" + (state ? state.turn : "-");
    if (key === padKey) return;
    padKey = key;
    strokes = [];
    var mine = assignment && assignment.mine;
    if (mine && mine.length) {
      for (var i = 0; i < mine.length; i++) {
        var s = mine[i];
        if (!s || !s.p) continue;
        strokes.push({ c: s.c, s: s.s, p: s.p.slice(0) });
      }
    }
  }

  /* ---------------- render ---------------- */

  function phaseHead() {
    if (!state) return "";
    if (state.phase === "lobby") return "LOBBY";
    if (state.phase === "prompts") return state.mode === "animation" ? "FRAME 1" : "PROMPTS";
    if (state.phase === "turn") return assignment && assignment.kind === "guess" ? "GUESS" : "DRAW";
    return "REVEAL";
  }

  function timeLeft() {
    if (!state || !state.deadline) return "";
    var left = Math.round((state.deadline - now()) / 1000);
    if (left < 0) left = 0;
    return "· " + left + "s";
  }

  function seatsText() {
    if (!state) return "";
    var out = [];
    for (var i = 0; i < state.seats.length; i++) {
      var seat = state.seats[i];
      out.push(esc(seat.name || "?") + (seat.done ? "+" : ""));
    }
    return out.join(" · ");
  }

  function pagesHtml(book) {
    if (!book || !book.pages) return "";
    var html = "";
    for (var i = 0; i < book.pages.length; i++) {
      var page = book.pages[i];
      var body;
      if (page.kind === "draw") {
        var dataUrl = strokesToDataURL(page.drawing, page.ar);
        body = dataUrl ? '<img src="' + dataUrl + '" width="112" height="84" style="border:1px solid #2C2249">' : "[ drawing ]";
      } else {
        body = '"' + esc(page.text || "") + '"';
      }
      html += '<div class="line' + (i === book.pages.length - 1 ? " last" : "") + '">'
        + (i + 1) + ". " + body + "</div>";
    }
    return html;
  }

  function renderTop() {
    var statusText = "";
    var subText = "";
    var board = el("board");
    var list = el("list");
    var players = el("players");

    board.style.display = "none";
    list.style.display = "none";
    el("roomLabel").innerHTML = mode === "quick" ? "QUICK JOIN" : room ? esc(room) : "NO ROOM";

    if (!state) {
      el("phaseLabel").innerHTML = "";
      players.innerHTML = "";
      if (mode === "quick") {
        statusText = "Finding a room…";
        subText = waiting > 1 ? waiting + " players waiting" : "You are first in the queue";
      } else {
        statusText = room ? "Joining the room…" : "Enter a room code";
        subText = room ? "" : "Or let Quick Join find players for you";
      }
    } else {
      el("phaseLabel").innerHTML = phaseHead() + " " + timeLeft();
      players.innerHTML = seatsText();
      var you = state.you;

      if (!you) {
        statusText = "What should we call you?";
        subText = "Type a name below to join the room.";
      } else if (!you.name) {
        statusText = "What should we call you?";
        subText = "Type a name below.";
      } else if (state.phase === "lobby") {
        statusText = "Room " + room;
        subText = state.seats.length + " in the lobby — "
          + (you.isHost ? "you are the host" : "waiting for the host");
      } else if (state.phase === "prompts") {
        if (state.mode === "animation") {
          statusText = assignment && assignment.done ? "Frame locked in" : "Draw the first frame";
          subText = "Anything you like — it starts the loop";
        } else {
          statusText = assignment && assignment.done ? "Prompt locked in" : "Write a prompt";
          subText = "Something fun for the next player to draw";
        }
      } else if (state.phase === "turn") {
        if (!assignment) {
          statusText = "Passing the book…";
        } else if (assignment.kind === "draw") {
          statusText = assignment.prompt ? "Draw: " + assignment.prompt : "Draw anything";
          subText = assignment.stageLabel || "";
        } else {
          statusText = "What is this drawing?";
          subText = "Type your guess below";
          board.style.display = "block";
          paintBoard(assignment.drawing, assignment.ar);
        }
      } else if (state.phase === "reveal") {
        statusText = "Book " + ((state.reveal.index || 0) + 1) + " of " + state.reveal.total;
        list.style.display = "block";
        list.innerHTML = pagesHtml(state.reveal.book);
      }
    }

    el("status").innerHTML = esc(statusText);
    el("sub").innerHTML = notice ? esc(notice) : esc(subText);
  }

  function waiting(text) {
    return '<div class="pad"><div class="wait">' + esc(text) + "</div></div>";
  }

  function renderDrawPad(box) {
    syncPadStrokes();
    var html = '<div class="pad">'
      + '<canvas id="pad" class="pad-canvas" width="' + PAD_W + '" height="' + PAD_H + '"></canvas>'
      + '<div class="row">';
    for (var i = 0; i < COLORS.length; i++) {
      var c = COLORS[i];
      html += '<button class="dot' + (c === color ? " on" : "") + '" data-c="' + c
        + '" style="background:' + PALETTE[c] + '"></button>';
    }
    html += '<button id="clearBtn" class="mini">Clear</button>'
      + '<button id="doneBtn" class="mini go">Done</button>'
      + '<div class="clear"></div></div></div>';
    box.innerHTML = html;
    wirePad();

    var dots = box.getElementsByTagName("button");
    for (var j = 0; j < dots.length; j++) {
      (function (node) {
        var value = node.getAttribute("data-c");
        if (value === null) return;
        bindNode(node, "click", function () {
          color = parseInt(value, 10) || 0;
          var all = box.getElementsByTagName("button");
          for (var k = 0; k < all.length; k++) {
            all[k].className = all[k].className.split(" on").join("");
          }
          node.className += " on";
        });
      })(dots[j]);
    }

    bind("clearBtn", "click", function () {
      strokes = [];
      paintPad();
      send({ type: "draft", strokes: strokes });
    });
    bind("doneBtn", "click", function () {
      send({ type: "submit_drawing", strokes: strokes, ar: PAD_W / PAD_H, turn: state.turn });
    });
  }

  function renderBottom() {
    var box = el("controls");
    var you = state ? state.you : null;

    if (mode === "quick") {
      box.innerHTML = '<div class="pad"><div class="label">Quick Join</div>'
        + '<div class="wait">' + esc(waiting > 1 ? waiting + " players waiting…" : "Looking for players…") + "</div>"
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
      box.innerHTML = '<div class="pad">'
        + '<div class="label">Room ' + esc(room) + '</div>'
        + '<button id="againBtn" class="btn">Try again</button></div>';
      bind("againBtn", "click", function () { connect(); });
      return;
    }

    if (!you) {
      box.innerHTML = '<div class="pad"><div class="label">Your name</div>'
        + '<input id="nameInput" class="field" type="text" maxlength="16" value="' + esc(name) + '" />'
        + '<button id="nameBtn" class="btn">Join the game</button></div>';
      bind("nameBtn", "click", function () {
        var node = el("nameInput");
        var value = node ? node.value : "";
        if (!value) return;
        name = value;
        send({ type: "join", name: name });
      });
      return;
    }

    if (!you.name) {
      box.innerHTML = '<div class="pad"><div class="label">Your name</div>'
        + '<input id="nameInput" class="field" type="text" maxlength="16" value="' + esc(name) + '" />'
        + '<button id="nameBtn" class="btn">Join the game</button></div>';
      bind("nameBtn", "click", function () {
        var node = el("nameInput");
        var value = node ? node.value : "";
        if (!value) return;
        name = value;
        send({ type: "join", name: name });
      });
      return;
    }

    if (state.phase === "lobby") {
      var html = '<div class="pad"><div class="label">'
        + esc(state.seats.length + " in the room") + "</div>";
      if (you.isHost) {
        html += '<div class="row" style="margin-bottom:6px">';
        for (var m = 0; m < MODES.length; m++) {
          html += '<button class="mini' + (state.mode === MODES[m][0] ? " go" : "") + '" data-m="'
            + MODES[m][0] + '">' + MODES[m][1] + "</button>";
        }
        html += '<div class="clear"></div></div>';
        html += '<button id="botBtn" class="btn alt">Add a bot</button>'
          + '<button id="startBtn" class="btn">Start the game</button>';
      } else {
        html += '<div class="wait">Waiting for the host to start…</div>';
      }
      html += "</div>";
      box.innerHTML = html;
      var chips = box.getElementsByTagName("button");
      for (var c = 0; c < chips.length; c++) {
        (function (node) {
          var value = node.getAttribute("data-m");
          if (value === null) return;
          bindNode(node, "click", function () { send({ type: "mode", mode: value }); });
        })(chips[c]);
      }
      bind("botBtn", "click", function () { send({ type: "add_bot" }); });
      bind("startBtn", "click", function () { send({ type: "start" }); });
      return;
    }

    if (state.phase === "prompts") {
      if (assignment && assignment.kind === "draw") {
        if (assignment.done) {
          box.innerHTML = waiting("Locked in. Waiting for the others…");
          return;
        }
        renderDrawPad(box);
        return;
      }
      if (!assignment || assignment.done) {
        box.innerHTML = waiting("Locked in. Waiting for the others…");
        return;
      }
      box.innerHTML = '<div class="pad"><div class="label">Write a prompt to draw</div>'
        + '<input id="promptInput" class="field" type="text" maxlength="80" value="" />'
        + '<button id="promptBtn" class="btn">Send prompt</button></div>';
      bind("promptBtn", "click", function () {
        var node = el("promptInput");
        var text = node ? node.value : "";
        if (!text) return;
        send({ type: "prompt", text: text });
      });
      return;
    }

    if (state.phase === "turn") {
      if (!assignment) {
        box.innerHTML = waiting("Passing the book…");
        return;
      }
      if (assignment.done) {
        box.innerHTML = waiting("Done! Waiting for the others…");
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
        var text = node ? node.value : "";
        send({ type: "submit_guess", text: text, turn: state.turn });
      });
      return;
    }

    if (state.phase === "reveal") {
      var host = you.isHost;
      box.innerHTML = '<div class="pad">'
        + (host
          ? '<button id="prevBtn" class="btn alt">Previous book</button>'
            + '<button id="nextBtn" class="btn">Next book</button>'
          : '<div class="wait">The host is flipping through the books…</div>')
        + "</div>";
      bind("prevBtn", "click", function () {
        send({ type: "reveal", index: (state.reveal.index || 0) - 1 });
      });
      bind("nextBtn", "click", function () {
        if (state.reveal.index + 1 >= state.reveal.total) send({ type: "next_reveal" });
        else send({ type: "reveal", index: state.reveal.index + 1 });
      });
    }
  }

  function draw() {
    if (!state) {
      uiKey = "";
      renderTop();
      renderBottom();
      return;
    }
    var you = state.you;
    var key = [
      state.phase,
      state.mode,
      state.turn,
      assignment ? assignment.kind : "-",
      assignment && assignment.done ? "1" : "0",
      you && you.name ? "1" : "0",
      you ? you.seat : "-",
      you && you.isHost ? "h" : "-",
      state.reveal ? state.reveal.index : "-",
      notice ? "e" : "-"
    ].join("|");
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

  if (room) connect();
  draw();
})();
`;
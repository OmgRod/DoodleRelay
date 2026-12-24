// Bottom screen rendering and the drawing pad for the retro client (ES5).

export const BOTTOM = `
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
      if (account && strokes.length) {
        xhrJson("POST", "/api/base44/entities/Doodle", {
          prompt: assignment && assignment.prompt ? assignment.prompt : "",
          strokes: strokes,
          ar: PAD_W / PAD_H,
          room_code: room,
          player_name: (state && state.you && state.you.name) || name || "",
          turn: state && state.turn !== undefined ? state.turn : 0
        }, function () { /* saved or ignored */ });
      }
      draw();
    });
  }

  function waiting(text) {
    return '<div class="pad"><div class="wait">' + esc(text) + "</div></div>";
  }

  function renderBottom() {
    var box = el("controls");
    var you = state ? state.you : null;

    if (mode === "quick") {
      box.innerHTML = '<div class="pad"><div class="label">Quick Join</div>'
        + '<div class="wait">' + esc(waiting > 1 ? waiting + " players waiting\\u2026" : "Looking for players\\u2026") + "</div>"
        + '<button id="cancelBtn" class="btn alt">Cancel</button></div>';
      bind("cancelBtn", "click", function () {
        stopQuick();
        notice = "";
        window.location.href = "/retro";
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
        send(joinMessage());
      });
      return;
    }

    if (state.phase === "lobby") {
      if (!you.isHost) {
        box.innerHTML = '<div class="pad"><div class="label">Lobby</div>'
          + '<div class="wait">Waiting for the host to start\\u2026</div></div>';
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
        var timeOn = settings.untimed ? DRAW_TIMES[i] === 0 : DRAW_TIMES[i] === settings.drawSeconds;
        var timeLabel = DRAW_TIMES[i] ? DRAW_TIMES[i] + "s" : "No timer";
        html += '<button class="mini' + (timeOn ? " on" : "") + '" data-time="' + DRAW_TIMES[i] + '">' + timeLabel + "</button>";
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
              var secs = parseInt(timeVal, 10) || 0;
              send({
                type: "settings",
                drawSeconds: secs || current.drawSeconds,
                guessSeconds: current.guessSeconds,
                closingStep: current.closingStep,
                untimed: secs === 0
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
          closingStep: !current.closingStep,
          untimed: current.untimed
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
          box.innerHTML = waiting("Frame locked in. Waiting for the others\\u2026");
          return;
        }
        renderDrawPad(box);
        return;
      }
      if (stageDone()) {
        box.innerHTML = waiting("Prompt locked in. Waiting for the others\\u2026");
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
        box.innerHTML = waiting("Passing the book\\u2026");
        return;
      }
      if (stageDone()) {
        box.innerHTML = waiting(
          assignment.kind === "draw"
            ? "Doodle sent. Waiting for the others\\u2026"
            : "Guess sent. Waiting for the others\\u2026"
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
        // Keep the touch screen empty during the reveal; it plays on the top screen.
        box.innerHTML = "";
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
`;

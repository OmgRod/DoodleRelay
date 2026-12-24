// WebSocket / HTTP transport for the retro client (ES5).

export const NET = `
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
    strokes = [];
    current = null;
    painting = false;
    revealKey = "";
    revealSlides = [];
    revealSlide = 0;
    rewardKey = "";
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
        if (name) send(joinMessage());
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
          claimReward(next);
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
        notice = "Connection lost. Reconnecting\\u2026";
        draw();
        scheduleReconnect();
      }
    });
  }

  function claimReward(next) {
    if (!account || !next || next.phase !== "reveal") return;
    var results = next.lastResults;
    if (!results || !results.rewards || !next.you || next.you.seat === undefined) return;
    var key = String(results.id || "") + ":" + account.id;
    if (rewardKey === key) return;
    rewardKey = key;
    var own = null;
    for (var i = 0; i < results.rewards.length; i++) {
      if (results.rewards[i].seat === next.you.seat) { own = results.rewards[i]; break; }
    }
    if (!own) return;
    xhrJson("POST", "/api/base44/auth/game-reward", {
      roomCode: room || next.code || "room",
      matchId: results.id,
      counts: own.counts,
      crown: own.crown,
      scorePoints: own.scorePoints || 0
    }, function (status, data) {
      if (status === 200 && data) {
        var text = "Rewards: +" + (data.xpGain || 0) + " XP, +" + (data.pointsGain || 0) + " pts";
        if (data.crownsGain) text += ", +" + data.crownsGain + " crown";
        notice = text;
        draw();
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
`;

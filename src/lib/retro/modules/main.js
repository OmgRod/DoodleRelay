// Render loop, timers and boot for the retro client (ES5).

export const MAIN = `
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
      state && state.phase === "lobby" ? String(settings.drawSeconds) + ":" + (settings.closingStep ? "1" : "0") + ":" + (settings.untimed ? "1" : "0") : "-",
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

  window.__RELAY_DEVICE__ = detectDevice();

  setInterval(function () {
    var label = el("phaseLabel");
    if (label && state) label.innerHTML = phaseHead() + " " + timeLeft();
    if (state && state.phase === "reveal" && revealSlides.length > 1 && now() >= revealNextAt) {
      revealSlide = (revealSlide + 1) % revealSlides.length;
      revealNextAt = now() + (revealSlide === revealSlides.length - 1 ? 4200 : 2800);
      renderTop();
    }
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

  draw();
  trackRetroPageview();

  xhrJson("GET", "/api/base44/auth/me", null, function (status, data) {
    if (status === 200 && data && data.user) {
      account = data.user;
      if (!name) {
        var display = account.full_name || (account.email ? account.email.split("@")[0] : "Player");
        name = trimStr(display).replace(/ +/g, " ").substring(0, 16);
        if (name) saveName(name);
      }
    }
    if (room) connect();
    else if (autoQuick && !kicked) { autoQuick = false; quickJoin(); }
    draw();
  });
`;

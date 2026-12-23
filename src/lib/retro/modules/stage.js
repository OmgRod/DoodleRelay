// Game-stage helpers and reveal rendering for the retro client (ES5).

export const STAGE = `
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
      // Never reuse the canvas from the previous round.
      padKey = "";
      strokes = [];
      current = null;
      painting = false;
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
    return out.join(" \\u00b7 ");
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
      closingStep: !!s.closingStep,
      untimed: !!s.untimed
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
    if (kept) return { title: "Still recognisable!", body: "The chain survived \\u2014 barely." };
    return { title: "A brand new species", body: "The original prompt is now a distant ancestor." };
  }

  function buildRevealSlides(book) {
    var slides = [];
    if (!book || !book.pages) return slides;
    for (var i = 0; i < book.pages.length; i++) {
      var page = book.pages[i];
      var who = seatName(page.seat);
      var action = page.kind === "prompt" ? "wrote the prompt" : (page.kind === "draw" ? "drew this" : "guessed");
      var html = '<div class="rhead">' + (i + 1) + " of " + book.pages.length + " \\u00b7 " + esc(who) + " " + action + "</div>";
      if (page.kind === "draw") {
        var dataUrl = strokesToDataURL(page.drawing || page.strokes, page.ar);
        html += dataUrl
          ? '<img class="rimg" src="' + dataUrl + '" width="140" height="105" style="border:1px solid #2C2249">'
          : '<div class="rtext">[ drawing ]</div>';
      } else {
        html += '<div class="rtext">\\u201c' + esc(page.text || "\\u2014") + '\\u201d</div>';
      }
      slides.push(html);
    }
    if (state && state.mode === "score" && state.lastScores && state.lastScores.deltas) {
      var points = '<div class="rhead">Points</div><div class="rtext">';
      var deltas = state.lastScores.deltas;
      for (var d = 0; d < deltas.length; d++) {
        var row = deltas[d];
        points += esc(seatName(row.seat)) + " +" + (Number(row.points) || 0) + " (" + (Number(row.total) || 0) + ")";
        if (d < deltas.length - 1) points += "<br>";
      }
      points += "</div>";
      slides.push(points);
    }
    var verdict = verdictFor(book);
    slides.push(
      '<div class="rhead">Verdict</div><div class="rtext">' + esc(verdict.title) + "</div>"
      + '<div class="rsub">' + esc(verdict.body) + "</div>"
    );
    return slides;
  }
`;

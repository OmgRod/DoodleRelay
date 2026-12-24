// Solo Endless page (ES5) with the same fuzzy matching as the main site.
export const SOLO = `
  var SOLO_STREAK_CAP = 10;
  var SOLO_STOP_WORDS = {
    a: 1, an: 1, the: 1, of: 1, in: 1, on: 1, at: 1, to: 1, with: 1, and: 1, or: 1, for: 1, by: 1,
    from: 1, is: 1, are: 1, was: 1, were: 1, be: 1, being: 1, been: 1, it: 1, its: 1, this: 1,
    that: 1, while: 1, as: 1, into: 1, over: 1, under: 1, about: 1, his: 1, her: 1, their: 1,
    there: 1, here: 1, then: 1, than: 1, very: 1, some: 1, any: 1, out: 1, up: 1, down: 1
  };

  function normalizeForMatch(value) {
    return trimStr(String(value || "").toLowerCase()
      .replace(/[^a-z0-9\\s]/g, " ")
      .replace(/\\s+/g, " "))
      .replace(/^(a|an|the)\\s+/, "");
  }

  function significantWords(value) {
    var parts = normalizeForMatch(value).split(" ");
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].length > 2 && !SOLO_STOP_WORDS[parts[i]]) out.push(parts[i]);
    }
    return out;
  }

  function levenshteinDistance(a, b) {
    var x = String(a === null || a === undefined ? "" : a);
    var y = String(b === null || b === undefined ? "" : b);
    if (x === y) return 0;
    if (!x.length) return y.length;
    if (!y.length) return x.length;
    var previous = [];
    var current = [];
    var i, j;
    for (j = 0; j <= y.length; j++) previous[j] = j;
    for (i = 1; i <= x.length; i++) {
      current = [];
      current[0] = i;
      for (j = 1; j <= y.length; j++) {
        var cost = x.charAt(i - 1) === y.charAt(j - 1) ? 0 : 1;
        var a1 = current[j - 1] + 1;
        var a2 = previous[j] + 1;
        var a3 = previous[j - 1] + cost;
        current[j] = Math.min(a1, Math.min(a2, a3));
      }
      previous = current;
    }
    return previous[y.length];
  }

  function wordSimilarity(a, b) {
    if (a === b) return 1;
    if (a.length >= 4 && b.length >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return 0.85;
    var max = Math.max(a.length, b.length);
    if (!max) return 0;
    return Math.max(0, 1 - levenshteinDistance(a, b) / max);
  }

  function textSimilarity(a, b) {
    var x = normalizeForMatch(a);
    var y = normalizeForMatch(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    var max = Math.max(x.length, y.length);
    return Math.max(0, 1 - levenshteinDistance(x, y) / max);
  }

  function scoreGuessMatch(expected, received) {
    var want = normalizeForMatch(expected);
    var got = normalizeForMatch(received);
    if (!want || !got || got === "no guess") return { points: 0, similarity: 0, coverage: 0, tier: "none" };
    var similarity = want === got ? 1 : textSimilarity(want, got);
    var expectedWords = [];
    var guessWords = [];
    var i, j;
    var ew = significantWords(expected);
    var gw = significantWords(received);
    for (i = 0; i < ew.length; i++) if (expectedWords.indexOf(ew[i]) < 0) expectedWords.push(ew[i]);
    for (i = 0; i < gw.length; i++) if (guessWords.indexOf(gw[i]) < 0) guessWords.push(gw[i]);
    var matchedExpected = 0;
    var matchedGuess = 0;
    for (i = 0; i < expectedWords.length; i++) {
      for (j = 0; j < guessWords.length; j++) {
        if (wordSimilarity(expectedWords[i], guessWords[j]) >= 0.65) { matchedExpected++; break; }
      }
    }
    for (i = 0; i < guessWords.length; i++) {
      for (j = 0; j < expectedWords.length; j++) {
        if (wordSimilarity(guessWords[i], expectedWords[j]) >= 0.65) { matchedGuess++; break; }
      }
    }
    var coverage = expectedWords.length ? matchedExpected / expectedWords.length : 0;
    var precision = guessWords.length ? matchedGuess / guessWords.length : 0;
    if (similarity >= 0.85 || (expectedWords.length > 0 && coverage >= 0.8 && precision >= 0.6)) {
      return { points: 10, similarity: similarity, coverage: coverage, tier: "full" };
    }
    var partialQuality = 0;
    if (matchedExpected > 0) partialQuality = 0.4 + 0.45 * coverage * Math.max(0.5, precision);
    if (similarity >= 0.55) partialQuality = Math.max(partialQuality, similarity);
    if (partialQuality > 0) {
      var points = Math.max(1, Math.min(9, Math.round(10 * partialQuality)));
      return { points: points, similarity: similarity, coverage: coverage, tier: "partial" };
    }
    return { points: 0, similarity: similarity, coverage: coverage, tier: "none" };
  }

  var SOLO = { doodle: null, streak: 0, best: 0, result: null, busy: false };

  function soloReadBest() {
    try { return Number(window.localStorage.getItem("doodlerelay_solo_best")) || 0; } catch (e) { return 0; }
  }
  function soloWriteBest(value) {
    try { window.localStorage.setItem("doodlerelay_solo_best", String(value)); } catch (e) { /* ignore */ }
  }

  function initSolo() {
    SOLO.best = soloReadBest();
    el("view").innerHTML = '<h1>Solo Endless</h1>'
      + '<p class="small muted">Guess the bot\\u2019s doodle to keep your streak alive. Close answers get partial credit and partial rewards.</p>'
      + '<div class="row"><span class="pill pink">Streak <b id="soloStreak">0</b></span>'
      + '<span class="pill gold">Best <b id="soloBest">' + SOLO.best + '</b></span></div>'
      + '<div class="card" id="soloCard"><p class="muted">Loading doodle...</p></div>';
    soloLoad("");
  }

  function soloLoad(exclude) {
    var card = el("soloCard");
    if (card) card.innerHTML = '<p class="muted">Loading doodle...</p>';
    SOLO.result = null;
    authGet("solo-doodle?style=any&exclude=" + encodeURIComponent(exclude || ""), function (status, data) {
      if (!el("soloCard")) return;
      if (status !== 200 || !data || !data.prompt) {
        el("soloCard").innerHTML = '<p class="muted">' + esc((data && data.error) || "Solo mode is unavailable right now.") + '</p>'
          + '<button id="soloRetry" class="btn sm">Try again</button>';
        bindId("soloRetry", "click", function () { soloLoad(""); });
        return;
      }
      SOLO.doodle = data;
      soloRender();
    });
  }

  function soloUpdateStreak() {
    if (el("soloStreak")) el("soloStreak").innerHTML = String(SOLO.streak);
    if (el("soloBest")) el("soloBest").innerHTML = String(SOLO.best);
  }

  function soloRender() {
    var d = SOLO.doodle;
    if (!d) return;
    var html = '<canvas id="soloCv" class="doodle-canvas" width="280" height="210"></canvas>';
    if (!SOLO.result) {
      html += '<div class="label" style="margin-top:6px">Type what you see</div>'
        + '<input id="soloGuess" class="field" type="text" maxlength="80" value="" />'
        + '<button id="soloSend" class="btn go">Send guess</button>'
        + '<button id="soloSkip" class="mini">Skip</button>';
    } else {
      var r = SOLO.result;
      html += '<div style="margin-top:6px"><b>' + (r.ok ? (r.partial ? "Close enough!" : "Correct!") : "Not quite.") + '</b>';
      html += ' The answer was "' + esc(r.answer) + '".';
      if (r.earned) html += ' <span class="pill gold">+' + r.earned.xp + ' XP +' + r.earned.points + ' pts</span>';
      html += '</div><div style="margin-top:6px"><button id="soloNext" class="btn sm">Next doodle</button></div>';
    }
    el("soloCard").innerHTML = html;
    paintCanvas(el("soloCv"), parseStrokes(d.strokes), d.ar || 4 / 3);
    if (!SOLO.result) {
      bindId("soloSend", "click", function () { soloSubmit(); });
      bindId("soloGuess", "keypress", function (ev) {
        if ((ev.keyCode || ev.which) === 13) {
          if (ev.preventDefault) ev.preventDefault();
          soloSubmit();
        }
      });
      bindId("soloSkip", "click", function () {
        SOLO.streak = 0;
        SOLO.result = { ok: false, answer: d.prompt, guess: "", skipped: true };
        soloUpdateStreak();
        soloRender();
      });
    } else {
      bindId("soloNext", "click", function () { soloLoad(d.prompt || ""); });
    }
    soloUpdateStreak();
  }

  function soloSubmit() {
    if (!SOLO.doodle || SOLO.result) return;
    var input = el("soloGuess");
    var guess = trimStr(input ? input.value : "").replace(/ +/g, " ").substring(0, 80);
    if (!guess) return;
    var match = scoreGuessMatch(SOLO.doodle.prompt, guess);
    var ok = match.tier !== "none";
    var partial = match.tier === "partial";
    SOLO.streak = ok ? SOLO.streak + 1 : 0;
    if (ok && SOLO.streak > SOLO.best) {
      SOLO.best = SOLO.streak;
      soloWriteBest(SOLO.best);
    }
    var result = { ok: ok, partial: partial, answer: SOLO.doodle.prompt, guess: guess, earned: null };
    SOLO.result = result;
    soloRender();
    if (ok) {
      var cap = Math.max(1, Math.min(SOLO_STREAK_CAP, SOLO.streak));
      var fullXp = 10 + 5 * (cap - 1);
      var fullPoints = 5 + 3 * (cap - 1);
      var fallback = {
        xp: partial ? Math.max(1, Math.ceil(fullXp * 0.5)) : fullXp,
        points: partial ? Math.max(1, Math.ceil(fullPoints * 0.5)) : fullPoints
      };
      if (ME) {
        authPost("solo-reward", { correct: true, partial: partial, streak: SOLO.streak }, function (status, data) {
          if (status === 200 && data && data.ok) {
            result.earned = { xp: Number(data.xpGain) || fallback.xp, points: Number(data.pointsGain) || fallback.points };
          } else {
            result.earned = fallback;
          }
          if (el("soloCard")) soloRender();
        });
      } else {
        result.earned = fallback;
        if (el("soloCard")) soloRender();
      }
      if (result.earned) soloRender();
    }
  }
`;

// Shared constants, state and small ES5 helpers for the retro client.
// Plain ES5 source text; concatenated into one script by client.js.

export const CORE = `
  var PALETTE = ["#2C2249", "#FF488A", "#FF923E", "#FFCE48", "#2ED598", "#4298ED", "#A35BE0", "#FAFAFF"];
  var SIZES = [0.007, 0.015, 0.028];
  var MODES = [["normal", "Normal"], ["score", "Score"], ["animation", "Animation"], ["saboteur", "Saboteur"], ["spotbot", "Spot Bot"]];
  var DRAW_TIMES = [60, 90, 120, 0];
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

  var room = cleanCode(CFG.room || readParam("room"));
  var autoQuick = !!CFG.quick;
  var account = null;
  var rewardKey = "";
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
  var revealKey = "";
  var revealSlides = [];
  var revealSlide = 0;
  var revealNextAt = 0;

  function el(id) { return document.getElementById(id); }
  function now() { return new Date().getTime(); }

  function xhrJson(method, path, body, cb) {
    var done = false;
    function finish(status, data) { if (done) return; done = true; if (cb) cb(status, data); }
    var req = null;
    try { req = new XMLHttpRequest(); } catch (e) { req = null; }
    if (!req) { finish(0, null); return; }
    req.open(method, path, true);
    if (body !== null && body !== undefined) {
      try { req.setRequestHeader("Content-Type", "application/json"); } catch (e2) { /* ignore */ }
    }
    req.onreadystatechange = function () {
      if (req.readyState !== 4) return;
      var data = null;
      try { data = JSON.parse(req.responseText || "{}"); } catch (e3) { data = null; }
      finish(req.status, data);
    };
    req.onerror = function () { finish(0, null); };
    try { req.send(body === null || body === undefined ? null : JSON.stringify(body)); } catch (e4) { finish(0, null); }
  }

  function joinMessage() {
    var msg = { type: "join", name: name };
    if (account) {
      msg.userId = account.id;
      if (account.profileImage) msg.profileImage = account.profileImage;
      if (account.equipped && account.equipped.title) msg.equippedTitle = account.equipped.title;
      if (account.equipped && account.equipped.frame) msg.equippedFrame = account.equipped.frame;
    }
    return msg;
  }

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
`;

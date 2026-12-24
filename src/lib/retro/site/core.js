// Shared ES5 helpers for the retro website pages.
// Plain ES5 source text, concatenated into one script by site-client.js.

export const CORE = `
  // ES5 helpers for old browsers (for example the Nintendo 3DS NetFront browser).
  if (!Array.prototype.indexOf) {
    Array.prototype.indexOf = function (search, from) {
      var i = from ? parseInt(from, 10) || 0 : 0;
      if (i < 0) i = Math.max(0, this.length + i);
      for (; i < this.length; i++) {
        if (this[i] === search) return i;
      }
      return -1;
    };
  }
  if (!Array.prototype.forEach) {
    Array.prototype.forEach = function (fn, scope) {
      for (var i = 0; i < this.length; i++) fn.call(scope, this[i], i, this);
    };
  }
  if (!Array.isArray) {
    Array.isArray = function (value) {
      return Object.prototype.toString.call(value) === "[object Array]";
    };
  }
  if (!Object.keys) {
    Object.keys = function (obj) {
      var keys = [];
      for (var k in obj) { if (Object.prototype.hasOwnProperty.call(obj, k)) keys.push(k); }
      return keys;
    };
  }
  if (!String.prototype.trim) {
    String.prototype.trim = function () {
      return String(this).replace(/^\\s+|\\s+$/g, "");
    };
  }
  if (!Function.prototype.bind) {
    Function.prototype.bind = function (scope) {
      var fn = this;
      var args = Array.prototype.slice.call(arguments, 1);
      return function () { return fn.apply(scope, args.concat(Array.prototype.slice.call(arguments))); };
    };
  }
  if (!Date.now) { Date.now = function () { return new Date().getTime(); }; }
  if (!Math.trunc) {
    Math.trunc = function (value) {
      var n = Number(value);
      if (!n || n !== n) return n === n ? n : 0;
      return n < 0 ? Math.ceil(n) : Math.floor(n);
    };
  }

  var CFG = window.__RETRO_SITE__ || {};
  var PAGE = CFG.page || "home";
  var PARAMS = CFG.params || {};
  var ME = null;
  var PALETTE = ["#2C2249", "#FF488A", "#FF923E", "#FFCE48", "#2ED598", "#4298ED", "#A35BE0", "#FAFAFF"];
  var SIZES = [0.007, 0.015, 0.028];

  function el(id) { return document.getElementById(id); }
  function now() { return new Date().getTime(); }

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

  function trimStr(value) {
    var s = String(value === null || value === undefined ? "" : value);
    var a = 0;
    var b = s.length;
    while (a < b && s.charCodeAt(a) <= 32) a++;
    while (b > a && s.charCodeAt(b - 1) <= 32) b--;
    return s.substring(a, b);
  }

  function readQuery(key) {
    var query = String(CFG.search || "");
    if (query.charAt(0) === "?") query = query.substring(1);
    var parts = query.split("&");
    for (var i = 0; i < parts.length; i++) {
      var eq = parts[i].indexOf("=");
      if (eq < 0) continue;
      if (parts[i].substring(0, eq) === key) {
        try { return decodeURIComponent(parts[i].substring(eq + 1).replace(/\\+/g, " ")); } catch (e) { return parts[i].substring(eq + 1); }
      }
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

  function setMsg(text, kind) {
    var box = el("msg");
    if (!box) return;
    if (!text) {
      box.style.display = "none";
      box.innerHTML = "";
      return;
    }
    box.style.display = "block";
    box.className = "msg" + (kind === "err" ? " err" : kind === "ok" ? " ok" : "");
    box.innerHTML = esc(text);
  }

  function xhr(method, url, body, cb) {
    var done = false;
    function finish(status, data, text) {
      if (done) return;
      done = true;
      cb(status, data, text);
    }
    var req = null;
    try { req = new XMLHttpRequest(); } catch (e) { req = null; }
    if (!req) { finish(0, null, "Network unavailable"); return; }
    req.open(method, url, true);
    if (body !== null && body !== undefined) {
      try { req.setRequestHeader("Content-Type", "application/json"); } catch (e2) { /* ignore */ }
    }
    req.onreadystatechange = function () {
      if (req.readyState !== 4) return;
      var data = null;
      try { data = JSON.parse(req.responseText || "{}"); } catch (e3) { data = null; }
      finish(req.status, data, req.responseText || "");
    };
    req.onerror = function () { finish(0, null, "Network error"); };
    try {
      req.send(body === null || body === undefined ? null : JSON.stringify(body));
    } catch (e4) { finish(0, null, "Request failed"); }
  }

  function apiGet(path, cb) {
    xhr("GET", path, null, function (status, data, text) {
      if (status === 401 && ME) { ME = null; updateWho(); }
      cb(status, data, text);
    });
  }

  function apiPost(path, body, cb) {
    xhr("POST", path, body || {}, cb);
  }

  function authGet(path, cb) { apiGet("/api/base44/auth/" + path, cb); }
  function authPost(path, body, cb) { apiPost("/api/base44/auth/" + path, body || {}, cb); }

  function bind(node, evt, fn) {
    if (!node) return;
    if (node.addEventListener) node.addEventListener(evt, fn, false);
    else if (node.attachEvent) node.attachEvent("on" + evt, fn);
  }
  function bindId(id, evt, fn) { bind(el(id), evt, fn); }

  function logout(cb) {
    authPost("logout", {}, function () {
      ME = null;
      if (cb) cb();
      else window.location.href = "/retro";
    });
  }

  function updateWho() {
    var box = el("who");
    if (!box) return;
    if (ME) {
      var name = ME.full_name || (ME.email ? ME.email.split("@")[0] : "Player");
      box.innerHTML = '<a href="/retro/account">' + esc(name) + '</a><a href="#" id="signOutLink">Sign out</a>';
      bindId("signOutLink", "click", function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        logout();
      });
      var nav = document.getElementsByTagName("div");
      var hasAdmin = false;
      for (var n = 0; n < nav.length; n++) {
        if (nav[n].className === "nav") {
          if (nav[n].innerHTML.indexOf("/retro/admin") >= 0) hasAdmin = true;
        }
      }
      var perms = ME.permissions;
      var canAdmin = ME.role === "admin" || ME.isOwner || (perms && perms.indexOf && perms.indexOf("admin_panel") >= 0);
      if (canAdmin && !hasAdmin) {
        for (var j = 0; j < nav.length; j++) {
          if (nav[j].className === "nav") {
            var a = document.createElement("a");
            a.href = "/retro/admin";
            a.innerHTML = "Admin";
            nav[j].insertBefore(a, nav[j].firstChild);
          }
        }
      }
    } else {
      box.innerHTML = '<a href="/retro/login">Sign in</a><a href="/retro/register">Register</a>';
    }
  }

  function loadMe(cb) {
    xhr("GET", "/api/base44/auth/me", null, function (status, data) {
      ME = status === 200 && data && data.user ? data.user : null;
      updateWho();
      if (cb) cb(ME);
    });
  }

  var RETRO_ANALYTICS_TRACKED = false;

  function readAnalyticsConsent() {
    var parts = String(document.cookie || "").split(";");
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      var a = 0;
      while (a < part.length && part.charCodeAt(a) <= 32) a++;
      part = part.substring(a);
      if (part.indexOf("dr_analytics_consent=") === 0) {
        var value = part.substring("dr_analytics_consent=".length);
        return value === "granted" || value === "denied" ? value : "";
      }
    }
    return "";
  }

  function writeAnalyticsConsent(value) {
    var expires = new Date(new Date().getTime() + 365 * 24 * 60 * 60 * 1000).toUTCString();
    document.cookie = "dr_analytics_consent=" + value + "; Path=/; Max-Age=31536000; Expires=" + expires;
  }

  function normalizeRetroAnalyticsPath(path) {
    path = String(path || "/").split("?")[0].split("#")[0];
    if (path.charAt(0) !== "/") path = "/" + path;
    while (path.length > 1 && path.charAt(path.length - 1) === "/") path = path.substring(0, path.length - 1);
    var parts = path.split("/");
    if (parts.length >= 4 && parts[1] === "retro" && parts[2] === "doodle") return "/retro/doodle/:id";
    if (parts.length >= 4 && parts[1] === "retro" && parts[2] === "u") return "/retro/u/:id";
    if (parts.length >= 4 && parts[1] === "retro" && parts[2] === "room") return "/retro/room/:code";
    if (parts.length >= 3 && parts[1] === "doodle") return "/doodle/:id";
    if (parts.length >= 3 && parts[1] === "u") return "/u/:id";
    if (parts.length >= 3 && parts[1] === "room") return "/room/:code";
    return path || "/";
  }

  function trackRetroPageview() {
    if (RETRO_ANALYTICS_TRACKED || !CFG.umami || readAnalyticsConsent() !== "granted") return;
    RETRO_ANALYTICS_TRACKED = true;
    var path = normalizeRetroAnalyticsPath(window.location.pathname);
    var origin = window.location.protocol + "//" + window.location.host;
    var url = origin + path;
    var referrer = document.referrer || "";
    if (referrer && referrer.indexOf(origin) === 0) {
      referrer = origin + normalizeRetroAnalyticsPath(referrer.substring(origin.length));
    }
    var payload = {
      type: "event",
      payload: {
        website: CFG.umami,
        screen: window.screen ? (window.screen.width + "x" + window.screen.height) : "",
        language: navigator.language || navigator.userLanguage || "",
        title: document.title,
        hostname: window.location.hostname,
        url: url,
        referrer: referrer
      }
    };
    try {
      var req = new XMLHttpRequest();
      req.open("POST", "/admin/stats/api/send", true);
      try { req.setRequestHeader("Content-Type", "application/json"); } catch (e1) {}
      try { req.setRequestHeader("x-umami-website-id", CFG.umami); } catch (e2) {}
      try { req.setRequestHeader("x-umami-hostname", window.location.hostname); } catch (e3) {}
      req.send(JSON.stringify(payload));
    } catch (e4) { /* analytics must never break the page */ }
  }

  function initRetroAnalytics() {
    if (!CFG.umami) return;
    var consent = readAnalyticsConsent();
    if (consent === "granted") { trackRetroPageview(); return; }
    if (consent === "denied") return;
    var banner = el("consentBanner");
    if (!banner) return;
    banner.style.display = "block";
    bindId("consentAllow", "click", function () {
      writeAnalyticsConsent("granted");
      banner.style.display = "none";
      trackRetroPageview();
    });
    bindId("consentDeny", "click", function () {
      writeAnalyticsConsent("denied");
      banner.style.display = "none";
    });
  }

  function paintCanvas(canvas, list, ar) {
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");
    var w = canvas.width;
    var h = canvas.height;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    var ratio = Number(ar);
    if (!ratio || ratio <= 0) ratio = 4 / 3;
    var bw = w;
    var bh = h;
    var bx = 0;
    var by = 0;
    if (Math.abs(w / h - ratio) > 0.02) {
      if (ratio > w / h) { bh = w / ratio; by = (h - bh) / 2; }
      else { bw = h * ratio; bx = (w - bw) / 2; }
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

  function parseStrokes(value) {
    if (typeof value === "string") {
      try { return JSON.parse(value); } catch (e) { return []; }
    }
    return value || [];
  }

  function canvasListHtml(items, prefix) {
    var html = "";
    for (var i = 0; i < items.length; i++) {
      html += '<canvas id="' + prefix + i + '" class="doodle-canvas" width="280" height="210"></canvas>';
    }
    return html;
  }

  function paintCanvasList(items, prefix) {
    for (var i = 0; i < items.length; i++) {
      paintCanvas(el(prefix + i), parseStrokes(items[i].strokes), items[i].ar || 4 / 3);
    }
  }

  function levelProgress(xp) {
    var total = Math.max(0, Math.trunc(Number(xp) || 0));
    function xpForLevel(level) { return Math.round((100 * (level - 1) * level) / 2); }
    var level = 1;
    while (level < 100 && total >= xpForLevel(level + 1)) level += 1;
    var floor = xpForLevel(level);
    if (level >= 100) {
      return { level: 100, xp: total, floor: floor, next: null, intoLevel: total - floor, needed: 0, percent: 100, maxLevel: true };
    }
    var next = xpForLevel(level + 1);
    var span = Math.max(1, next - floor);
    return {
      level: level,
      xp: total,
      floor: floor,
      next: next,
      intoLevel: total - floor,
      needed: next - total,
      percent: Math.max(0, Math.min(100, Math.round(((total - floor) / span) * 100))),
      maxLevel: false
    };
  }
`;

// Explore doodles, doodle replay page and public profiles (ES5).
export const EXPLORE = `
  var EXPLORE_DOODLES = [];

  function renderExplore() {
    var view = el("view");
    view.innerHTML = '<h1>Explore Doodles</h1>'
      + '<div class="card">'
      + '<div class="label">Search doodles</div>'
      + '<input id="doodleQuery" class="field" type="text" value="" />'
      + '<button id="doodleSearchBtn" class="btn sm">Search</button>'
      + '<button id="doodleClearSearchBtn" class="mini">Clear</button>'
      + '</div>'
      + '<div id="doodleList"></div>'
      + '<div class="card">'
      + '<div class="label">Find players</div>'
      + '<input id="userQuery" class="field" type="text" value="" />'
      + '<button id="userSearchBtn" class="btn sm">Search players</button>'
      + '</div>'
      + '<div id="userList"></div>';

    bindId("doodleSearchBtn", "click", function () { loadExploreDoodles(el("doodleQuery") ? el("doodleQuery").value : ""); });
    bindId("doodleClearSearchBtn", "click", function () {
      if (el("doodleQuery")) el("doodleQuery").value = "";
      loadExploreDoodles("");
    });
    bindId("doodleQuery", "keypress", function (ev) {
      if ((ev.keyCode || ev.which) === 13) {
        if (ev.preventDefault) ev.preventDefault();
        loadExploreDoodles(el("doodleQuery") ? el("doodleQuery").value : "");
      }
    });
    bindId("userSearchBtn", "click", function () { searchPlayers(el("userQuery") ? el("userQuery").value : ""); });
    bindId("userQuery", "keypress", function (ev) {
      if ((ev.keyCode || ev.which) === 13) {
        if (ev.preventDefault) ev.preventDefault();
        searchPlayers(el("userQuery") ? el("userQuery").value : "");
      }
    });
    loadExploreDoodles("");
  }

  function loadExploreDoodles(query) {
    var list = el("doodleList");
    if (list) list.innerHTML = '<p class="muted">Loading doodles...</p>';
    authGet("explore-doodles?q=" + encodeURIComponent(trimStr(query || "")) + "&offset=0&limit=30", function (status, data) {
      if (!el("doodleList")) return;
      if (status !== 200 || !data) {
        el("doodleList").innerHTML = '<p class="muted">Could not load doodles.</p>';
        return;
      }
      EXPLORE_DOODLES = data.doodles || [];
      renderExploreDoodles();
    });
  }

  function renderExploreDoodles() {
    var list = el("doodleList");
    if (!list) return;
    if (!EXPLORE_DOODLES.length) {
      list.innerHTML = '<p class="muted">No doodles found.</p>';
      return;
    }
    var html = '<div class="row">';
    for (var i = 0; i < EXPLORE_DOODLES.length; i++) {
      var d = EXPLORE_DOODLES[i];
      html += '<div class="item">'
        + '<a href="/retro/doodle/' + encodeURIComponent(d.id) + '">'
        + '<canvas id="exCv' + i + '" class="doodle-canvas" width="280" height="210"></canvas>'
        + '</a>'
        + '<div class="title"><a href="/retro/doodle/' + encodeURIComponent(d.id) + '">' + esc('"' + (d.prompt || "") + '"') + '</a></div>'
        + '<div class="by">';
      if (d.created_by_id) {
        html += 'by <a href="/retro/u/' + encodeURIComponent(d.created_by_id) + '">' + esc(d.player_name || "Player") + '</a>';
      } else {
        html += 'by ' + esc(d.player_name || "Player");
      }
      html += '</div>'
        + '<button class="mini' + (d.liked ? " on" : "") + '" data-like="' + i + '">' + (d.liked ? "Liked" : "Like") + ' ' + (d.likeCount || 0) + '</button>'
        + '</div>';
    }
    html += '<div class="clear"></div></div>';
    list.innerHTML = html;
    for (var j = 0; j < EXPLORE_DOODLES.length; j++) {
      paintCanvas(el("exCv" + j), parseStrokes(EXPLORE_DOODLES[j].strokes), EXPLORE_DOODLES[j].ar || 4 / 3);
    }
    var buttons = list.getElementsByTagName("button");
    for (var b = 0; b < buttons.length; b++) {
      (function (node) {
        var idx = node.getAttribute("data-like");
        if (idx === null) return;
        bind(node, "click", function () {
          var d = EXPLORE_DOODLES[parseInt(idx, 10)];
          if (!d) return;
          if (!ME) { setMsg("Sign in to like doodles.", "err"); return; }
          authPost("like-doodle", { doodleId: d.id }, function (status, data) {
            if (status === 200 && data) {
              d.liked = !!data.liked;
              d.likeCount = data.count || 0;
              renderExploreDoodles();
            } else {
              setMsg((data && data.error) || "Could not update the like.", "err");
            }
          });
        });
      })(buttons[b]);
    }
  }

  function searchPlayers(query) {
    var q = trimStr(query || "");
    var list = el("userList");
    if (!q) { if (list) list.innerHTML = '<p class="muted">Type a player name to find them.</p>'; return; }
    if (list) list.innerHTML = '<p class="muted">Searching...</p>';
    authGet("search-users?q=" + encodeURIComponent(q), function (status, data) {
      if (!el("userList")) return;
      var users = status === 200 && data ? (data.users || []) : [];
      if (!users.length) {
        el("userList").innerHTML = '<p class="muted">No players found.</p>';
        return;
      }
      var html = '<div class="card">';
      for (var i = 0; i < users.length; i++) {
        var u = users[i];
        html += '<div class="line" style="padding:4px 0;border-bottom:1px solid #E7E4F2">'
          + '<a href="/retro/u/' + encodeURIComponent(u.id) + '"><b>' + esc(u.full_name) + '</b></a> '
          + '<span class="small muted">' + (u.isOnline ? "Online" : "Offline") + ' \\u00b7 '
          + (u.profileVisibility === "private" ? "Private" : u.profileVisibility === "friends" ? "Friends only" : "Public")
          + '</span></div>';
      }
      html += '</div>';
      el("userList").innerHTML = html;
    });
  }

  function initDoodlePage(id) {
    var view = el("view");
    view.innerHTML = '<p class="muted">Loading doodle...</p>';
    xhr("GET", "/api/base44/entities/Doodle?id=" + encodeURIComponent(id), null, function (status, data) {
      if (!data && status === 200) {
        xhr("GET", "/api/base44/entities/ShowcaseDoodle?id=" + encodeURIComponent(id), null, function (s2, d2) {
          showDoodlePage(d2);
        });
        return;
      }
      showDoodlePage(status === 200 ? data : null);
    });
  }

  function showDoodlePage(doodle) {
    var view = el("view");
    if (!doodle || !doodle.id) {
      view.innerHTML = '<div class="card"><h1>Doodle not found</h1><p><a class="btn" href="/retro/explore">Explore doodles</a></p></div>';
      return;
    }
    view.innerHTML = '<h1>' + esc('"' + (doodle.prompt || "") + '"') + '</h1>'
      + '<div class="card">'
      + '<canvas id="ddCv" class="doodle-canvas" width="280" height="210"></canvas>'
      + '<div class="small muted" id="ddBy"></div>'
      + '<div style="margin-top:6px">'
      + '<button id="ddLike" class="mini">Like</button>'
      + '<button id="ddReport" class="mini">Report</button>'
      + '<a class="mini" href="/retro/explore">Back to Explore</a>'
      + '</div>'
      + (doodle.guess ? '<div style="margin-top:8px"><div class="label">The guess</div><div>' + esc('"' + doodle.guess + '"') + '</div></div>' : '')
      + '</div>';
    paintCanvas(el("ddCv"), parseStrokes(doodle.strokes), doodle.ar || 4 / 3);
    var by = el("ddBy");
    if (by) {
      by.innerHTML = doodle.created_by_id
        ? 'By <a href="/retro/u/' + encodeURIComponent(doodle.created_by_id) + '">' + esc(doodle.player_name || "Player") + '</a>'
        : 'By ' + esc(doodle.player_name || "Player");
    }
    var likeBtn = el("ddLike");
    function refreshLikes() {
      authGet("doodle-likes-" + encodeURIComponent(doodle.id), function (status, data) {
        if (status === 200 && data && el("ddLike")) {
          el("ddLike").innerHTML = (data.liked ? "Liked" : "Like") + " " + (data.count || 0);
          el("ddLike").className = "mini" + (data.liked ? " on" : "");
        }
      });
    }
    refreshLikes();
    bindId("ddLike", "click", function () {
      if (!ME) { setMsg("Sign in to like doodles.", "err"); return; }
      authPost("like-doodle", { doodleId: doodle.id }, function (status, data) {
        if (status === 200) refreshLikes();
        else setMsg((data && data.error) || "Could not update the like.", "err");
      });
    });
    bindId("ddReport", "click", function () {
      if (!ME) { setMsg("Sign in to report doodles.", "err"); return; }
      var reason = trimStr(window.prompt ? window.prompt("Why are you reporting this doodle?") : "");
      if (!reason) return;
      authPost("report", { targetType: "doodle", targetId: doodle.id, reason: reason }, function (status, data) {
        if (status === 200) setMsg("Report submitted. Thank you!", "ok");
        else setMsg((data && data.error) || "Failed to submit report.", "err");
      });
    });
  }

  function initProfile(id) {
    var view = el("view");
    view.innerHTML = '<p class="muted">Loading profile...</p>';
    authGet("profile-" + encodeURIComponent(id), function (status, data) {
      if (!el("view")) return;
      if (status !== 200 || !data || !data.profile) {
        el("view").innerHTML = '<div class="card"><h1>Profile not found</h1><p><a class="btn" href="/retro/explore">Explore players</a></p></div>';
        return;
      }
      var p = data.profile;
      var canView = p.canView !== false;
      var lp = p.levelProgress || levelProgress(p.xp || 0);
      var html = '<div class="card">'
        + '<h1>' + esc(p.full_name || "Player") + '</h1>'
        + '<p class="small muted">' + (p.isOnline ? "Online" : "Offline") + (p.bio ? ' \\u00b7 ' + esc(p.bio) : "") + '</p>';
      if (p.showStats !== false) {
        html += '<div><span class="pill">Level ' + lp.level + '</span><span class="pill">' + (p.xp || 0) + ' XP</span>'
          + '<span class="pill gold">' + (p.points || 0) + ' pts</span><span class="pill">' + (p.crowns || 0) + ' crowns</span></div>'
          + '<div class="progress"><div style="width:' + lp.percent + '%"></div></div>'
          + '<p class="small muted">' + (lp.maxLevel ? "Max level reached." : lp.needed + " XP to Level " + (lp.level + 1) + ".") + '</p>'
          + '<div class="row"><div class="stat"><b>' + (p.gamesCount || 0) + '</b>Games played</div>'
          + '<div class="stat"><b>' + (p.roundsCount || 0) + '</b>Rounds</div><div class="clear"></div></div>';
      }
      if (ME && ME.id !== p.id) {
        html += '<div style="margin-top:6px">'
          + '<button id="followBtn" class="btn sm">' + (p.isFriend ? "Friends" : p.isFollowing ? "Following" : p.isFollowedBy ? "Follow Back" : "Follow") + '</button>'
          + '<button id="reportUserBtn" class="mini">Report player</button>'
          + '</div>';
      }
      html += '</div>';
      if (!canView) {
        html += '<div class="card"><p>' + (p.profileVisibility === "friends" ? "This profile is visible to friends only. Follow each other to see it." : "This profile is private.") + '</p></div>';
      } else if (p.showDoodles !== false) {
        html += '<h2>Doodles</h2>';
        if (!p.doodles || !p.doodles.length) {
          html += '<p class="muted">No public doodles yet.</p>';
        } else {
          html += '<div class="row">';
          for (var i = 0; i < p.doodles.length; i++) {
            var d = p.doodles[i];
            html += '<div class="item"><a href="/retro/doodle/' + encodeURIComponent(d.id) + '">'
              + '<canvas id="prCv' + i + '" class="doodle-canvas" width="280" height="210"></canvas></a>'
              + '<div class="title"><a href="/retro/doodle/' + encodeURIComponent(d.id) + '">' + esc('"' + (d.prompt || "") + '"') + '</a></div></div>';
          }
          html += '<div class="clear"></div></div>';
        }
      }
      el("view").innerHTML = html;
      if (canView && p.showDoodles !== false && p.doodles && p.doodles.length) {
        paintCanvasList(p.doodles, "prCv");
      }
      if (ME && ME.id !== p.id) {
        bindId("followBtn", "click", function () {
          authPost("follow", { targetUserId: p.id }, function (status, data) {
            if (status === 200 && data) {
              p.isFollowing = !!data.following;
              p.isFollowedBy = !!data.isFollowedBy;
              p.isFriend = !!data.isFriend;
              initProfile(id);
            } else {
              setMsg((data && data.error) || "Could not update follow.", "err");
            }
          });
        });
        bindId("reportUserBtn", "click", function () {
          var reason = trimStr(window.prompt ? window.prompt("Why are you reporting this player?") : "");
          if (!reason) return;
          authPost("report", { targetType: "user", targetId: p.id, reason: reason }, function (status, data) {
            if (status === 200) setMsg("Report submitted. Thank you!", "ok");
            else setMsg((data && data.error) || "Failed to submit report.", "err");
          });
        });
      }
    });
  }
`;

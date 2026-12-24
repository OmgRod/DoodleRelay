// Retro admin page (ES5): reports, players, doodles and debug tools.
export const ADMIN = `
  var ADMIN = { tab: "reports", users: [], doodles: [] };

  function initAdmin() {
    ADMIN.tab = readQuery("tab") || PARAMS.section || "reports";
    loadMe(function (me) {
      var perms = me && me.permissions;
      var canAdmin = me && (me.role === "admin" || me.isOwner || (perms && perms.indexOf && perms.indexOf("admin_panel") >= 0));
      if (!me || !canAdmin) {
        el("view").innerHTML = '<div class="card"><h1>Admins only</h1><p>Your account cannot open the admin panel.</p>'
          + '<a class="btn" href="/retro">Back to the game</a></div>';
        return;
      }
      renderAdminShell();
      openAdminTab(ADMIN.tab);
    });
  }

  function renderAdminShell() {
    var tabs = [["reports", "Reports"], ["users", "Players"], ["doodles", "Doodles"], ["debug", "Debug"]];
    var html = '<h1>Admin Portal</h1><div class="tabs">';
    for (var i = 0; i < tabs.length; i++) {
      html += '<a href="/retro/admin?tab=' + tabs[i][0] + '"' + (ADMIN.tab === tabs[i][0] ? ' class="on"' : "") + '>' + tabs[i][1] + '</a>';
    }
    html += '<div class="clear"></div></div><div id="adminBody"></div>';
    el("view").innerHTML = html;
  }

  function openAdminTab(tab) {
    ADMIN.tab = tab;
    var body = el("adminBody");
    if (!body) return;
    setMsg("");
    if (tab === "users") { openAdminUsers(); return; }
    if (tab === "doodles") { openAdminDoodles(); return; }
    if (tab === "debug") { openAdminDebug(); return; }
    openAdminReports();
  }

  function openAdminReports() {
    var body = el("adminBody");
    body.innerHTML = '<div class="card"><p class="muted">Loading reports...</p></div>';
    authGet("admin-reports", function (status, data) {
      if (!el("adminBody")) return;
      if (status !== 200 || !data) {
        body.innerHTML = '<div class="card"><p class="muted">Could not load reports.</p></div>';
        return;
      }
      var reports = data.reports || [];
      if (!reports.length) {
        body.innerHTML = '<div class="card"><p class="muted">No open reports.</p></div>';
        return;
      }
      var html = '<div class="card"><div class="label">Open reports (' + reports.length + ')</div>';
      for (var i = 0; i < reports.length; i++) {
        var r = reports[i];
        html += '<div style="border-bottom:1px solid #E7E4F2;padding:6px 0">'
          + '<div><b>' + esc(r.targetType) + '</b> ' + esc(r.targetId) + ' <span class="pill">' + esc(r.status || "open") + '</span></div>'
          + '<div class="small">Reason: ' + esc(r.reason || "") + '</div>'
          + '<div style="margin-top:3px">'
          + '<button class="mini" data-act="dismiss_report" data-report="' + esc(r.id) + '">Dismiss</button>'
          + (r.targetType === "doodle"
            ? '<button class="mini" data-act="delete_doodle" data-target="' + esc(r.targetId) + '">Delete doodle</button>'
            : '<button class="mini" data-act="ban_user" data-target="' + esc(r.targetId) + '">Ban user</button>')
          + '</div></div>';
      }
      html += '</div>';
      body.innerHTML = html;
      wireAdminActionButtons(body, function () { openAdminReports(); });
    });
  }

  function wireAdminActionButtons(container, reload) {
    var btns = container.getElementsByTagName("button");
    for (var b = 0; b < btns.length; b++) {
      (function (node) {
        var act = node.getAttribute("data-act");
        if (!act) return;
        bind(node, "click", function () {
          var payload = { action: act };
          var tid = node.getAttribute("data-target");
          var rid = node.getAttribute("data-report");
          if (tid) payload.targetId = tid;
          if (rid) payload.reportId = rid;
          authPost("admin-action", payload, function (st, dt) {
            if (st === 200) { setMsg("Done.", "ok"); reload(); }
            else setMsg((dt && dt.error) || "Action failed.", "err");
          });
        });
      })(btns[b]);
    }
  }

  function openAdminUsers(query) {
    var body = el("adminBody");
    body.innerHTML = '<div class="card"><div class="label">Search players</div>'
      + '<input id="adminUserQuery" class="field" type="text" value="' + esc(query || "") + '" />'
      + '<button id="adminUserSearch" class="btn sm">Search</button></div>'
      + '<div id="adminUsersList"><p class="muted">Loading players...</p></div>';
    bindId("adminUserSearch", "click", function () {
      openAdminUsers(el("adminUserQuery") ? el("adminUserQuery").value : "");
    });
    var where = {};
    var q = trimStr(query || "");
    if (q) where = { OR: [{ email: { contains: q } }, { full_name: { contains: q } }] };
    xhr("GET", "/api/base44/entities/User?where=" + encodeURIComponent(JSON.stringify(where)) + "&orderBy=-created_date&limit=50", null, function (status, data) {
      var list = el("adminUsersList");
      if (!list) return;
      var users = status === 200 && data && data.items ? data.items : [];
      if (!users.length) { list.innerHTML = '<div class="card"><p class="muted">No players found.</p></div>'; return; }
      var html = '<div class="card"><table class="table"><tr><th>Player</th><th>Role</th><th></th></tr>';
      for (var i = 0; i < users.length; i++) {
        var u = users[i];
        html += '<tr><td><b>' + esc(u.full_name || "Player") + '</b><br><span class="small muted">' + esc(u.email || "") + '</span>'
          + '<br><span class="small">WP ' + (u.xp || 0) + ' \\u00b7 ' + (u.points || 0) + ' pts</span></td>'
          + '<td>' + esc(u.role || "user") + '</td>'
          + '<td><button class="mini" data-role="admin" data-uid="' + esc(u.id) + '">Admin</button>'
          + '<button class="mini" data-role="user" data-uid="' + esc(u.id) + '">User</button>'
          + '<button class="mini" data-role="banned" data-uid="' + esc(u.id) + '">Ban</button>'
          + '<button class="mini" data-deluser="' + esc(u.id) + '">Delete</button></td></tr>';
      }
      html += '</table></div>';
      list.innerHTML = html;
      var btns = list.getElementsByTagName("button");
      for (var b = 0; b < btns.length; b++) {
        (function (node) {
          var role = node.getAttribute("data-role");
          if (role) {
            bind(node, "click", function () {
              authPost("admin-action", { action: "set_role", targetId: node.getAttribute("data-uid"), role: role }, function (st, dt) {
                if (st === 200) { setMsg("Role updated.", "ok"); openAdminUsers(q); }
                else setMsg((dt && dt.error) || "Could not update role.", "err");
              });
            });
            return;
          }
          var delId = node.getAttribute("data-deluser");
          if (delId) {
            bind(node, "click", function () {
              if (window.confirm && !window.confirm("Delete this player and their doodles?")) return;
              authPost("admin-action", { action: "delete_user", targetId: delId }, function (st, dt) {
                if (st === 200) { setMsg("Player deleted.", "ok"); openAdminUsers(q); }
                else setMsg((dt && dt.error) || "Could not delete player.", "err");
              });
            });
          }
        })(btns[b]);
      }
    });
  }

  function openAdminDoodles() {
    var body = el("adminBody");
    body.innerHTML = '<div class="card"><p class="muted">Loading doodles...</p></div>';
    authGet("explore-doodles?show_hidden=1&limit=30", function (status, data) {
      if (!el("adminBody")) return;
      ADMIN.doodles = status === 200 && data ? (data.doodles || []) : [];
      if (!ADMIN.doodles.length) {
        body.innerHTML = '<div class="card"><p class="muted">No doodles found.</p></div>';
        return;
      }
      var html = '<div class="row">';
      for (var i = 0; i < ADMIN.doodles.length; i++) {
        var d = ADMIN.doodles[i];
        html += '<div class="item">'
          + '<canvas id="adCv' + i + '" class="doodle-canvas" width="280" height="210"></canvas>'
          + '<div class="title"><a href="/retro/doodle/' + encodeURIComponent(d.id) + '">' + esc('"' + (d.prompt || "") + '"') + '</a></div>'
          + '<div class="by">' + esc(d.player_name || "Player") + (d.hidden ? ' <span class="pill pink">Hidden</span>' : "") + '</div>'
          + '<button class="mini" data-admindel="' + esc(d.id) + '">Delete</button></div>';
      }
      html += '<div class="clear"></div></div>';
      body.innerHTML = html;
      paintCanvasList(ADMIN.doodles, "adCv");
      var btns = body.getElementsByTagName("button");
      for (var b = 0; b < btns.length; b++) {
        (function (node) {
          var id = node.getAttribute("data-admindel");
          if (!id) return;
          bind(node, "click", function () {
            if (window.confirm && !window.confirm("Delete this doodle?")) return;
            authPost("admin-action", { action: "delete_doodle", targetId: id }, function (st, dt) {
              if (st === 200) { setMsg("Doodle deleted.", "ok"); openAdminDoodles(); }
              else setMsg((dt && dt.error) || "Could not delete doodle.", "err");
            });
          });
        })(btns[b]);
      }
    });
  }

  function openAdminDebug() {
    var body = el("adminBody");
    body.innerHTML = '<div class="card"><div class="label">Give yourself XP / Points</div>'
      + '<div class="label">XP delta (can be negative)</div><input id="dbgXp" class="field" type="text" value="0" />'
      + '<div class="label">Points delta (can be negative)</div><input id="dbgPoints" class="field" type="text" value="0" />'
      + '<button id="dbgGrant" class="btn sm go">Apply</button></div>'
      + '<div class="card"><div class="label">Set item ownership on yourself</div>'
      + '<div class="label">Item id (for example theme-retro, brush-neon)</div><input id="dbgItem" class="field" type="text" value="" />'
      + '<button id="dbgOwn" class="btn sm">Own it</button> <button id="dbgNoOwn" class="btn sm alt">Revoke it</button></div>'
      + '<div id="dbgState" class="card"><p class="muted">Loading state...</p></div>';
    function showState(data) {
      var box = el("dbgState");
      if (!box || !data) return;
      box.innerHTML = '<div class="label">Your debug state</div>'
        + '<p>XP: ' + (data.xp || 0) + ' \\u00b7 Points: ' + (data.points || 0) + ' \\u00b7 Level: ' + (data.level || 1) + '</p>'
        + '<p class="small">Owned items: ' + esc((data.ownedIds || []).join(", ") || "none") + '</p>';
    }
    authPost("admin-debug", { action: "grant", xp: 0, points: 0 }, function (st, dt) {
      if (st === 200) showState(dt);
    });
    bindId("dbgGrant", "click", function () {
      authPost("admin-debug", { action: "grant", xp: el("dbgXp").value, points: el("dbgPoints").value }, function (st, dt) {
        if (st === 200) { showState(dt); setMsg("Updated.", "ok"); }
        else setMsg((dt && dt.error) || "Could not apply.", "err");
      });
    });
    bindId("dbgOwn", "click", function () {
      authPost("admin-debug", { action: "item", itemId: trimStr(el("dbgItem").value), owned: true }, function (st, dt) {
        if (st === 200) { showState(dt); setMsg("Item granted.", "ok"); }
        else setMsg((dt && dt.error) || "Could not grant item.", "err");
      });
    });
    bindId("dbgNoOwn", "click", function () {
      authPost("admin-debug", { action: "item", itemId: trimStr(el("dbgItem").value), owned: false }, function (st, dt) {
        if (st === 200) { showState(dt); setMsg("Item revoked.", "ok"); }
        else setMsg((dt && dt.error) || "Could not revoke item.", "err");
      });
    });
  }
`;

// Account page (ES5): settings, doodles, likes, affiliate, two-factor, delete.
export const ACCOUNT = `
  var ACC = { tab: "settings", me: null, status: null, mfaSetup: null, emailToken: "", deleteToken: "", deleteMethod: "" };
  var ACC_TABS = [
    ["settings", "Settings"],
    ["doodles", "Your doodles"],
    ["likes", "Liked doodles"],
    ["affiliate", "Affiliate & Points"],
    ["mfa", "Two-factor"],
    ["delete", "Delete account"]
  ];

  function initAccount() {
    ACC.tab = readQuery("tab") || PARAMS.tab || "settings";
    loadMe(function (me) {
      ACC.me = me;
      if (!me) {
        el("view").innerHTML = '<h1>Your account</h1><div class="card"><p>Sign in to view your account.</p>'
          + '<a class="btn go" href="/retro/login?returnTo=/retro/account">Sign in</a> '
          + '<a class="btn alt" href="/retro/register">Create account</a></div>';
        return;
      }
      renderAccountShell();
      openAccountTab(ACC.tab);
    });
  }

  function renderAccountShell() {
    var me = ACC.me;
    var lp = levelProgress(me.xp || 0);
    var html = '<h1>Your account</h1>'
      + '<p class="small muted">' + esc(me.full_name || me.email || "") + ' \\u00b7 Level ' + lp.level + ' \\u00b7 ' + (me.xp || 0) + ' XP \\u00b7 ' + (me.points || 0) + ' pts \\u00b7 ' + (me.crowns || 0) + ' crowns</p>'
      + '<div class="tabs">';
    for (var i = 0; i < ACC_TABS.length; i++) {
      html += '<a href="/retro/account?tab=' + ACC_TABS[i][0] + '"' + (ACC.tab === ACC_TABS[i][0] ? ' class="on"' : "") + '>' + ACC_TABS[i][1] + '</a>';
    }
    html += '<div class="clear"></div></div><div id="accBody"></div>';
    el("view").innerHTML = html;
  }

  function openAccountTab(tab) {
    ACC.tab = tab;
    var body = el("accBody");
    if (!body) return;
    setMsg("");
    if (tab === "doodles") { openAccountDoodles(); return; }
    if (tab === "likes") { openAccountLikes(); return; }
    if (tab === "affiliate") { openAccountAffiliate(); return; }
    if (tab === "mfa") { openAccountMfa(); return; }
    if (tab === "delete") { openAccountDelete(); return; }
    openAccountSettings();
  }

  function openAccountSettings() {
    var me = ACC.me;
    var body = el("accBody");
    var vis = me.profileVisibility || (me.isProfilePublic === false ? "private" : "public");
    var html = "";
    if (me.legal && me.legal.needsAcceptance) {
      html += '<div class="card"><div class="label">Updated policies</div>'
        + '<p class="small">Please review the <a href="/retro/terms">Terms of Service</a> and <a href="/retro/privacy">Privacy Policy</a>.</p>'
        + '<button id="legalAccept" class="btn sm go">Accept</button>'
        + '<button id="legalDecline" class="btn sm alt">Decline and delete account</button></div>';
    }
    html += '<div class="card"><div class="label">Profile &amp; privacy</div>'
      + '<div class="label">Display name</div><input id="accName" class="field" type="text" maxlength="60" value="' + esc(me.full_name || "") + '" />'
      + '<div class="label">Bio</div><input id="accBio" class="field" type="text" maxlength="300" value="' + esc(me.bio || "") + '" />'
      + '<div class="label">Profile image URL</div><input id="accImage" class="field" type="text" value="' + esc(me.profileImage || "") + '" />'
      + '<div class="label">Who can see my profile?</div>'
      + '<select id="accVisibility" class="field">'
      + '<option value="public"' + (vis === "public" ? " selected" : "") + '>Public</option>'
      + '<option value="friends"' + (vis === "friends" ? " selected" : "") + '>Friends only</option>'
      + '<option value="private"' + (vis === "private" ? " selected" : "") + '>Private</option>'
      + '</select>'
      + '<label class="small"><input id="accShowDoodles" type="checkbox"' + (me.showDoodles !== false ? " checked" : "") + ' /> Show my doodles on my profile</label><br>'
      + '<label class="small"><input id="accShowStats" type="checkbox"' + (me.showStats !== false ? " checked" : "") + ' /> Show my game stats on my profile</label><br>'
      + '<label class="small"><input id="accLikesPublic" type="checkbox"' + (me.likesPublic !== false ? " checked" : "") + ' /> Tell creators when I like their doodle</label>'
      + '<div style="margin-top:6px"><button id="accSave" class="btn go">Save settings</button>'
      + '<a class="mini" href="/retro/u/' + encodeURIComponent(me.id) + '">View public profile</a>'
      + '<a class="mini" href="/retro/shop">Points Shop</a></div></div>';

    html += '<div class="card"><div class="label">Password</div>'
      + (me.hasPassword ? '<div class="label">Current password</div><input id="accCurPass" class="field" type="password" value="" />' : '')
      + '<div class="label">' + (me.hasPassword ? "New password (8+ characters)" : "Set a password (8+ characters)") + '</div>'
      + '<input id="accNewPass" class="field" type="password" value="" />'
      + '<button id="accPassBtn" class="btn">' + (me.hasPassword ? "Update password" : "Set password") + '</button></div>';

    html += '<div class="card"><div class="label">Connected services</div><div id="providersBox">Loading...</div></div>';
    html += '<div class="card"><div class="label">Friends &amp; invitations</div><div id="friendsBox">Loading...</div></div>';
    html += '<div class="card"><div class="label">Session</div><button id="accSignOut" class="btn alt">Sign out</button></div>';
    body.innerHTML = html;

    bindId("legalAccept", "click", function () {
      authPost("legal-accept", {}, function (status, data) {
        if (status === 200) { setMsg("Thank you.", "ok"); loadMe(function (m) { ACC.me = m; openAccountSettings(); }); }
        else setMsg((data && data.error) || "Could not save.", "err");
      });
    });
    bindId("legalDecline", "click", function () {
      if (!window.confirm || !window.confirm("Decline the updated policies and delete your account?")) return;
      authPost("legal-decline", {}, function (status) {
        if (status === 200) window.location.href = "/retro";
        else setMsg("Could not delete the account.", "err");
      });
    });
    bindId("accSave", "click", function () {
      var payload = {
        full_name: trimStr(el("accName") ? el("accName").value : ""),
        bio: trimStr(el("accBio") ? el("accBio").value : ""),
        profileImage: trimStr(el("accImage") ? el("accImage").value : ""),
        profileVisibility: el("accVisibility") ? el("accVisibility").value : "public",
        showDoodles: !!(el("accShowDoodles") && el("accShowDoodles").checked),
        showStats: !!(el("accShowStats") && el("accShowStats").checked),
        likesPublic: !!(el("accLikesPublic") && el("accLikesPublic").checked)
      };
      authPost("update-profile", payload, function (status, data) {
        if (status === 200) {
          setMsg("Settings saved.", "ok");
          loadMe(function (m) { ACC.me = m; renderAccountShell(); openAccountSettings(); });
        } else {
          setMsg((data && data.error) || "Failed to save settings.", "err");
        }
      });
    });
    bindId("accPassBtn", "click", function () {
      var cur = el("accCurPass") ? el("accCurPass").value : "";
      var next = el("accNewPass") ? el("accNewPass").value : "";
      if (!next || next.length < 8) { setMsg("New password must be at least 8 characters.", "err"); return; }
      authPost("change-password", { currentPassword: cur, newPassword: next }, function (status, data) {
        if (status === 200) {
          setMsg("Password updated.", "ok");
          if (el("accCurPass")) el("accCurPass").value = "";
          if (el("accNewPass")) el("accNewPass").value = "";
        } else {
          setMsg((data && data.error) || "Could not update password.", "err");
        }
      });
    });
    bindId("accSignOut", "click", function () { logout(); });

    authGet("providers", function (status, data) {
      var box = el("providersBox");
      if (!box) return;
      if (status !== 200 || !data) { box.innerHTML = '<p class="muted">Unavailable.</p>'; return; }
      var linked = ACC.me.linkedProviders || [];
      var names = ["google", "github", "discord"];
      var html2 = "";
      for (var i = 0; i < names.length; i++) {
        if (!data[names[i]] && linked.indexOf(names[i]) < 0) continue;
        var label = names[i].charAt(0).toUpperCase() + names[i].substring(1);
        var isLinked = linked.indexOf(names[i]) >= 0;
        html2 += '<div class="row" style="margin-bottom:4px"><div style="float:left"><b>' + label + '</b> '
          + '<span class="small ' + (isLinked ? "" : "muted") + '">' + (isLinked ? "Connected" : "Not connected") + '</span></div>'
          + '<div style="float:right">'
          + (isLinked
            ? '<button class="mini" data-unlink="' + names[i] + '">Unlink</button>'
            : '<a class="mini" href="/api/base44/auth/oauth-' + names[i] + '?returnTo=/retro/account">Connect</a>')
          + '</div><div class="clear"></div></div>';
      }
      box.innerHTML = html2 || '<p class="muted">No connected services are configured.</p>';
      var btns = box.getElementsByTagName("button");
      for (var b = 0; b < btns.length; b++) {
        (function (node) {
          var prov = node.getAttribute("data-unlink");
          if (!prov) return;
          bind(node, "click", function () {
            authPost("unlink-oauth", { provider: prov }, function (s2, d2) {
              if (s2 === 200) { setMsg("Unlinked.", "ok"); loadMe(function (m) { ACC.me = m; openAccountSettings(); }); }
              else setMsg((d2 && d2.error) || "Could not unlink.", "err");
            });
          });
        })(btns[b]);
      }
    });

    authGet("friends", function (status, data) {
      var box = el("friendsBox");
      if (!box) return;
      if (status !== 200 || !data) { box.innerHTML = '<p class="muted">Sign in to see friends.</p>'; return; }
      var html3 = "";
      var friends = data.friends || [];
      if (friends.length) {
        html3 += '<div class="label">Friends</div>';
        for (var i = 0; i < friends.length; i++) {
          html3 += '<div><a href="/retro/u/' + encodeURIComponent(friends[i].id) + '">' + esc(friends[i].full_name) + '</a> '
            + '<span class="small muted">' + (friends[i].isOnline ? "Online" : "Offline") + '</span></div>';
        }
      } else {
        html3 += '<p class="small muted">No friends yet. Follow players on their profiles, and when they follow back you are friends.</p>';
      }
      var invites = data.invites || [];
      if (invites.length) {
        html3 += '<div class="label" style="margin-top:6px">Room invitations</div>';
        for (var j = 0; j < invites.length; j++) {
          html3 += '<div>' + esc(invites[j].fromName) + ' invited you to room '
            + '<a href="/retro/room/' + encodeURIComponent(invites[j].roomCode) + '"><b>' + esc(invites[j].roomCode) + '</b></a> '
            + '<button class="mini" data-dismiss-invite="' + esc(invites[j].id) + '">Dismiss</button></div>';
        }
      }
      box.innerHTML = html3;
      var btns = box.getElementsByTagName("button");
      for (var b = 0; b < btns.length; b++) {
        (function (node) {
          var id = node.getAttribute("data-dismiss-invite");
          if (!id) return;
          bind(node, "click", function () {
            authPost("invite-dismiss", { inviteId: id }, function () { openAccountSettings(); });
          });
        })(btns[b]);
      }
    });
  }

  function openAccountDoodles() {
    var body = el("accBody");
    body.innerHTML = '<div class="card"><p class="muted">Loading your doodles...</p></div>';
    var where = encodeURIComponent(JSON.stringify({ created_by_id: ACC.me.id }));
    xhr("GET", "/api/base44/entities/Doodle?where=" + where + "&orderBy=-created_date&limit=50", null, function (status, data) {
      if (!el("accBody")) return;
      var items = status === 200 && data && data.items ? data.items : [];
      var html = '<div class="card"><div class="label">Your doodles (' + items.length + ')</div>'
        + '<p class="small muted">Everything you have drawn while signed in. Choose Public, Unlisted, or Private on each doodle.</p>'
        + (items.length ? '<button id="accDeleteAll" class="btn sm alt">Delete all my doodles</button>' : '')
        + '</div>';
      if (!items.length) {
        html += '<div class="card"><p class="muted">Nothing in the drawer yet. Play a game while signed in and every doodle you draw lands here.</p>'
          + '<a class="btn sm" href="/retro">Play</a></div>';
      } else {
        html += '<div class="row">';
        for (var i = 0; i < items.length; i++) {
          var d = items[i];
          var vis = d.visibility || "public";
          html += '<div class="item">'
            + '<canvas id="accDv' + i + '" class="doodle-canvas" width="280" height="210"></canvas>'
            + '<div class="title"><a href="/retro/doodle/' + encodeURIComponent(d.id) + '">' + esc('"' + (d.prompt || "") + '"') + '</a></div>'
            + '<select class="field" data-vis="' + i + '" style="font-size:10px;padding:3px;margin:3px 0">'
            + '<option value="public"' + (vis === "public" ? " selected" : "") + '>Public</option>'
            + '<option value="unlisted"' + (vis === "unlisted" ? " selected" : "") + '>Unlisted</option>'
            + '<option value="private"' + (vis === "private" ? " selected" : "") + '>Private</option>'
            + '</select>'
            + '<button class="mini" data-del="' + esc(d.id) + '">Delete</button>'
            + '</div>';
        }
        html += '<div class="clear"></div></div>';
      }
      body.innerHTML = html;
      if (items.length) paintCanvasList(items, "accDv");
      var selects = body.getElementsByTagName("select");
      for (var s = 0; s < selects.length; s++) {
        (function (node) {
          var idx = node.getAttribute("data-vis");
          if (idx === null) return;
          bind(node, "change", function () {
            var doodle = items[parseInt(idx, 10)];
            if (!doodle) return;
            xhr("PATCH", "/api/base44/entities/Doodle?id=" + encodeURIComponent(doodle.id), { visibility: node.value }, function (st, dt) {
              if (st === 200) setMsg("Visibility updated.", "ok");
              else setMsg((dt && dt.error) || "Could not update visibility.", "err");
            });
          });
        })(selects[s]);
      }
      var btns = body.getElementsByTagName("button");
      for (var b = 0; b < btns.length; b++) {
        (function (node) {
          var delId = node.getAttribute("data-del");
          if (delId) {
            bind(node, "click", function () {
              if (window.confirm && !window.confirm("Delete this doodle?")) return;
              xhr("DELETE", "/api/base44/entities/Doodle", { where: { id: delId } }, function (st, dt) {
                if (st === 200) { setMsg("Doodle deleted.", "ok"); openAccountDoodles(); }
                else setMsg((dt && dt.error) || "Could not delete doodle.", "err");
              });
            });
          }
        })(btns[b]);
      }
      bindId("accDeleteAll", "click", function () {
        if (window.confirm && !window.confirm("Delete all your doodles? This cannot be undone.")) return;
        xhr("DELETE", "/api/base44/entities/Doodle", { where: { created_by_id: ACC.me.id } }, function (st) {
          if (st === 200) { setMsg("All your doodles were deleted.", "ok"); openAccountDoodles(); }
          else setMsg("Could not delete your doodles.", "err");
        });
      });
    });
  }

  function openAccountLikes() {
    var body = el("accBody");
    body.innerHTML = '<div class="card"><p class="muted">Loading liked doodles...</p></div>';
    authGet("liked-doodles", function (status, data) {
      if (!el("accBody")) return;
      var items = status === 200 && data ? (data.doodles || []) : [];
      var html = '<div class="card"><div class="label">Liked doodles (' + items.length + ')</div>'
        + '<p class="small muted">Your liked doodles are private and only visible to you.</p></div>';
      if (!items.length) {
        html += '<div class="card"><p class="muted">No liked doodles yet. Like drawings on the <a href="/retro/explore">Explore page</a>.</p></div>';
      } else {
        html += '<div class="row">';
        for (var i = 0; i < items.length; i++) {
          var d = items[i];
          html += '<div class="item"><a href="/retro/doodle/' + encodeURIComponent(d.id) + '">'
            + '<canvas id="lkCv' + i + '" class="doodle-canvas" width="280" height="210"></canvas></a>'
            + '<div class="title"><a href="/retro/doodle/' + encodeURIComponent(d.id) + '">' + esc('"' + (d.prompt || "") + '"') + '</a></div>'
            + '<div class="by">' + esc(d.player_name || "Player") + '</div></div>';
        }
        html += '<div class="clear"></div></div>';
      }
      body.innerHTML = html;
      if (items.length) paintCanvasList(items, "lkCv");
    });
  }

  function openAccountAffiliate() {
    var body = el("accBody");
    body.innerHTML = '<div class="card"><p class="muted">Loading affiliate details...</p></div>';
    authGet("affiliate", function (status, data) {
      if (!el("accBody")) return;
      if (status !== 200 || !data) {
        body.innerHTML = '<div class="card"><p class="muted">' + esc((data && data.error) || "Could not load your invite link.") + '</p></div>';
        return;
      }
      var referrals = data.referrals || [];
      var html = '<div class="card"><div class="label">Invite friends</div>'
        + '<p>You and each new friend get +' + ((data.reward && data.reward.xp) || 1000) + ' XP and +' + ((data.reward && data.reward.points) || 500) + ' Points.</p>'
        + '<p class="small">Rewarded friends: ' + (data.rewardedCount || 0) + ' / ' + (data.max || 5) + ' \\u00b7 slots left: ' + (data.slotsLeft || 0) + '</p>'
        + '<div class="label">Your invite code</div>'
        + '<input class="field" type="text" readonly value="' + esc(data.code || "") + '" />'
        + '<div class="label">Your invite link</div>'
        + '<input class="field" type="text" readonly value="' + esc(data.link || "") + '" />'
        + '<p class="small muted">Friends can enter your code on the retro signup page, or open your link.</p></div>';
      html += '<div class="card"><div class="label">Referrals</div>';
      if (!referrals.length) {
        html += '<p class="muted">No invites yet. Rewards are added when a new player verifies their email.</p>';
      } else {
        html += '<table class="table"><tr><th>Player</th><th>Status</th></tr>';
        for (var i = 0; i < referrals.length; i++) {
          var r = referrals[i];
          html += '<tr><td>' + esc(r.name || "Friend") + '</td><td>' + esc(r.status) + '</td></tr>';
        }
        html += '</table>';
      }
      html += '</div>';
      body.innerHTML = html;
    });
  }

  function openAccountMfa() {
    var body = el("accBody");
    body.innerHTML = '<div class="card"><p class="muted">Loading two-factor settings...</p></div>';
    authGet("mfa-status", function (status, data) {
      if (!el("accBody")) return;
      if (status !== 200 || !data) {
        body.innerHTML = '<div class="card"><p class="muted">Could not load two-factor settings.</p></div>';
        return;
      }
      ACC.status = data;
      var html = '<div class="card"><div class="label">Authenticator app</div>'
        + '<p class="small">' + (data.totpEnabled ? "Enabled - a 6-digit code is required at sign-in." : "Use any TOTP app such as Google Authenticator or Aegis.") + '</p>';
      if (!data.totpEnabled) {
        if (ACC.mfaSetup) {
          html += '<div class="label">Secret</div><input class="field" type="text" readonly value="' + esc(ACC.mfaSetup.secret_formatted || ACC.mfaSetup.secret || "") + '" />';
          if (ACC.mfaSetup.qr_code) html += '<img src="' + esc(ACC.mfaSetup.qr_code) + '" width="180" height="180" alt="QR code" style="border:1px solid #2C2249" />';
          html += '<div class="label">Setup link</div><input class="field" type="text" readonly value="' + esc(ACC.mfaSetup.otpauth_url || "") + '" />'
            + '<div class="label">Enter the 6-digit code from your app</div>'
            + '<input id="totpEnableCode" class="field" type="text" maxlength="6" value="" />'
            + '<button id="totpEnableBtn" class="btn sm go">Turn on authenticator</button>'
            + '<button id="totpCancelBtn" class="mini">Cancel</button>';
        } else {
          html += '<button id="totpSetupBtn" class="btn sm">Set up authenticator app</button>';
        }
      } else {
        html += '<div class="label">Enter a code to turn it off</div>'
          + '<input id="totpDisableCode" class="field" type="text" maxlength="6" value="" />'
          + '<button id="totpDisableBtn" class="btn sm alt">Turn off authenticator</button>';
      }
      html += '</div>';
      html += '<div class="card"><div class="label">Email codes</div>';
      if (!data.emailConfigured) {
        html += '<p class="small muted">Email codes are not configured on this server.</p>';
      } else if (!ACC.emailToken) {
        html += '<p class="small">' + (data.emailEnabled ? "Enabled" : "Not enabled") + '</p>'
          + '<button id="emailStartBtn" class="btn sm" data-action="' + (data.emailEnabled ? "disable" : "enable") + '">'
          + (data.emailEnabled ? "Turn off email codes" : "Turn on email codes") + '</button>';
      } else {
        html += '<p class="small">Enter the code sent to your email.</p>'
          + '<input id="emailCodeInput" class="field" type="text" maxlength="6" value="" />'
          + '<button id="emailFinishBtn" class="btn sm go">Verify code</button>';
      }
      html += '</div>';
      html += '<div class="card"><div class="label">Passkeys (' + ((data.passkeys && data.passkeys.length) || 0) + ')</div>';
      if (!data.passkeys || !data.passkeys.length) {
        html += '<p class="small muted">No passkeys yet. Passkeys need a modern browser, so add them on the main site.</p>';
      } else {
        for (var i = 0; i < data.passkeys.length; i++) {
          html += '<div class="row"><span>' + esc(data.passkeys[i].name || "Passkey") + '</span> '
            + '<button class="mini" data-remove-passkey="' + esc(data.passkeys[i].id) + '">Remove</button></div>';
        }
      }
      html += '</div>';
      body.innerHTML = html;

      bindId("totpSetupBtn", "click", function () {
        authPost("mfa/totp/setup", {}, function (st, dt) {
          if (st === 200 && dt) { ACC.mfaSetup = dt; openAccountMfa(); }
          else setMsg((dt && dt.error) || "Could not start authenticator setup.", "err");
        });
      });
      bindId("totpEnableBtn", "click", function () {
        var code = trimStr(el("totpEnableCode") ? el("totpEnableCode").value : "");
        authPost("mfa/totp/enable", { code: code }, function (st, dt) {
          if (st === 200) { ACC.mfaSetup = null; setMsg("Authenticator app is on.", "ok"); openAccountMfa(); }
          else setMsg((dt && dt.error) || "That code did not work.", "err");
        });
      });
      bindId("totpCancelBtn", "click", function () { ACC.mfaSetup = null; openAccountMfa(); });
      bindId("totpDisableBtn", "click", function () {
        var code2 = trimStr(el("totpDisableCode") ? el("totpDisableCode").value : "");
        authPost("mfa/totp/disable", { code: code2 }, function (st, dt) {
          if (st === 200) { setMsg("Authenticator app is off.", "ok"); openAccountMfa(); }
          else setMsg((dt && dt.error) || "That code did not work.", "err");
        });
      });
      bindId("emailStartBtn", "click", function () {
        var action = el("emailStartBtn").getAttribute("data-action");
        authPost("mfa/email/start", { action: action }, function (st, dt) {
          if (st === 200 && dt && dt.token) {
            ACC.emailToken = dt.token;
            ACC.emailAction = action;
            setMsg("Email code sent.", "ok");
            openAccountMfa();
          } else setMsg((dt && dt.error) || "Could not send the email code.", "err");
        });
      });
      bindId("emailFinishBtn", "click", function () {
        var code3 = trimStr(el("emailCodeInput") ? el("emailCodeInput").value : "");
        authPost("mfa/email/finish", { token: ACC.emailToken, code: code3, action: ACC.emailAction || "enable" }, function (st, dt) {
          if (st === 200) { ACC.emailToken = ""; setMsg("Email codes updated.", "ok"); openAccountMfa(); }
          else setMsg((dt && dt.error) || "That code did not work.", "err");
        });
      });
      var btns = body.getElementsByTagName("button");
      for (var b = 0; b < btns.length; b++) {
        (function (node) {
          var pk = node.getAttribute("data-remove-passkey");
          if (!pk) return;
          bind(node, "click", function () {
            authPost("passkeys/remove", { id: pk }, function (st, dt) {
              if (st === 200) { setMsg("Passkey removed.", "ok"); openAccountMfa(); }
              else setMsg((dt && dt.error) || "Could not remove the passkey.", "err");
            });
          });
        })(btns[b]);
      }
    });
  }

  function openAccountDelete() {
    var body = el("accBody");
    body.innerHTML = '<div class="card"><p class="muted">Loading...</p></div>';
    authGet("mfa-status", function (status, data) {
      if (!el("accBody")) return;
      if (status !== 200 || !data) {
        body.innerHTML = '<div class="card"><p class="muted">Could not load verification methods.</p></div>';
        return;
      }
      var methods = [];
      if (data.hasPassword) methods.push(["password", "Password"]);
      if (data.totpEnabled) methods.push(["totp", "Authenticator app"]);
      if (data.emailEnabled) methods.push(["email", "Email code"]);
      if (data.passkeys && data.passkeys.length) methods.push(["passkey", "Passkey (needs modern browser)"]);
      var html = '<div class="card"><div class="label">Delete your account</div>'
        + '<p class="small">This permanently removes your profile, doodles and game history and signs you out. Confirm with your password or a two-factor method.</p>';
      if (!methods.length) {
        html += '<p class="muted">No verification method is set up. Add a password or two-factor method first.</p>';
      } else {
        html += '<div class="label">Verify with</div><select id="delMethod" class="field">';
        for (var i = 0; i < methods.length; i++) {
          html += '<option value="' + methods[i][0] + '">' + methods[i][1] + '</option>';
        }
        html += '</select>'
          + '<div class="label">Password or 6-digit code</div>'
          + '<input id="delSecret" class="field" type="password" value="" />'
          + '<button id="delEmailSend" class="mini">Send email code</button>'
          + '<label class="small" style="display:block;margin:6px 0"><input id="delConfirm" type="checkbox" /> I understand this cannot be undone.</label>'
          + '<button id="delBtn" class="btn go">Delete my account</button>';
      }
      html += '</div>';
      body.innerHTML = html;
      bindId("delEmailSend", "click", function () {
        authPost("delete-account/email/send", {}, function (st, dt) {
          if (st === 200 && dt && dt.emailToken) {
            ACC.deleteToken = dt.emailToken;
            setMsg("Email code sent. Enter it and click Delete my account.", "ok");
          } else setMsg((dt && dt.error) || "Could not send the email code.", "err");
        });
      });
      bindId("delBtn", "click", function () {
        if (!(el("delConfirm") && el("delConfirm").checked)) { setMsg("Tick the box to confirm.", "err"); return; }
        var method = el("delMethod") ? el("delMethod").value : "";
        var secret = el("delSecret") ? el("delSecret").value : "";
        var payload = { method: method };
        if (method === "password") payload.password = secret;
        else if (method === "totp") payload.code = trimStr(secret);
        else if (method === "email") { payload.code = trimStr(secret); payload.emailToken = ACC.deleteToken; }
        else { setMsg("Passkeys need a modern browser. Use another method.", "err"); return; }
        authPost("delete-account", payload, function (st, dt) {
          if (st === 200) {
            setMsg("Your account was deleted.", "ok");
            window.location.href = "/retro";
          } else {
            setMsg((dt && dt.error) || "Could not delete your account.", "err");
          }
        });
      });
    });
  }
`;

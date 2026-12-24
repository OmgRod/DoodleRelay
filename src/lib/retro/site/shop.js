// Points Shop page (ES5): catalog comes from the server boot JSON.
export const SHOP = `
  var SHOP = { cat: "theme", me: null, boot: CFG.shop || { catalog: {}, categories: [], shopItems: [], levelUnlocks: [] } };

  function shopLevel(xp) { return levelProgress(xp).level; }

  function shopItemOwned(item, me) {
    if (!me) return false;
    if (item.source === "default") return true;
    var owned = me.ownedIds || [];
    if (owned.indexOf("revoked:" + item.id) >= 0) return false;
    if (item.source === "level" && shopLevel(me.xp || 0) >= (item.level || 1)) return true;
    return owned.indexOf(item.id) >= 0;
  }

  function shopItemEquipped(item, me) {
    if (!me || !me.equipped) return false;
    var group = SHOP.boot.catalog[item.category] || {};
    var keys = [];
    for (var k in group) { if (group.hasOwnProperty(k)) keys.push(k); }
    var equippedKey = me.equipped[item.category];
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] === equippedKey && group[keys[i]].id === item.id) return true;
      if (group[keys[i]].id === equippedKey && group[keys[i]].id === item.id) return true;
    }
    return false;
  }

  function initShop() {
    loadMe(function () {
      SHOP.me = ME;
      renderShop();
    });
  }

  function renderShop() {
    var me = SHOP.me;
    var lp = levelProgress(me ? me.xp || 0 : 0);
    var html = '<h1>Points Shop</h1>'
      + '<p class="small muted">Earn XP and Points in matches. Levels unlock milestone perks; Points buy cosmetics.</p>';
    if (me) {
      html += '<div class="row"><span class="pill">Level ' + lp.level + '</span>'
        + '<span class="pill gold">' + (me.points || 0) + ' pts</span>'
        + '<span class="pill">' + (me.crowns || 0) + ' crowns</span>'
        + '<span class="pill pink">' + (me.xp || 0) + ' XP</span></div>'
        + '<div class="progress"><div style="width:' + lp.percent + '%"></div></div>';
    } else {
      html += '<div class="card"><p>Sign in to earn Points and buy items.</p>'
        + '<a class="btn go" href="/retro/login?returnTo=/retro/shop">Sign in</a></div>';
    }
    html += '<div class="tabs">';
    var cats = SHOP.boot.categories || [];
    for (var c = 0; c < cats.length; c++) {
      html += '<a href="#" data-cat="' + cats[c].key + '"' + (SHOP.cat === cats[c].key ? ' class="on"' : "") + '>' + esc(cats[c].label) + '</a>';
    }
    html += '<div class="clear"></div></div>';
    html += '<div id="shopItems">';
    var items = SHOP.boot.catalog[SHOP.cat] || [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var owned = shopItemOwned(item, me);
      var equipped = shopItemEquipped(item, me);
      html += '<div class="card">'
        + '<div class="row"><div style="float:left;max-width:70%"><b>' + esc(item.name) + '</b>'
        + (equipped ? ' <span class="pill pink">Equipped</span>' : owned ? ' <span class="pill">Owned</span>' : '')
        + '</div><div style="float:right;font-weight:bold">'
        + (item.source === "level" ? 'Level ' + item.level : item.price ? item.price + ' pts' : 'Free')
        + '</div><div class="clear"></div></div>';
      if (item.category === "brush" && item.colors) {
        html += '<div class="row" style="margin:4px 0">';
        for (var col = 0; col < item.colors.length; col++) {
          html += '<span style="display:block;float:left;width:18px;height:18px;margin:0 3px 3px 0;border:1px solid #2C2249;background:' + item.colors[col] + '"></span>';
        }
        html += '<div class="clear"></div></div>';
      }
      if (item.category === "emoji" && item.emojis) {
        html += '<div style="font-size:18px;margin:4px 0">' + esc(item.emojis.join ? item.emojis.join(" ") : item.emojis) + '</div>';
      }
      if (item.category === "theme" && item.preview) {
        html += '<div class="small muted">Preview: ' + esc(item.preview.join ? item.preview.join(" / ") : item.preview) + '</div>';
      }
      if (owned && !equipped && item.category !== "promptPack") {
        html += '<button class="mini go" data-equip="' + esc(item.id) + '" data-ecat="' + item.category + '">Equip</button>';
      }
      if (!owned && item.source === "shop" && me) {
        var canBuy = (me.points || 0) >= (item.price || 0);
        html += '<button class="mini' + (canBuy ? " go" : " off") + '" data-buy="' + esc(item.id) + '"' + (canBuy ? "" : " disabled") + '>'
          + (canBuy ? 'Buy for ' + item.price + ' pts' : 'Not enough Points') + '</button>';
      }
      if (!owned && item.source === "level") {
        html += '<span class="small muted">Off sale \\u2014 unlock at Level ' + item.level + '</span>';
      }
      html += '</div>';
    }
    html += '</div>';
    html += '<h2>Level rewards</h2><div class="card small">';
    var unlocks = SHOP.boot.levelUnlocks || [];
    for (var u = 0; u < unlocks.length; u++) {
      var row = unlocks[u];
      if (me && lp.level >= row.level) {
        html += '<div>Level ' + row.level + ': ' + esc(row.name) + ' \\u2713</div>';
      }
    }
    html += '</div>';
    html += '<h2>Affiliate program</h2><div class="card small">'
      + '<p>Invite friends: you and each new friend get +' + ((SHOP.boot.affiliate && SHOP.boot.affiliate.reward.xp) || 1000) + ' XP and +' + ((SHOP.boot.affiliate && SHOP.boot.affiliate.reward.points) || 500) + ' Points. Get your link on the <a href="/retro/account?tab=affiliate">account page</a>.</p></div>';
    el("view").innerHTML = html;
    var tabs = el("view").getElementsByTagName("a");
    for (var t = 0; t < tabs.length; t++) {
      (function (node) {
        var cat = node.getAttribute("data-cat");
        if (!cat) return;
        bind(node, "click", function (ev) {
          if (ev && ev.preventDefault) ev.preventDefault();
          SHOP.cat = cat;
          renderShop();
        });
      })(tabs[t]);
    }
    var buttons = el("view").getElementsByTagName("button");
    for (var b = 0; b < buttons.length; b++) {
      (function (node) {
        var buyId = node.getAttribute("data-buy");
        if (buyId) {
          bind(node, "click", function () {
            if (node.disabled) return;
            setMsg("Buying...");
            authPost("shop-buy", { itemId: buyId }, function (status, data) {
              if (status === 200) {
                setMsg("Bought!", "ok");
                loadMe(function () { SHOP.me = ME; renderShop(); });
              } else {
                setMsg((data && data.error) || "Could not buy that item.", "err");
              }
            });
          });
          return;
        }
        var equipId = node.getAttribute("data-equip");
        if (equipId) {
          bind(node, "click", function () {
            var cat2 = node.getAttribute("data-ecat");
            authPost("shop-equip", { category: cat2, itemId: equipId }, function (status, data) {
              if (status === 200) {
                setMsg("Equipped!", "ok");
                loadMe(function () { SHOP.me = ME; renderShop(); });
              } else {
                setMsg((data && data.error) || "Could not equip that item.", "err");
              }
            });
          });
        }
      })(buttons[b]);
    }
  }
`;

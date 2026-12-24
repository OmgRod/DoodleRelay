// Boot and page dispatch for the retro website pages (ES5).
export const SITE_MAIN = `
  function bootPage() {
    updateWho();
    initRetroAnalytics();
    if (PAGE === "home") initHome();
    else if (PAGE === "explore") renderExplore();
    else if (PAGE === "doodle") initDoodlePage(PARAMS.id || "");
    else if (PAGE === "profile") initProfile(PARAMS.id || "");
    else if (PAGE === "solo") initSolo();
    else if (PAGE === "shop") initShop();
    else if (PAGE === "account") initAccount();
    else if (PAGE === "admin") initAdmin();
    else if (PAGE === "login") renderLogin();
    else if (PAGE === "register") renderRegister();
    else if (PAGE === "forgot") renderForgot();
    else if (PAGE === "reset") renderReset();
    else if (PAGE === "mfa") renderMfaPage();
  }

  loadMe(function () {
    bootPage();
  });
`;

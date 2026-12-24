// Retro home page: create room, join by code, quick join.
export const HOME = `
  function initHome() {
    bindId("createBtn", "click", function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      setMsg("Creating room...");
      xhr("POST", "/api/relay/rooms", {}, function (status, data) {
        if (status >= 200 && status < 300 && data && data.code) {
          window.location.href = "/retro/room/" + cleanCode(data.code);
        } else {
          setMsg("Could not create a room. Try again.", "err");
        }
      });
    });
    bindId("codeBtn", "click", function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      var node = el("codeInput");
      var code = cleanCode(node ? node.value : "");
      if (code.length !== 9) {
        setMsg("That code is 8 letters and numbers.", "err");
        return;
      }
      window.location.href = "/retro/room/" + code;
    });
    bindId("codeInput", "keypress", function (ev) {
      var key = ev.keyCode || ev.which;
      if (key === 13) {
        if (ev.preventDefault) ev.preventDefault();
        var btn = el("codeBtn");
        if (btn && btn.click) btn.click();
      }
    });
  }
`;

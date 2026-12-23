// Nintendo 3DS family detection from the user agent.
// The UA only separates the two generations:
//   legacy: "Mozilla/5.0 (Nintendo 3DS; U; ; en) Version/1.7636.EU"  -> 3DS, 3DS XL, 2DS
//   new:    "... (New Nintendo 3DS like iPhone) ... NX/3.0.0.5.24 ..." -> New 3DS, New 3DS XL, New 2DS XL
// The UA cannot tell XL from non-XL (same string, different panel size).
// All models share the same screen shape: top 5:3 (400x240), bottom 4:3 (320x240).

export const DEVICE = `
  function detectDevice() {
    var ua = "";
    try { ua = String(window.navigator.userAgent || ""); } catch (e) { ua = ""; }
    var device = { family: "other", model: "", region: "", legacy: false, isNew: false };

    if (ua.indexOf("New Nintendo 3DS") >= 0) {
      device.family = "new";
      device.isNew = true;
      device.model = "New 3DS / New 3DS XL / New 2DS XL";
    } else if (ua.indexOf("Nintendo 3DS") >= 0) {
      device.family = "legacy";
      device.legacy = true;
      device.model = "3DS / 3DS XL / 2DS";
    }

    var regionMatch = ua.match(/\\b(EU|US|JP)\\b/);
    if (regionMatch) device.region = regionMatch[1];

    if (device.family !== "other") {
      try {
        var root = document.documentElement;
        if (root && root.className !== undefined) {
          root.className = (root.className ? root.className + " " : "") + "device-" + device.family;
        }
      } catch (e2) { /* ignore */ }
    }
    return device;
  }
`;

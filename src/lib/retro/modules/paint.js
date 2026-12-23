// Canvas painting helpers for the retro client (ES5).

export const PAINT = `
  function paint(ctx, list, w, h, ar) {
    if (!ctx) return;
    ctx.fillStyle = "#FAFAFF";
    ctx.fillRect(0, 0, w, h);
    var ratio = Number(ar);
    if (!ratio || ratio <= 0) ratio = 4 / 3;
    var bw = w;
    var bh = h;
    var bx = 0;
    var by = 0;
    if (Math.abs(w / h - ratio) > 0.02) {
      if (ratio > w / h) {
        bh = w / ratio;
        by = (h - bh) / 2;
      } else {
        bw = h * ratio;
        bx = (w - bw) / 2;
      }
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
        else ctx.rect(bx + st.p[0] * bw, by + st.p[1] * bh, 1, 1);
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

  function strokesToDataURL(strokes, ar) {
    var canvas = document.createElement("canvas");
    if (!canvas || !canvas.getContext) return "";
    canvas.width = 240;
    canvas.height = 180;
    var ctx = canvas.getContext("2d");
    paint(ctx, strokes || [], 240, 180, ar);
    try { return canvas.toDataURL(); } catch (e) { return ""; }
  }

  function paintPad() {
    var canvas = el("pad");
    if (!canvas || !canvas.getContext) return;
    paint(canvas.getContext("2d"), strokes, PAD_W, PAD_H, PAD_W / PAD_H);
  }

  function paintBoard(drawing, ar) {
    var canvas = el("board");
    if (!canvas || !canvas.getContext) return;
    paint(canvas.getContext("2d"), drawing || [], BOARD_W, BOARD_H, ar);
  }
`;

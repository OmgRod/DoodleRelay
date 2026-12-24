// Top screen rendering for the retro client (ES5).

export const TOP = `
  function phaseHead() {
    if (!state) return "";
    if (state.phase === "lobby") return "LOBBY";
    if (state.phase === "prompts") {
      return (state.mode === "animation" || (assignment && assignment.kind === "draw")) ? "FRAME 1" : "PROMPTS";
    }
    if (state.phase === "turn") return assignment && assignment.kind === "guess" ? "GUESS" : "DRAW";
    if (state.phase === "reveal") return "REVEAL";
    return "";
  }

  function timeLeft() {
    var deadline = (assignment && assignment.deadline) || (state && state.deadline) || 0;
    if (!deadline) return "";
    var left = Math.round((deadline - now()) / 1000);
    if (left < 0) left = 0;
    return "\\u00b7 " + left + "s";
  }

  function renderTop() {
    var statusText = "";
    var subText = "";
    var board = el("board");
    var list = el("list");
    var players = el("players");

    board.style.display = "none";
    list.style.display = "none";
    list.style.height = "106px";
    list.style.overflow = "auto";
    el("status").style.display = "";
    el("sub").style.display = "";
    el("roomLabel").innerHTML = mode === "quick" ? '<a href="/retro">QUICK JOIN</a>' : (room ? '<a href="/retro">' + esc(room) + '</a>' : '<a href="/retro">NO ROOM</a>');
    el("phaseLabel").innerHTML = state ? phaseHead() + " " + timeLeft() : "";

    if (!state) {
      players.innerHTML = "";
      if (mode === "quick") {
        statusText = "Finding a room\\u2026";
        subText = waiting > 1 ? waiting + " players waiting" : "You are first in the queue";
      } else {
        statusText = room ? "Joining the room\\u2026" : "Enter a room code";
        subText = room ? "" : "Or let Quick Join find players for you";
      }
    } else {
      players.innerHTML = seatsText();
      var you = state.you;
      var settings = settingsOf();
      var joined = !!(you && you.name);
      var modeLabel = "Normal";
      for (var m = 0; m < MODES.length; m++) {
        if (MODES[m][0] === state.mode) modeLabel = MODES[m][1];
      }
      var settingsText = modeLabel + (settings.untimed ? " \\u00b7 no timer" : " \\u00b7 " + settings.drawSeconds + "s draw") + " \\u00b7 closing " + (settings.closingStep ? "on" : "off");

      if (!joined) {
        statusText = "What should we call you?";
        subText = "Type a name below to join the room.";
      } else if (state.phase === "lobby") {
        statusText = "Room " + room;
        subText = state.seats.length + " in the lobby \\u2014 " + (you.isHost ? "you are the host" : "waiting for the host") + " \\u00b7 " + settingsText;
      } else if (state.phase === "prompts") {
        if (assignment && assignment.kind === "draw") {
          if (stageDone()) {
            statusText = "Frame locked in";
            subText = "Waiting for the other first frames.";
            var seedShown = (assignment.mine && assignment.mine.length) ? assignment.mine : strokes;
            if (seedShown && seedShown.length) {
              board.style.display = "block";
              paintBoard(seedShown, assignment.ar || PAD_W / PAD_H);
            }
          } else {
            statusText = "Draw the first frame";
            subText = assignment.stageValue || "Draw anything you like \\u2014 it starts the loop";
          }
        } else if (stageDone()) {
          var mine = assignment && assignment.mine ? assignment.mine : "";
          statusText = mine ? "\\u201c" + mine + "\\u201d" : "Prompt locked in";
          subText = "Someone is about to try to draw that.";
        } else {
          statusText = "Write a prompt";
          subText = "Something silly for the next player to draw";
        }
      } else if (state.phase === "turn") {
        if (!assignment) {
          statusText = "Passing the book\\u2026";
          subText = "";
        } else if (assignment.kind === "draw") {
          if (state.mode === "animation") {
            statusText = "Redraw it";
            subText = assignment.stageValue || "Copy the frame before, then move it a little";
            if (assignment.reference && assignment.reference.length) {
              board.style.display = "block";
              paintBoard(assignment.reference, assignment.ar || 4 / 3);
            }
          } else if (stageDone()) {
            statusText = "Draw this";
            subText = "Doodle sent \\u2014 waiting for the others.";
            var ownShown = (assignment.mine && assignment.mine.length) ? assignment.mine : strokes;
            if (ownShown && ownShown.length) {
              board.style.display = "block";
              paintBoard(ownShown, assignment.ar || PAD_W / PAD_H);
            }
          } else {
            statusText = "Draw: " + (assignment.prompt || "anything");
            subText = assignment.stageLabel || "Draw this";
          }
        } else {
          board.style.display = "block";
          paintBoard(assignment.drawing || [], assignment.ar || 4 / 3);
          statusText = "What is this drawing?";
          subText = stageDone() ? "Guess sent" : "Type your guess below";
        }
      } else if (state.phase === "reveal") {
        var reveal = state.reveal;
        if (!reveal || !reveal.book) {
          statusText = "The reveal";
          subText = "";
        } else {
          statusText = "Book " + ((reveal.index || 0) + 1) + " of " + reveal.total;
          subText = "";
          var bookKey = (reveal.index || 0) + ":" + (reveal.book.pages ? reveal.book.pages.length : 0);
          if (bookKey !== revealKey || !revealSlides.length) {
            revealKey = bookKey;
            revealSlides = buildRevealSlides(reveal.book);
            revealSlide = 0;
            revealNextAt = now() + 2600;
          }
          if (revealSlide >= revealSlides.length) revealSlide = 0;
          // The reveal plays on the main screen one page at a time: no scrolling.
          el("status").style.display = "none";
          el("sub").style.display = "none";
          list.style.display = "block";
          list.style.height = "162px";
          list.style.overflow = "hidden";
          list.innerHTML = '<div class="rslide">' + revealSlides[revealSlide] + "</div>"
            + '<div class="rdots">' + (revealSlide + 1) + "/" + revealSlides.length + "</div>";
        }
      }
    }

    el("status").innerHTML = esc(statusText);
    el("sub").innerHTML = notice ? esc(notice) : esc(subText);
  }
`;

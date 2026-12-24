import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { BRUSHES, brushFor, isItemOwned, normalizeEquipped } from "@/lib/progression";
import DoodleCanvas from "./DoodleCanvas";
import DrawToolbar from "./DrawToolbar";
import GameStage from "./GameStage";
import StageBar from "./StageBar";
import StrokeBoard from "./StrokeBoard";
import WaitingPanel from "./WaitingPanel";

export default function DrawPhase({ state, assignment, send, code }) {
  const [strokes, setStrokes] = useState(() => assignment?.draft || []);
  const { user } = useAuth();
  const equippedBrush = normalizeEquipped(user).brush;
  const ownedPalettes = Object.entries(BRUSHES)
    .filter(([, item]) => isItemOwned(item, user?.xp || 0, user?.ownedIds || []))
    .map(([key, item]) => ({ key, name: item.name, colors: item.colors }));
  const [paletteKey, setPaletteKey] = useState(equippedBrush);
  const userPickedPalette = useRef(false);
  const activePaletteKey = ownedPalettes.some((item) => item.key === paletteKey) ? paletteKey : "default";
  const brush = brushFor(activePaletteKey);
  const [color, setColor] = useState(() => brush.colors[0]);
  const [size, setSize] = useState(1);
  const [ar, setAr] = useState(4 / 3);
  const [submitted, setSubmitted] = useState(false);
  const strokesRef = useRef(strokes);
  const arRef = useRef(ar);
  const settings = state?.settings || {};
  const pickPalette = (key) => {
    userPickedPalette.current = true;
    setPaletteKey(key);
  };
  const modifiers = {
    invisibleInk: !!settings.invisibleInk,
    oneLine: !!settings.oneLine,
    noUndo: !!settings.noUndo,
    shakyBrush: !!settings.shakyBrush,
    mirrorMode: !!settings.mirrorMode,
  };
  const effectiveDrawSeconds = settings.untimed ? 0 : settings.cursedTimer ? 18 : settings.drawSeconds || 60;
  strokesRef.current = strokes;
  arRef.current = ar;
  const done = !!assignment?.done || submitted;

  useEffect(() => {
    if (!userPickedPalette.current) setPaletteKey(equippedBrush);
  }, [equippedBrush]);

  useEffect(() => {
    setColor(brush.colors[0]);
  }, [brush]);

  useEffect(() => {
    if (done) return undefined;
    const id = setInterval(() => {
      if (strokesRef.current.length) {
        send({ type: "draft", strokes: strokesRef.current, ar: arRef.current });
      }
    }, 4000);
    return () => clearInterval(id);
  }, [done, send]);

  const submit = () => {
    setSubmitted(true);
    send({ type: "submit_drawing", strokes, ar, turn: state.turn });
    if (user && strokes.length) {
      base44.entities.Doodle.create({
        prompt: assignment?.prompt || "",
        strokes,
        ar,
        room_code: code,
        player_name: state.you?.name || "",
        turn: state.turn,
      }).catch(() => {});
    }
  };

  const board = done ? (
    <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-ink/10 bg-[#FAFAFF]">
      <StrokeBoard strokes={assignment?.mine || strokes} ar={assignment?.ar || ar} />
    </div>
  ) : (
    <>
      <div className="relative min-h-0 flex-1">
        <DoodleCanvas
          strokes={strokes}
          onChange={setStrokes}
          color={color}
          size={size}
          disabled={done}
          onAspect={setAr}
          invisibleInk={modifiers.invisibleInk}
          oneLine={modifiers.oneLine}
          shakyBrush={modifiers.shakyBrush}
          mirrorMode={modifiers.mirrorMode}
        />
      </div>
      <DrawToolbar
        color={color}
        size={size}
        onColor={setColor}
        onSize={setSize}
        onUndo={() => setStrokes((prev) => prev.slice(0, -1))}
        onClear={() => setStrokes([])}
        canUndo={strokes.length > 0}
        palette={brush.colors}
        palettes={ownedPalettes}
        paletteKey={activePaletteKey}
        onPaletteChange={pickPalette}
        noUndo={modifiers.noUndo}
      />
    </>
  );

  const side = done ? (
    <>
      <div className="rounded-2xl border border-ink/10 bg-white px-4 py-3 text-center">
        <p className="text-[0.6rem] font-bold uppercase tracking-[0.16em] text-ink/40">Doodle sent</p>
        <p className="mt-1 font-display text-base font-semibold text-ink">
          Now someone has to guess that.
        </p>
      </div>
      <WaitingPanel seats={state.seats} label="Doodle sent" />
    </>
  ) : (
    <>
      {assignment?.reference && (
        <div className="rounded-2xl border border-ink/10 bg-white p-2">
          <p className="px-1 pb-1.5 text-[0.6rem] font-bold uppercase tracking-[0.16em] text-ink/40">
            Previous frame
          </p>
          <div className="relative h-28 overflow-hidden rounded-xl bg-[#FAFAFF] sm:h-32">
            <StrokeBoard strokes={assignment.reference} ar={assignment.ar} />
          </div>
        </div>
      )}
      <p className="hidden text-sm leading-relaxed text-ink/50 lg:block">
        No letters or numbers - just drawing. A scribble counts.
        {user ? " This one gets saved to your doodles." : ""}
      </p>
      <WaitingPanel seats={state.seats} label="Doodle sent" />
      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={submit}
        className="w-full rounded-2xl bg-berry py-3.5 text-sm font-semibold text-white shadow-[0_10px_30px_-14px_#FF488A] transition hover:bg-berry/90"
      >
        Done drawing
      </motion.button>
    </>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <StageBar
        label={assignment?.stageLabel || "Draw this"}
        value={assignment?.stageValue || `“${assignment?.prompt || "…"}”`}
        deadline={assignment?.deadline}
        seconds={effectiveDrawSeconds}
        tone="berry"
      />
      <GameStage board={board} side={side} />
    </div>
  );
}
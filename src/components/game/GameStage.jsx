/**
 * One screen, two halves: the drawing board takes half the width and the full
 * height on wide screens, and stacks above the controls on phones.
 */
export default function GameStage({ board, side }) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 lg:flex-row lg:gap-4">
      <div className="flex min-h-0 flex-1 flex-col gap-2 lg:w-1/2 lg:flex-none">{board}</div>
      <div className="flex shrink-0 flex-col gap-2 lg:w-1/2 lg:flex-none lg:justify-center lg:gap-3">
        {side}
      </div>
    </div>
  );
}
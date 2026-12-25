type PauseButtonProps = {
  isPaused: boolean;
  onPause: () => void;
  onResume: () => void;
};

const PAUSE_TITLE =
  "stops the script that runs now and starts none until you resume; one that comes back by itself, like an Auto, runs again then, any other you start again";

/** The dock's one button to pause the Queue or, while it is, to resume it. It
 *  is there with an empty Queue too: a pause holds for what is started next. */
export const PauseButton = ({
  isPaused,
  onPause,
  onResume,
}: PauseButtonProps) =>
  isPaused ? (
    <button
      className="cursor-pointer border-none bg-transparent px-1 font-mono text-[10px] text-amber hover:text-foreground"
      onClick={onResume}
      type="button"
    >
      ▶ resume
    </button>
  ) : (
    <button
      className="cursor-pointer border-none bg-transparent px-1 font-mono text-[10px] text-text-dim hover:text-foreground"
      onClick={onPause}
      title={PAUSE_TITLE}
      type="button"
    >
      ‖ pause
    </button>
  );

/** The dock's line while the Queue is paused; `ending` is the script that the
 *  pause stopped and that has not ended yet. */
export const pausedLine = (ending: string | null): string =>
  ending === null
    ? "queue paused · nothing in it starts until you press resume"
    : `queue paused · ${ending} is stopping`;

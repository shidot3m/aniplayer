import { SkipToast } from "./SkipToast";

/** Everything the toast layer needs from the controllers, grouped so it travels as one. */
export interface PlayerToastState {
  autoSkipOpEd: boolean;
  isInsideOpening: boolean;
  isInsideEnding: boolean;
  isAutoplayCountdown: boolean;
  timeLeft: number;
}

interface PlayerSkipToastsProps extends PlayerToastState {
  openingStop?: number | null;
  endingStop?: number | null;
  onSeek: (pos: number) => void;
  onNext: () => void;
}

/**
 * The toast layer of the anchor row above the seek island: the skip prompt centred, the
 * next-Episode card on the utilities side (ADR 0021).
 */
export function PlayerSkipToasts({
  autoSkipOpEd,
  isInsideOpening,
  isInsideEnding,
  openingStop,
  endingStop,
  isAutoplayCountdown,
  timeLeft,
  onSeek,
  onNext,
}: PlayerSkipToastsProps) {
  return (
    <>
      <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
        {!autoSkipOpEd && isInsideOpening && openingStop != null && (
          <SkipToast type="opening" skipTo={openingStop} onSkip={() => onSeek(openingStop)} />
        )}
        {!autoSkipOpEd && isInsideEnding && endingStop != null && (
          <SkipToast type="ending" skipTo={endingStop} onSkip={() => onSeek(endingStop)} />
        )}
      </div>

      {isAutoplayCountdown && (
        <div className="absolute bottom-0 right-0">
          <SkipToast type="next_episode" countdownSeconds={Math.ceil(timeLeft)} onSkip={onNext} />
        </div>
      )}
    </>
  );
}

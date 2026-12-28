import { SmBtn } from "@/components/terminal/sm-btn";
import type { StopOffer } from "./stop-auto";

const STOP_TITLE =
  "Auto starts no other Cycle: the one it plays now goes to its end";

type StopAutoViewProps = {
  offer: StopOffer | null;
  /** Why Auto was not asked to stop. */
  error: string | null;
  onStop: (itemId: string) => void;
};

export const StopAutoView = ({ offer, error, onStop }: StopAutoViewProps) =>
  offer === null ? null : (
    <>
      <SmBtn
        disabled={offer.isStopping}
        onClick={() => onStop(offer.itemId)}
        title={STOP_TITLE}
      >
        {offer.isStopping
          ? "stopping after this Cycle"
          : "stop after this Cycle"}
      </SmBtn>
      {error !== null && (
        <span className="self-center font-mono text-[10px] text-destructive">
          {error}
        </span>
      )}
    </>
  );

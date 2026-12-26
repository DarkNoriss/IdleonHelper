import type { ReactNode } from "react";
import { SmBtn } from "@/components/terminal/sm-btn";
import { leftLine, type WayHomeOffer } from "./way-home";

const STOP_TITLE =
  'Auto starts no other Cycle: the one it plays now goes to its end. If the character is still off its map then, one last Run tries once to bring it home; if that fails, "home" is here to try again';

type WayHomeViewProps = {
  offer: WayHomeOffer | null;
  /** The button that runs the way home. */
  homeButton: ReactNode;
  /** Why Auto was not asked to stop. */
  error: string | null;
  onStopAtHome: (itemId: string) => void;
};

export const WayHomeView = ({
  offer,
  homeButton,
  error,
  onStopAtHome,
}: WayHomeViewProps) => {
  if (offer === null) {
    return null;
  }
  if (offer.kind === "stop") {
    return (
      <>
        <SmBtn
          disabled={offer.isStopping}
          onClick={() => onStopAtHome(offer.itemId)}
          title={STOP_TITLE}
        >
          {offer.isStopping ? "stopping at home" : "stop at home"}
        </SmBtn>
        {error !== null && (
          <span className="self-center font-mono text-[10px] text-destructive">
            {error}
          </span>
        )}
      </>
    );
  }
  return (
    <>
      {homeButton}
      {offer.left !== null && (
        <span className="self-center font-mono text-[10.5px] text-amber">
          {leftLine(offer.left)}
        </span>
      )}
    </>
  );
};

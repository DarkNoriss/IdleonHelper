import type { ReactNode } from "react";
import { SmBtn } from "@/components/terminal/sm-btn";
import { leftLine, type WayHomeOffer } from "./way-home";

const STOP_TITLE =
  "Auto ends once the character is on its own map with AUTO as it was: after the Cycle it plays now, or at once between two";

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

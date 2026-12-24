import { PageHead } from "@/components/terminal";
import { useRawJsonStore } from "@/store/raw-json";
import { MineheadPage } from "./minehead-page";
import { UnfinishedGame } from "./unfinished-game";

const Minehead = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  return (
    <>
      <PageHead path="world-7 / minehead" title="minehead" />
      <UnfinishedGame />
      <MineheadPage rawJson={rawJson} />
    </>
  );
};

export default Minehead;

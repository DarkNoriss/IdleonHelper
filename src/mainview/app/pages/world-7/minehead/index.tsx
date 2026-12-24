import { PageHead } from "@/components/terminal";
import { useRawJsonStore } from "@/store/raw-json";
import { MineheadPage } from "./minehead-page";

const Minehead = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  return (
    <>
      <PageHead path="world-7 / minehead" title="minehead" />
      <MineheadPage rawJson={rawJson} />
    </>
  );
};

export default Minehead;

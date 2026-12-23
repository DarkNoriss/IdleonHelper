// PROTOTYPE (#478): the page alone, without the app around it.
import "./styles.css";
import { createRoot } from "react-dom/client";
import ConstructionPrototype from "../../src/mainview/app/pages/world-3/construction/prototype-index";

createRoot(document.getElementById("root")!).render(
  <div className="min-h-screen bg-background px-4 pt-3 text-foreground">
    <ConstructionPrototype />
  </div>
);

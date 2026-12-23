// PROTOTYPE (#373): the page alone, without the app around it.
import "./styles.css";
import { createRoot } from "react-dom/client";
import ResearchPrototype from "../../src/mainview/app/pages/world-7/research/prototype-index";

createRoot(document.getElementById("root")!).render(
  <div className="min-h-screen bg-background px-4 pt-3 text-foreground">
    <ResearchPrototype />
  </div>
);

// Entry for the fully static build (GitHub Pages): no server, no router, relative paths only.
import { createRoot } from "react-dom/client";
import "../styles.css";
import GameApp from "./ui/GameApp";

const root = document.getElementById("root");
if (root) createRoot(root).render(<GameApp />);

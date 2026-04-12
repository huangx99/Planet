import { AppController } from "./AppController.js";
import { StarSystemRenderer } from "../render/StarSystemRenderer.js";
import { AppView } from "../ui/AppView.js";

export function createApp(rootElement) {
  const view = new AppView(rootElement);
  const renderer = new StarSystemRenderer(view.getViewportElement());
  return new AppController({ view, renderer });
}

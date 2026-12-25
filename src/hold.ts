/** How the reader takes hold of the model: the wheel and a finger in a page, the keys where the model has the focus. */

/** What the keys ask of the drawing: degrees to turn and to tilt, how much nearer, and the step's own view again. */
export interface Held {
  nudge(turn: number, tilt: number, nearer?: number): void;
  home(): void;
}

/** Whether nothing of a page is left to scroll past the player: it has the window, or the screen, to itself. */
export const fillsWindow = (player: Element): boolean => {
  const { width, height } = player.getBoundingClientRect();
  const page = document.documentElement;
  return (
    width >= innerWidth - 2 &&
    height >= innerHeight - 2 &&
    (document.fullscreenElement !== null || page.scrollHeight <= page.clientHeight + 1)
  );
};

const KEYS: Record<string, [turn: number, tilt: number, nearer?: number]> = {
  ArrowLeft: [15, 0],
  ArrowRight: [-15, 0],
  ArrowUp: [0, -10],
  ArrowDown: [0, 10],
  "+": [0, 0, 1.2],
  "=": [0, 0, 1.2],
  "-": [0, 0, 1 / 1.2],
};

/**
 * In a page the wheel and a finger that goes up or down scroll the page. The wheel zooms with Ctrl or ⌘, or once the
 * reader has clicked into the model; `refused` is told when it did not. Gives back what ends all this.
 */
export function holdModel(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  player: HTMLElement,
  held: Held,
  refused: () => void,
): () => void {
  const fit = () => {
    canvas.style.touchAction = fillsWindow(player) ? "none" : "pan-y";
  };
  // Before the drawing's own listener on the canvas: what it does not hear, the browser scrolls with.
  const wheel = (e: WheelEvent) => {
    if (e.target !== canvas || e.ctrlKey || e.metaKey || canvas.matches(":focus") || fillsWindow(player)) {
      return;
    }
    e.stopPropagation();
    refused();
  };
  const down = (e: PointerEvent) => {
    if (e.target === canvas && e.pointerType !== "touch") {
      canvas.focus({ preventScroll: true });
    }
  };
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }
    const by = KEYS[e.key];
    if (by) {
      held.nudge(...by);
    } else if (e.key === "0" || e.key === "Home") {
      held.home();
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation(); // here the arrows turn the model, not the pages
  };
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "application");
  stage.addEventListener("wheel", wheel, { capture: true });
  stage.addEventListener("pointerdown", down);
  canvas.addEventListener("keydown", key);
  const sized = new ResizeObserver(fit);
  sized.observe(player);
  sized.observe(document.documentElement);
  addEventListener("resize", fit);
  document.addEventListener("fullscreenchange", fit);
  fit();
  return () => {
    stage.removeEventListener("wheel", wheel, { capture: true });
    stage.removeEventListener("pointerdown", down);
    canvas.removeEventListener("keydown", key);
    sized.disconnect();
    removeEventListener("resize", fit);
    document.removeEventListener("fullscreenchange", fit);
  };
}

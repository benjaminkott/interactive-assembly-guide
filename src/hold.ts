/** How the reader takes hold of the model: the wheel and a finger in a page, the keys where the model has the focus. */

/** What the keys ask of the drawing: degrees to turn and to tilt, how much nearer, how far across the picture, and the step's own view again. */
export interface Held {
  nudge(turn: number, tilt: number, nearer?: number): void;
  shift(right: number, up: number): void;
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

/** With Shift the model goes where the arrow points, by a share of the picture's height. */
const SHIFTS: Record<string, [right: number, up: number]> = {
  ArrowLeft: [-0.1, 0],
  ArrowRight: [0.1, 0],
  ArrowUp: [0, 0.1],
  ArrowDown: [0, -0.1],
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
      canvas.classList.add("by-hand");
      canvas.focus({ preventScroll: true });
    }
  };
  const left = () => canvas.classList.remove("by-hand");
  // One finger that goes up or down scrolls the page, two always have hold of the model.
  const touch = (e: TouchEvent) => {
    if (e.touches.length > 1 && e.cancelable) {
      e.preventDefault();
    }
  };
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }
    const by = KEYS[e.key];
    const across = e.shiftKey && SHIFTS[e.key];
    if (across) {
      held.shift(...across);
    } else if (by) {
      held.nudge(...by);
    } else if (e.key === "0" || e.key === "Home") {
      held.home();
    } else {
      return;
    }
    left(); // whoever goes on by keys sees the ring
    e.preventDefault();
    e.stopPropagation(); // here the arrows turn the model, not the pages
  };
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "application");
  stage.addEventListener("wheel", wheel, { capture: true });
  stage.addEventListener("pointerdown", down);
  canvas.addEventListener("keydown", key);
  canvas.addEventListener("blur", left);
  canvas.addEventListener("touchstart", touch, { passive: false });
  canvas.addEventListener("touchmove", touch, { passive: false });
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
    canvas.removeEventListener("blur", left);
    canvas.removeEventListener("touchstart", touch);
    canvas.removeEventListener("touchmove", touch);
    sized.disconnect();
    removeEventListener("resize", fit);
    document.removeEventListener("fullscreenchange", fit);
  };
}

/** What a player has loaded. The player keeps it to itself; only the site looks at it, for the lines beside a step. */
import type { Chosen } from "../dist/choices.js";
import type { AssemblyGuide } from "../dist/index.js";
import type { Timeline } from "../dist/timeline.js";

type Loaded = Chosen & { timeline: Timeline };
export const loadedOf = (player: AssemblyGuide) => (player as unknown as { loaded: Loaded | null }).loaded;

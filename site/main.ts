import "@bk2k/ui/bk-accordion.js";
import "@bk2k/ui/bk-accordion-item.js";
import "@bk2k/ui/bk-alert.js";
import "@bk2k/ui/bk-bar.js";
import "@bk2k/ui/bk-brand.js";
import "@bk2k/ui/bk-button.js";
import "@bk2k/ui/bk-card.js";
import "@bk2k/ui/bk-chip.js";
import "@bk2k/ui/bk-cluster.js";
import "@bk2k/ui/bk-code.js";
import "@bk2k/ui/bk-disclosure.js";
import "@bk2k/ui/bk-drawer.js";
import "@bk2k/ui/bk-empty-state.js";
import "@bk2k/ui/bk-grid.js";
import "@bk2k/ui/bk-icon.js";
import "@bk2k/ui/bk-input-text.js";
import "@bk2k/ui/bk-link.js";
import "@bk2k/ui/bk-menu.js";
import "@bk2k/ui/bk-menu-item.js";
import "@bk2k/ui/bk-nav.js";
import "@bk2k/ui/bk-nav-group.js";
import "@bk2k/ui/bk-nav-item.js";
import "@bk2k/ui/bk-nav-toc.js";
import "@bk2k/ui/bk-page-footer.js";
import "@bk2k/ui/bk-page-footer-column.js";
import "@bk2k/ui/bk-page-pager.js";
import "@bk2k/ui/bk-page-section.js";
import "@bk2k/ui/bk-prose.js";
import "@bk2k/ui/bk-segmented.js";
import "@bk2k/ui/bk-segmented-item.js";
import "@bk2k/ui/bk-select.js";
import "@bk2k/ui/bk-shell-app.js";
import "@bk2k/ui/bk-shell-centered.js";
import "@bk2k/ui/bk-stack.js";
import "@bk2k/ui/bk-surface.js";
import "@bk2k/ui/bk-table.js";
import "@bk2k/ui/bk-text.js";
import "@bk2k/ui/icons/arrow-back.js";
import "@bk2k/ui/icons/arrow-forward.js";
import "@bk2k/ui/icons/code.js";
import "@bk2k/ui/icons/contrast.js";
import "@bk2k/ui/icons/dark-mode.js";
import "@bk2k/ui/icons/download.js";
import "@bk2k/ui/icons/edit.js";
import "@bk2k/ui/icons/folder-open.js";
import "@bk2k/ui/icons/light-mode.js";
import "@bk2k/ui/icons/play-arrow.js";
import "@bk2k/ui/icons/rotate-right.js";
import { setTheme, type Theme } from "@bk2k/ui/theme.js";
import { colors } from "./colors.ts";
import { loops } from "./loops.ts";

const $ = (id: string) => document.getElementById(id);
const KEY = "assembly-guide-theme";
requestAnimationFrame(() => delete document.documentElement.dataset.loading);

const theme = $("theme");
if (theme) {
  const now = document.documentElement.dataset.theme ?? "system";
  for (const item of theme.querySelectorAll("bk-menu-item")) {
    item.checked = item.value === now;
  }
  theme.addEventListener("select", (e) =>
    setTheme((e as CustomEvent<{ value: Theme }>).detail.value, { storageKey: KEY }),
  );
}
void loops();
colors(document);

// The text of a docs page stands in the shadow roots of its bk-prose elements: the colours go in there too.
const article = $("article");
if (article) {
  const all = [...article.querySelectorAll("bk-prose")];
  await customElements.whenDefined("bk-prose");
  await Promise.all(all.map((p) => p.updateComplete));
  for (const p of all) {
    colors(p.shadowRoot!);
  }
}

// The player with three.js is the largest part: only the pages that show it load it.
const player = document.querySelector("assembly-guide");
if (player) {
  await import("../dist/index.js");
  const host = player.closest<HTMLElement>(".player")!;
  const ready = () => {
    host.dataset.ready = "";
  };
  if (player.src) {
    player.ready().then(() => requestAnimationFrame(() => requestAnimationFrame(ready)), ready);
  } else {
    ready();
  }
}
const shows = $("shows");
if (shows) {
  (await import("./example-page.ts")).start(shows);
}
if ($("text")) {
  (await import("./try.ts")).start();
}

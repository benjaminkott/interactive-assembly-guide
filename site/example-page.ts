/** The page of an example: a link to a step opens it in the player, which reads the address, and brings the player into view. */
export function start(table: HTMLElement) {
  const player = document.querySelector("assembly-guide")!;
  table.addEventListener("click", (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>("a[data-step]");
    if (!link) {
      return;
    }
    // The first page has no address of its own.
    if (!link.hash) {
      e.preventDefault();
      player.step = 0;
    }
    scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
}

/** Everything around the three panes: the first page, the header, and what is said when something is in the way. */
import { toast } from "@bk2k/ui/bk-toast-group.js";
import { html, nothing } from "lit";
import type { GuideEditor } from "./app.js";
import { GUIDE, OpenFolder, PickedFolder } from "./folder.js";

/** The examples that lie beside the page. */
const EXAMPLES = [
  ["shelf-hook", "Shelf hook", "Start here with two short steps"],
  ["side-table", "Side table", "Dowels, screws and cam locks"],
  ["key-rail", "Key rail", "Screws or strips: the reader chooses"],
  ["tipper-truck", "Tipper truck", "A 3D print without screws"],
  ["toy-harbour", "Toy harbour", "A guide in chapters"],
  ["esp32-sensor", "Weather sensor", "Two boards and their wires"],
] as const;

async function choose(app: GuideEditor): Promise<void> {
  if (window.showDirectoryPicker) {
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await window.showDirectoryPicker({ id: "guide", mode: "readwrite" });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        const message = "Allow access to the folder or choose another folder that you can edit.";
        if (app.work) {
          toast(message, { tone: "danger", heading: "The editor cannot open this folder", duration: 0 });
        } else {
          app.problem = message;
        }
      }
      return;
    }
    await app.open(new OpenFolder(handle));
    return;
  }
  const input = Object.assign(document.createElement("input"), { type: "file", webkitdirectory: true });
  input.addEventListener("change", () => input.files?.length && void app.open(new PickedFolder(input.files)));
  input.click();
}

export const welcome = (app: GuideEditor) => html`<div class="welcome"><bk-stack gap="6">
  <bk-stack gap="3"><h1>Create or edit an assembly guide</h1>
  <bk-text variant="lead" muted>Open a folder with a STEP, GLB or 3MF assembly, or one STL file per part. The editor opens guide.json if it exists. Otherwise it drafts the steps from your models.</bk-text></bk-stack>
  ${app.problem ? html`<bk-alert tone="danger" live heading="The editor cannot open this folder">${app.problem}</bk-alert>` : nothing}
  ${app.roomy ? nothing : html`<bk-text>Editing requires a window at least 720 pixels wide. You can preview the examples on this screen.</bk-text>`}
  <div><bk-button size="lg" variant="solid" tone="accent" icon="folder-open" @click=${() => void choose(app)}>Open a folder</bk-button></div>
  <bk-text muted>${window.showDirectoryPicker ? "Your files stay on your computer. “Save” writes guide.json into the folder." : "Your files stay on your computer. This browser cannot write into a folder, so you download guide.json. Chrome and Edge save into the folder."}</bk-text>
  <section><h2>Examples</h2><bk-item-group class="examples" surface divided label="Examples">${EXAMPLES.map(
    ([name, title, text]) =>
      html`<bk-item href="?example=${name}" description=${text} @navigate=${(e: Event) => {
        e.preventDefault();
        void app.example(name);
      }}><span slot="start" class="example"><img class="on-light" alt="" src="media/finished-${name}-light.jpg"><img class="on-dark" alt="" src="media/finished-${name}-dark.jpg"></span>${title}</bk-item>`,
  )}</bk-item-group></section>
</bk-stack></div>`;

export const waiting = (what: string) =>
  html`<div class="welcome"><bk-empty-state heading="Please wait" level="1"><bk-spinner slot="icon" size="lg"></bk-spinner><span role="status">${what} …</span></bk-empty-state></div>`;

export const narrow = (
  app: GuideEditor,
) => html`<div class="welcome"><bk-empty-state icon="desktop-windows" level="1" heading="This window is too narrow">
  Widen the window to at least 720 pixels or rotate your device to edit. You can still preview the guide here.
  <bk-button slot="actions" icon="visibility" @click=${() => {
    app.seen = true;
  }}>Show the guide</bk-button></bk-empty-state></div>`;

export function header(app: GuideEditor) {
  const { work } = app;
  const brand = html`<bk-brand slot="header" href=${app.getAttribute("home") ?? nothing} translate="no"><img slot="start" class="mark-place" alt="" src="logo.svg">Guide editor</bk-brand>`;
  if (!work) {
    return brand;
  }
  const { history, folder } = work;
  const open = history.dirty || app.typed.waits || work.extra.length > 0 || !!app.keeper?.broken;
  const state = open ? "Not saved" : folder.writes ? "Saved" : "No changes";
  return html`${brand}
    ${app.roomy ? roomy(app, state) : nothing}
    <bk-tooltip slot="header-end" content=${folder.writes ? `Writes ${GUIDE} into the folder` : `Downloads ${GUIDE}`} shortcut="save" placement="bottom"><bk-button icon=${folder.writes ? "save" : "download"} ?disabled=${!open} @click=${() => void app.save()}>${folder.writes ? "Save" : "Download"}</bk-button></bk-tooltip>
    <bk-menu slot="header-end" placement="bottom-end"><bk-button slot="trigger" variant="ghost" icon="more-vert" label="More"></bk-button>
      <bk-menu-item icon="folder-open" @click=${() => void choose(app)}>Open another folder</bk-menu-item>
      <bk-menu-item icon="close" @click=${() => void app.close()}>Close this guide</bk-menu-item></bk-menu>`;
}

/** What the header has where there is room for it. */
function roomy(app: GuideEditor, state: string) {
  const work = app.work!;
  const { history, folder } = work;
  const steps = app.three.matches
    ? nothing
    : html`<bk-button slot="header" size="sm" icon="format-list-numbered" .pressed=${app.list} @click=${() => {
        app.list = !app.list;
      }}>Steps</bk-button>`;
  return html`${steps}<bk-text slot="header" class="file" variant="small" muted overflow="ellipsis">${app.three.matches ? `${folder.name}/${GUIDE} · ` : ""}${state}</bk-text>
    <bk-tooltip slot="header-end" content="Undo" shortcut="undo" placement="bottom"><bk-button variant="ghost" icon="undo" label="Undo" hide-tooltip ?disabled=${!history.canUndo} @click=${() => void work.undo()}></bk-button></bk-tooltip>
    <bk-tooltip slot="header-end" content="Redo" shortcut="redo" placement="bottom"><bk-button variant="ghost" icon="redo" label="Redo" hide-tooltip ?disabled=${!history.canRedo} @click=${() => void work.redo()}></bk-button></bk-tooltip>
    <bk-button slot="header-end" class="wide" variant="ghost" icon="visibility" @click=${() => {
      app.seen = true;
    }}>Preview</bk-button>`;
}

/** The file has another text than the one that is worked on. */
export function unread(app: GuideEditor) {
  const { conflict, broken } = app.keeper ?? {};
  if (conflict) {
    return html`<bk-alert slot="banner" banner live tone="warning" heading="Another program changed ${GUIDE}, and you have unsaved changes.">${conflict.differs} The editor writes nothing until you choose.
      <bk-button slot="actions" size="sm" @click=${() => void app.takeTheirs()}>Use the file</bk-button>
      <bk-button slot="actions" size="sm" @click=${() => app.keepMine()}>Keep my changes</bk-button></bk-alert>`;
  }
  return broken
    ? html`<bk-alert slot="banner" banner live tone="warning" heading="Another program changed ${GUIDE}, and the editor cannot show it.">${broken} You still see the guide from before. “Save” writes it into the file.</bk-alert>`
    : nothing;
}

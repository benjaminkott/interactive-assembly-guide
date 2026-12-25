import { css } from "lit";
/** Every colour, size and shape is a token of @bk2k/ui; the controls are its elements. */
export const styles = css`
:host{display:block;container-type:size;height:100%;position:relative;min-height:320px;font-family:var(--bk-font);font-size:var(--bk-text-lg);line-height:var(--bk-line-height-body);color:var(--bk-text);background:var(--bk-surface)}
[hidden]{display:none!important}
.told{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.frame{height:100%;display:grid;grid-template:auto minmax(0,1fr)/minmax(0,1fr) min(400px,38cqw)}
.frame:has(>.stage:only-child){grid-template:minmax(0,1fr)/minmax(0,1fr)}
.stage{position:relative;min-width:0;min-height:0;overflow:hidden;background:var(--assembly-guide-stage-bg,var(--bk-layer-sunken-bg))}
.stage canvas{position:absolute;inset:0;touch-action:none;outline:0;cursor:grab}.stage canvas:focus-visible{outline:var(--bk-focus-width) solid var(--bk-focus-color,var(--bk-accent-ring));outline-offset:calc(-1 * var(--bk-focus-width))}.stage canvas:active{cursor:grabbing}
.stage canvas.left{pointer-events:none;width:100%;height:100%}.over{position:absolute;inset:0;pointer-events:none}
.state{position:absolute;inset:0;display:grid;grid-template-columns:minmax(0,max-content);place-content:safe center;overflow:auto;padding:var(--bk-space-6);color:var(--bk-text-muted)}.state.wait{grid-template-columns:auto auto;align-items:center;gap:var(--bk-space-3)}.state bk-alert{max-width:62ch;color:var(--bk-text)}.problems{white-space:pre-line;overflow-wrap:anywhere}
.hint{position:absolute;left:50%;top:50%;translate:-50% -50%;z-index:2;padding:var(--bk-space-2) var(--bk-space-4);border-radius:var(--bk-radius-md);background:var(--bk-layer-overlay-bg);color:var(--bk-text);box-shadow:var(--bk-layer-overlay-shadow);font-size:var(--bk-text-md);white-space:nowrap;opacity:0;visibility:hidden;transition:opacity var(--bk-duration),visibility var(--bk-duration)}.hint.on{opacity:1;visibility:visible}
.wiring{width:100%;border-collapse:collapse;font-size:var(--bk-text-md);line-height:var(--bk-line-height-tight)}.wiring th{text-align:start;font-weight:var(--bk-weight-medium);color:var(--bk-text-muted);font-size:var(--bk-text-sm)}.wiring :is(th,td){padding:var(--bk-space-1-5) var(--bk-space-2) var(--bk-space-1-5) 0;border-bottom:var(--bk-border-width) solid var(--bk-line)}.wiring td:last-child{white-space:nowrap}.wiring i{display:inline-block;width:18px;height:6px;border-radius:3px;margin-inline-end:6px;vertical-align:middle;box-shadow:0 0 0 1px var(--bk-text-muted)}
.pic.cable{position:relative}.pic.cable::before{content:"";position:absolute;inset:44% 0;height:12%;background:linear-gradient(90deg,#2b2b31 26%,var(--cable) 26% 74%,#2b2b31 74%);margin:0 12%}
.tip{translate:14px 14px;white-space:nowrap;z-index:2}
.bar{position:absolute;inset-inline:var(--bk-space-5);bottom:var(--bk-space-4);display:flex;align-items:center;gap:var(--bk-space-4);z-index:1}.bar[hidden]{display:flex!important;visibility:hidden}.bar bk-button{flex:none}.bar bk-input-slider{flex:1;min-width:0}
.side{border-inline-start:var(--bk-border-width) solid var(--bk-line);display:flex;flex-direction:column;min-height:0}.body{flex:1;overflow:auto;padding:var(--bk-space-6) var(--bk-space-8) var(--bk-space-5)}
.text{margin:0;white-space:pre-line;text-wrap:var(--bk-body-wrap)}.notes{margin-top:var(--bk-space-5);display:grid;gap:var(--bk-space-2)}
h3{font-size:var(--bk-text-sm);color:var(--bk-text-muted);font-weight:var(--bk-weight-medium);margin:var(--bk-space-6) 0 var(--bk-space-2)}.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:var(--bk-space-3);list-style:none;margin:0;padding:0}
.tile{display:flex;flex-direction:column;width:100%;height:100%;padding:0;border:0;background:none;color:inherit;font:inherit;font-size:var(--bk-text-md);line-height:var(--bk-line-height-tight);text-align:start;cursor:pointer;overflow-wrap:anywhere;border-radius:var(--bk-radius-md)}
.tile .pic{align-self:stretch;margin-bottom:var(--bk-space-1-5)}.tile small{display:block;color:var(--bk-text-muted);font-size:var(--bk-text-sm);margin-top:2px}
.pic{display:block;aspect-ratio:1;border-radius:var(--bk-radius-md);background:var(--assembly-guide-part-bg,light-dark(#e9e9ec,#969aa3));overflow:hidden}.pic img{display:block;width:100%;height:100%}
.tile:hover .pic,.tile:focus-visible .pic,.tile.on .pic{box-shadow:0 0 0 2px var(--bk-accent-solid)}.tile:focus-visible{outline:var(--bk-focus-width) solid var(--bk-focus-color,var(--bk-accent-ring));outline-offset:4px}
.take{display:flex;flex-wrap:wrap;gap:var(--bk-space-cluster)}.shapes{margin-top:var(--bk-space-3)}.list{list-style:none;margin:0;padding:0;display:grid;gap:var(--bk-space-1)}.list li{display:flex;align-items:center;justify-content:space-between;gap:var(--bk-space-3)}.list .pic{flex:none;width:52px}
.becomes .pic{width:min(100%,260px);aspect-ratio:1.35}.becomes .pic img{object-fit:contain}
.foot{padding:var(--bk-space-4) var(--bk-space-8) var(--bk-space-6);border-top:var(--bk-border-width) solid var(--bk-line)}
.nav{display:flex;gap:var(--bk-space-cluster)}.nav .next{flex:1}
@container (max-width:760px){.frame{grid-template:auto minmax(0,1fr) auto/minmax(0,1fr)}.side{border:0;border-top:var(--bk-border-width) solid var(--bk-line);max-height:48cqh}.body{padding:var(--bk-space-4) var(--bk-space-5) var(--bk-space-2)}.notes{margin-top:var(--bk-space-3)}h3{margin:var(--bk-space-3) 0 var(--bk-space-2)}.foot{padding:var(--bk-space-2) var(--bk-space-5) var(--bk-space-3)}.bar{inset-inline:var(--bk-space-3);bottom:var(--bk-space-2)}}
@container (max-height:440px){.body{padding:var(--bk-space-3) var(--bk-space-5) var(--bk-space-2)}.notes{margin-top:var(--bk-space-3)}h3{margin:var(--bk-space-3) 0 var(--bk-space-2)}.foot{padding:var(--bk-space-2) var(--bk-space-5) var(--bk-space-3)}.bar{bottom:var(--bk-space-2)}}
@media (forced-colors:active){.badge,.doing,.tally,.pin,.tip,.hint,.mark span{border:1px solid CanvasText}}
`;

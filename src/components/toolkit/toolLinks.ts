/** Asks the toolkit to open one technology. It answers with preventDefault. */
export const SHOW_TOOL = 'portfolio:show-tool';

/** From a technology's tag in a project to its place in the toolkit. */
export function openTool(name: string) {
  window.dispatchEvent(new CustomEvent(SHOW_TOOL, { detail: name, cancelable: true }));
}

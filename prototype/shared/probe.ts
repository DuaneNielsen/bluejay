/** Prints how the page was opened, so each install test can be read off the screen. */
export function probe(element: HTMLElement) {
  const mode = ["standalone", "minimal-ui", "fullscreen", "browser"].find((m) => matchMedia(`(display-mode: ${m})`).matches);
  element.textContent = `path=${location.pathname}  embedded=${window.self !== window.top}  display-mode=${mode}`;
}

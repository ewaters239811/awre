export function enterStillnessImmersion(onExit: () => void, control: HTMLButtonElement | null) {
  const body = document.body;
  const previous = body.getAttribute("data-stillness-focus");
  body.setAttribute("data-stillness-focus", "true");
  window.scrollTo(0, 0);
  control?.focus({ preventScroll: true });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      onExit();
    }
  };
  document.addEventListener("keydown", onKeyDown);

  return () => {
    if (previous === null) body.removeAttribute("data-stillness-focus");
    else body.setAttribute("data-stillness-focus", previous);
    document.removeEventListener("keydown", onKeyDown);
    // Do not move focus into a page that has already been left.
    if (control?.isConnected) control.focus({ preventScroll: true });
  };
}

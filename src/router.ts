// Minimal hash router. Each route renders into the #content element.

type RouteFn = (root: HTMLElement) => void;
const routes = new Map<string, RouteFn>();

export function register(path: string, fn: RouteFn): void {
  routes.set(path, fn);
}

export function navigate(path: string): void {
  if (location.hash !== "#" + path) location.hash = path;
  else render();
}

function currentPath(): string {
  return location.hash.replace(/^#/, "") || "/";
}

function render(): void {
  const content = document.getElementById("content");
  if (!content) return;
  const path = currentPath();
  const fn = routes.get(path) ?? routes.get("/");
  document.querySelectorAll<HTMLElement>(".nav-item").forEach((n) =>
    n.classList.toggle("active", n.dataset.route === path),
  );
  content.innerHTML = "";
  content.scrollTop = 0;
  fn?.(content);
}

export function startRouter(): void {
  window.addEventListener("hashchange", render);
  render();
}

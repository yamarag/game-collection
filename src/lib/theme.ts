export function followSystemTheme(
  root: HTMLElement = document.documentElement,
  media: MediaQueryList = window.matchMedia("(prefers-color-scheme: dark)"),
): () => void {
  const apply = () => root.classList.toggle("dark", media.matches);
  apply();
  media.addEventListener("change", apply);
  return () => media.removeEventListener("change", apply);
}

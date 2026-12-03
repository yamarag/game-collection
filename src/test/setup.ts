import "@testing-library/jest-dom/vitest";

// jsdom には matchMedia がない。sonner の Toaster が OS の明暗を調べるので、最小限を用意する
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

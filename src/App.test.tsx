import { render, screen } from "@testing-library/react";
import App from "./App";

test("アプリ名が表示される", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: "コレクション" })).toBeInTheDocument();
});

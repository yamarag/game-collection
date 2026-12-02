import { render, screen } from "@testing-library/react";
import App from "./App";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";

test("ログイン済みならコレクションが表示される", async () => {
  render(<App client={createFakeClient(fakeSession()).client} />);
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
});

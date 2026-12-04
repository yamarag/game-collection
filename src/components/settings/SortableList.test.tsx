import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { moveItem } from "@/settings/reorder";
import { SortableList } from "./SortableList";

type Item = { id: string; name: string };
const items: Item[] = [
  { id: "a", name: "A" },
  { id: "b", name: "B" },
  { id: "c", name: "C" },
];

function renderList(onMove = vi.fn()) {
  render(
    <SortableList
      label="並び"
      items={items}
      getId={(i) => i.id}
      getLabel={(i) => i.name}
      renderItem={(i) => <span>{i.name}の中身</span>}
      renderActions={(i) => <button type="button">{i.name}を編集</button>}
      onMove={onMove}
    />,
  );
  return onMove;
}

test("「下へ」で onMove(0, 1)、「上へ」で onMove(2, 1)", async () => {
  const onMove = renderList();
  await userEvent.click(screen.getByRole("button", { name: "Aを下へ" }));
  expect(onMove).toHaveBeenLastCalledWith(0, 1);
  await userEvent.click(screen.getByRole("button", { name: "Cを上へ" }));
  expect(onMove).toHaveBeenLastCalledWith(2, 1);
});

test("先頭の「上へ」と末尾の「下へ」は押せない", () => {
  renderList();
  expect(screen.getByRole("button", { name: "Aを上へ" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Cを下へ" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Bを上へ" })).toBeEnabled();
});

test("行の順に、持ち手・中身・ボタンが並ぶ", () => {
  renderList();
  const list = screen.getByRole("list", { name: "並び" });
  const rows = within(list).getAllByRole("listitem");
  expect(rows.map((r) => r.textContent)).toEqual([
    expect.stringContaining("Aの中身"),
    expect.stringContaining("Bの中身"),
    expect.stringContaining("Cの中身"),
  ]);
  expect(
    within(rows[0])
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent),
  ).toEqual(["Aをドラッグして並べ替え", "Aを上へ", "Aを下へ", "Aを編集"]);
});

test("押した後も、動いた行の同じボタンにフォーカスが残る", async () => {
  function Stateful() {
    const [list, setList] = useState(items);
    return (
      <SortableList
        label="並び"
        items={list}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
        renderItem={(i) => <span>{i.name}</span>}
        onMove={(from, to) => setList((l) => moveItem(l, from, to))}
      />
    );
  }
  render(<Stateful />);
  await userEvent.click(screen.getByRole("button", { name: "Aを下へ" }));
  const rows = screen.getAllByRole("listitem");
  expect(rows[1]).toHaveTextContent("A");
  expect(screen.getByRole("button", { name: "Aを下へ" })).toHaveFocus();
});

test("末尾まで動かして「下へ」が押せなくなったら、同じ行の「上へ」にフォーカスを移す", async () => {
  function Stateful() {
    const [list, setList] = useState(items);
    return (
      <SortableList
        label="並び"
        items={list}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
        renderItem={(i) => <span>{i.name}</span>}
        onMove={(from, to) => setList((l) => moveItem(l, from, to))}
      />
    );
  }
  render(<Stateful />);
  await userEvent.click(screen.getByRole("button", { name: "Bを下へ" }));
  expect(screen.getByRole("button", { name: "Bを上へ" })).toHaveFocus();
});

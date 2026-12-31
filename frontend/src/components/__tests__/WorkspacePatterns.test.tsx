import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataTableFrame } from "@/components/workspace/DataTableFrame";
import { ChartFrame } from "@/components/workspace/ChartFrame";
import { StatusBadge } from "@/components/workspace/StatusBadge";
import { Pager, type PageState } from "@/components/Pager";
import { TabStrip } from "@/components/TabStrip";
import { MultiSelect } from "@/components/MultiSelect";
import { ToastProvider } from "@/components/Toasts";
import { useToast } from "@/components/toastContext";

vi.mock("@/i18n/context", () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, string>) => {
      const messages: Record<string, string> = {
        "pager.none": "No rows",
        "pager.range": `${values?.first}–${values?.last} of ${values?.total}`,
        "pager.perPage": "Rows per page",
        "pager.previous": "Previous",
        "pager.next": "Next",
        "common.search": "Search",
        "common.dismissToast": "Dismiss message",
        "multiSelect.clear": "Clear selection",
        "multiSelect.noMatches": "No matches",
        "multiSelect.count": `${values?.count} selected`,
      };
      return messages[key] ?? key;
    },
    n: (value: number) => String(value),
  }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("workspace content frames", () => {
  it("keeps a native table in a named keyboard reachable region with caller actions", async () => {
    const user = userEvent.setup();
    const inspect = vi.fn();
    render(
      <DataTableFrame
        label="Recorded observations"
        toolbar={<button type="button">Filter observations</button>}
        footer={<p>One recorded observation</p>}
      >
        <table>
          <caption>Observed counts</caption>
          <thead><tr><th scope="col">Count</th><th scope="col">Action</th></tr></thead>
          <tbody><tr><td>0</td><td><button type="button" onClick={inspect}>Inspect observation</button></td></tr></tbody>
        </table>
      </DataTableFrame>,
    );

    const region = screen.getByRole("region", { name: "Recorded observations" });
    expect(within(region).getByRole("table", { name: "Observed counts" })).toBeInTheDocument();
    expect(within(region).getByRole("columnheader", { name: "Count" })).toHaveAttribute("scope", "col");
    expect(within(region).getByRole("cell", { name: "0" })).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole("button", { name: "Filter observations" })).toHaveFocus();
    await user.tab();
    expect(region).toHaveFocus();
    await user.tab();
    await user.keyboard("{Enter}");
    expect(inspect).toHaveBeenCalledOnce();
    expect(screen.getByText("One recorded observation")).toBeInTheDocument();
  });

  it("associates chart context and retains the caller's source, legend and engine", () => {
    render(
      <ChartFrame title="Observation history" description="Recorded observations only." meta={<time dateTime="2026-12-31">Recorded 31 Dec</time>} legend={<span>Observed count</span>}>
        <div role="img" aria-label="Existing chart engine">Caller content</div>
      </ChartFrame>,
    );
    const frame = screen.getByRole("region", { name: "Observation history" });
    expect(frame).toHaveAccessibleDescription("Recorded observations only.");
    expect(within(frame).getByRole("img", { name: "Existing chart engine" })).toBeInTheDocument();
    expect(within(frame).getByText("Observed count")).toBeInTheDocument();
    expect(within(frame).getByText("Recorded 31 Dec")).toHaveAttribute("dateTime", "2026-12-31");
  });

  it("replaces chart content only when the caller supplies a non-null fallback", () => {
    const props = { title: "History", meta: <span>Source remains recorded</span>, legend: <span>Series label</span> };
    const { rerender } = render(<ChartFrame {...props} fallback={<p>History is incomplete</p>}><p>Chart engine</p></ChartFrame>);
    expect(screen.getByText("History is incomplete")).toBeInTheDocument();
    expect(screen.queryByText("Chart engine")).not.toBeInTheDocument();
    expect(screen.getByText("Source remains recorded")).toBeInTheDocument();
    expect(screen.getByText("Series label")).toBeInTheDocument();

    rerender(<ChartFrame {...props} fallback=""><p>Chart engine</p></ChartFrame>);
    expect(screen.queryByText("Chart engine")).not.toBeInTheDocument();
    rerender(<ChartFrame {...props} fallback={null}><p>Chart engine</p></ChartFrame>);
    expect(screen.getByText("Chart engine")).toBeInTheDocument();
  });

  it("keeps separate names for charts sharing the same title", () => {
    render(<><ChartFrame title="History" description="First source">First</ChartFrame><ChartFrame title="History" description="Second source">Second</ChartFrame></>);
    const frames = screen.getAllByRole("region", { name: "History" });
    expect(frames[0]).toHaveAccessibleDescription("First source");
    expect(frames[1]).toHaveAccessibleDescription("Second source");
  });

  it("leaves status meaning and visible wording with its caller", () => {
    const { rerender } = render(<StatusBadge tone="warning">Awaiting review</StatusBadge>);
    expect(screen.getByText("Awaiting review")).toBeVisible();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    rerender(<StatusBadge tone="neutral"><span>Not available: source missing</span></StatusBadge>);
    expect(screen.getByText("Not available: source missing")).toBeVisible();
  });
});

describe("workspace controls preserve their owner state", () => {
  it("uses the actual shown row count and resets the offset only when page size changes", async () => {
    const user = userEvent.setup();
    const change = vi.fn();
    function PagingExample() {
      const [page, setPage] = useState<PageState>({ offset: 0, limit: 50 });
      return <Pager total={61} shown={Math.min(page.limit, 61 - page.offset)} page={page} onChange={(next) => { change(next); setPage(next); }} />;
    }
    render(<PagingExample />);
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(change).toHaveBeenLastCalledWith({ offset: 50, limit: 50 });
    expect(screen.getByText("51–61 of 61")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.selectOptions(screen.getByRole("combobox", { name: "Rows per page" }), "25");
    expect(change).toHaveBeenLastCalledWith({ offset: 0, limit: 25 });
    expect(screen.getByText("1–25 of 61")).toBeInTheDocument();
  });

  it("does not represent an empty page as an available next or previous page", () => {
    render(<Pager total={0} shown={0} page={{ offset: 0, limit: 50 }} onChange={vi.fn()} />);
    expect(screen.getByText("No rows")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("lets keyboard focus visit tabs without selecting until activation", async () => {
    const user = userEvent.setup();
    const change = vi.fn();
    render(<TabStrip tabs={[{ id: "one", label: "Recorded history" }, { id: "two", label: "Supporting evidence" }]} active="one" onChange={change} label="Research sections" />);
    await user.tab();
    await user.tab();
    expect(screen.getByRole("button", { name: "Supporting evidence" })).toHaveFocus();
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Recorded history" })).toHaveAttribute("aria-current", "page");
    await user.keyboard("{Enter}");
    expect(change).toHaveBeenCalledWith("two");
  });

  it("retains a multiselect search and choices when Escape closes and returns focus", async () => {
    const user = userEvent.setup();
    function SelectionExample() {
      const [selected, setSelected] = useState(["Technology"]);
      return <MultiSelect options={["Technology", "Industrial services with a long label", "Industrial equipment"]} selected={selected} onChange={setSelected} label="Sectors" />;
    }
    render(<SelectionExample />);
    const trigger = screen.getByRole("button", { name: "Sectors" });
    await user.click(trigger);
    const search = screen.getByRole("textbox", { name: "Search" });
    expect(search).toHaveFocus();
    expect(document.getElementById(trigger.getAttribute("aria-controls")!)).toContainElement(search);
    await user.type(search, "industrial");
    expect(screen.queryByRole("checkbox", { name: "Technology" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Industrial equipment" }));
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.click(trigger);
    expect(screen.getByRole("textbox", { name: "Search" })).toHaveValue("industrial");
    expect(screen.getByRole("checkbox", { name: "Industrial equipment" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.getByRole("checkbox", { name: "Industrial equipment" })).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: "Search" })).toHaveValue("industrial");
  });

  it("closes multiselect on an outside press without changing selections", () => {
    const change = vi.fn();
    render(<><MultiSelect options={["Technology"]} selected={["Technology"]} onChange={change} label="Sectors" /><button type="button">Outside</button></>);
    fireEvent.click(screen.getByRole("button", { name: "Sectors" }));
    fireEvent.mouseDown(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("textbox", { name: "Search" })).not.toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
  });
});

function ToastExample() {
  const { show } = useToast();
  return <button type="button" onClick={() => show({ title: "Saved view", body: "Your selected sections were saved.", tone: "success" })}>Save view</button>;
}

describe("workspace toast portal", () => {
  it("keeps body portalled feedback in the workspace scope without taking focus", async () => {
    const user = userEvent.setup();
    const { container } = render(<ToastProvider><ToastExample /></ToastProvider>);
    const save = screen.getByRole("button", { name: "Save view" });
    await user.click(save);
    const title = screen.getByText("Saved view");
    expect(container).not.toContainElement(title);
    expect(title.closest(".workspace-overlay")).toHaveAttribute("aria-live", "polite");
    expect(save).toHaveFocus();
    expect(screen.getByText("Your selected sections were saved.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dismiss message" }));
    expect(screen.queryByText("Saved view")).not.toBeInTheDocument();
  });

  it("preserves the three-message limit and existing expiry", () => {
    vi.useFakeTimers();
    function NotificationsExample() {
      const { show } = useToast();
      return <>{[1, 2, 3, 4].map((number) => <button type="button" key={number} onClick={() => show({ title: `Message ${number}` })}>Show {number}</button>)}</>;
    }
    render(<ToastProvider><NotificationsExample /></ToastProvider>);
    for (const number of [1, 2, 3, 4]) fireEvent.click(screen.getByRole("button", { name: `Show ${number}` }));
    expect(screen.queryByText("Message 1")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Dismiss message" })).toHaveLength(3);
    act(() => vi.advanceTimersByTime(5999));
    expect(screen.getByText("Message 4")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText("Message 4")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: "Dismiss message" })).toHaveLength(0);
  });
});

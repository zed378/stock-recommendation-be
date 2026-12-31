import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { Button, Card, Field, inputClass } from "../primitives";

afterEach(cleanup);

describe("workspace buttons", () => {
  it("announces work without changing its name or allowing repeated activation", async () => {
    const user = userEvent.setup();
    let activations = 0;
    function Save() {
      const [busy, setBusy] = useState(false);
      return <Button busy={busy} onClick={() => { activations += 1; setBusy(true); }}>Save changes</Button>;
    }
    render(<Save />);
    const button = screen.getByRole("button", { name: "Save changes" });
    await user.click(button);
    await user.click(button);
    await user.keyboard("{Enter} ");
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAccessibleName("Save changes");
    expect(activations).toBe(1);
  });

  it("retains native disabled behaviour and restores activation after work finishes", async () => {
    const user = userEvent.setup();
    let activations = 0;
    const onClick = () => { activations += 1; };
    const { rerender } = render(<Button busy onClick={onClick}>Retry request</Button>);
    const button = screen.getByRole("button", { name: "Retry request" });
    await user.click(button);
    expect(activations).toBe(0);
    rerender(<Button disabled onClick={onClick}>Retry request</Button>);
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute("aria-busy", "true");
    rerender(<Button type="submit" onClick={onClick}>Retry request</Button>);
    await user.click(button);
    expect(activations).toBe(1);
    expect(button).toHaveAttribute("type", "submit");
  });
});

describe("workspace fields", () => {
  it("associates legacy hints without including them in the field name", () => {
    render(<Field label="Display name" hint="Visible to your team"><input className={inputClass} /></Field>);
    const input = screen.getByRole("textbox", { name: "Display name" });
    expect(input).toHaveAccessibleDescription("Visible to your team");
    expect(input.closest("label")).not.toBeNull();
  });

  it("merges help and error with an existing description and preserves native validation", () => {
    render(<>
      <p id="provider-policy">Provider policy applies.</p>
      <Field label="Account email" help="Use your work address." error="This address is already registered.">
        <input type="email" name="email" required defaultValue="owner@example.test" aria-describedby="provider-policy" />
      </Field>
    </>);
    const input = screen.getByRole("textbox", { name: "Account email" });
    expect(input).toHaveAccessibleDescription("Provider policy applies. Use your work address. This address is already registered.");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("name", "email");
    expect(input).toBeRequired();
    expect(input).toHaveValue("owner@example.test");
  });

  it("keeps stable help associations when an error clears", () => {
    const { rerender } = render(<Field label="Research note" help="Describe the evidence." error="A note is required."><textarea aria-invalid="grammar" /></Field>);
    const input = screen.getByRole("textbox", { name: "Research note" });
    const helpId = screen.getByText("Describe the evidence.").id;
    rerender(<Field label="Research note" help="Describe the evidence."><textarea aria-invalid="grammar" /></Field>);
    expect(input).toHaveAttribute("aria-describedby", helpId);
    expect(input).toHaveAccessibleDescription("Describe the evidence.");
    expect(input).toHaveAttribute("aria-invalid", "grammar");
  });

  it("associates controls inside fragments and keeps an explicit accessible name", () => {
    render(<Field label="Visibility" help="Controls who can read this list."><><select aria-label="List visibility"><option>Private</option></select></></Field>);
    expect(screen.getByRole("combobox", { name: "List visibility" })).toHaveAccessibleDescription("Controls who can read this list.");
    expect(screen.getByRole("combobox").closest("label")).not.toBeNull();
  });

  it("does not share descriptions between separate fields", () => {
    render(<>
      <Field label="First name" help="Your given name."><input /></Field>
      <Field label="Last name" help="Your family name."><input /></Field>
    </>);
    const first = screen.getByRole("textbox", { name: "First name" });
    const last = screen.getByRole("textbox", { name: "Last name" });
    expect(first).toHaveAccessibleDescription("Your given name.");
    expect(last).toHaveAccessibleDescription("Your family name.");
    expect(first.getAttribute("aria-describedby")).not.toBe(last.getAttribute("aria-describedby"));
  });
});

describe("workspace card headings", () => {
  it("keeps the page heading unique and preserves a supplied section heading", () => {
    render(<><h1>Portfolio</h1><Card title={<h3>Position evidence</h3>}><p>Recorded holdings</p></Card></>);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 3, name: "Position evidence" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
  });
});

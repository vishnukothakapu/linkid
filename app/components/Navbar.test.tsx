import { fireEvent, render, screen } from "@testing-library/react";
import { Navbar } from "./Navbar";

jest.mock("./ThemeToggle", () => ({ ThemeToggle: () => null }));

it("keeps the collapsed menu out of keyboard navigation", () => {
    render(<Navbar />);
    const toggle = screen.getByRole("button", { name: "Open menu" });
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!);
    expect(panel).toHaveAttribute("inert");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveAttribute("inert");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("inert");
});

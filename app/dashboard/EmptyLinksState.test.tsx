import { fireEvent, render, screen } from "@testing-library/react";
import { EmptyLinksState } from "./EmptyLinksState";

it("opens the selected platform or starts with a blank form", () => {
    const onAdd = jest.fn();
    render(<EmptyLinksState onAdd={onAdd} />);
    for (const name of ["GitHub", "LinkedIn", "Portfolio", "YouTube", "Add your first link"]) {
        fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(onAdd.mock.calls).toEqual([["github"], ["linkedin"], ["website"], ["youtube"], []]);
});

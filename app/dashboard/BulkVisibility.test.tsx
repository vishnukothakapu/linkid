import { fireEvent, render, screen } from "@testing-library/react";
import type { Link } from "@/app/[username]/types/type";
import { BulkVisibility } from "./BulkVisibility";

const link = (id: string, isPublic = true): Link => ({
    id, label: id, url: "https://example.com/" + id, platform: "website",
    position: 1, clicks: 0, createdAt: new Date(), isPublic, isGroup: false, workspaceId: "ws",
});
const links = [link("first"), { ...link("group"), isGroup: true, children: [link("child")] }, link("hidden", false)];
afterEach(() => jest.restoreAllMocks());

it("publishes only selected private links after confirmation", async () => {
    const save = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(window, "confirm").mockReturnValue(true);
    render(<BulkVisibility links={[...links, link("other", false)]} save={save} />);
    fireEvent.click(screen.getByText(/Manage link visibility/));
    fireEvent.click(screen.getByRole("checkbox", { name: /first/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /hidden/ }));
    fireEvent.click(screen.getByText("Make public (1)"));
    await screen.findByText(/Updated 1/);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("hidden", true, expect.any(AbortSignal));
});

it("keeps only failed rows selected and retries them independently", async () => {
    const save = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("offline"));
    render(<BulkVisibility links={links} save={save} />);
    fireEvent.click(screen.getByText(/Manage link visibility/));
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    boxes.forEach(box => fireEvent.click(box));
    fireEvent.click(screen.getByText("Make private (2)"));
    await screen.findByText(/1 failed/);
    expect(boxes[0]).not.toBeChecked();
    expect(boxes[1]).toBeChecked();
    expect(boxes[2]).not.toBeChecked();
    fireEvent.click(screen.getByText("Make private (1)"));
    await screen.findByText(/Updated 1/);
    expect(save.mock.calls.map(([id, visible]) => [id, visible])).toEqual([
        ["first", false], ["child", false], ["child", false],
    ]);
});

it("confirms publication and lets users clear a cancelled selection", () => {
    const save = jest.fn();
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
    render(<BulkVisibility links={links} save={save} />);
    fireEvent.click(screen.getByText(/Manage link visibility/));
    fireEvent.click(screen.getByRole("checkbox", { name: /hidden/ }));
    fireEvent.click(screen.getByText("Make public (1)"));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("1 selected"));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Clear selection"));
    expect(screen.getByText("Make public (0)")).toBeDisabled();
});

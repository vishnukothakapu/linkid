import { act, fireEvent, render, screen } from "@testing-library/react";
import toast, { Toaster } from "react-hot-toast";
import { ThemeBuilderCard } from "./ThemeBuilderCard";

jest.mock("../../lib/csrfClient", () => ({
    getCsrfToken: jest.fn().mockRejectedValue(new Error("Failed to fetch CSRF token")),
}));

beforeAll(() => {
    // jsdom has no matchMedia; react-hot-toast reads it to draw a toast.
    window.matchMedia = () => ({ matches: false }) as MediaQueryList;
});

afterEach(() => {
    act(() => toast.remove());
    jest.restoreAllMocks();
});

it("reports a failed CSRF token request and can be retried", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    render(
        <>
            <ThemeBuilderCard workspaceId="w1" userName="Ada" userBio={null} userImage={null} />
            <Toaster />
        </>
    );
    fireEvent.click(screen.getByTitle("Royal Blue"));
    fireEvent.click(screen.getByRole("button", { name: "Save Theme Draft" }));

    expect(await screen.findByText("Failed to save theme customization")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save Theme Draft" })).toBeEnabled();
});

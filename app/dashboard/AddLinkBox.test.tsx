import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AddLinkBox from "./AddLinkBox";

jest.mock("../../lib/csrfClient", () => ({ getCsrfToken: async () => "token" }));
jest.mock("react-hot-toast", () => ({ success: jest.fn(), error: jest.fn() }));

const source = {
    platform: "github", label: "My project", alias: "old", url: "https://github.com/old",
    id: "source", clicks: 55, pinCode: "1234", startDate: new Date(),
};
const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });

it("prefills only the label and platform and can cancel without saving", () => {
    global.fetch = jest.fn();
    const cancel = jest.fn();
    render(<AddLinkBox template={source} onAdded={jest.fn()} onCancel={cancel} />);
    expect(screen.getByDisplayValue("My project")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Paste your link/)).toHaveValue("");
    expect(screen.getByPlaceholderText(/Custom Alias/)).toHaveValue("");
    expect(screen.getByText("Add link")).toBeDisabled();
    fireEvent.click(screen.getByText("Cancel"));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(global.fetch).not.toHaveBeenCalled();
});

it("posts a new destination without copying source metadata", async () => {
    const onAdded = jest.fn();
    const request = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ link: { id: "new" } }) });
    global.fetch = request;
    render(<AddLinkBox template={source} onAdded={onAdded} />);
    const url = "https://github.com/example/project";
    fireEvent.change(screen.getByPlaceholderText(/Paste your link/), { target: { value: url } });
    fireEvent.change(screen.getByPlaceholderText(/Custom Alias/), { target: { value: "second" } });
    fireEvent.click(screen.getByText("Add link"));
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith({ id: "new" }));
    expect(request).toHaveBeenCalledTimes(1);
    const [endpoint, options] = request.mock.calls[0];
    expect(endpoint).toBe("/api/links");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({ platform: "github", label: "My project", alias: "second", url });
});

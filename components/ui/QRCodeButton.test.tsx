import { fireEvent, render, screen, within } from "@testing-library/react";
import QRCodeButton from "./QRCodeButton";

const originalFetch = global.fetch;
const fetchMock = jest.fn();

async function openDialog(linkidUsername?: string) {
    render(
        <QRCodeButton
            qrCode="data:image/png;base64,QR"
            username="Jane Doe"
            linkidUsername={linkidUsername}
        />
    );
    fireEvent.click(screen.getByRole("button", { name: "Show QR Code" }));
    // jsdom has no canvas, so this message is what marks the end of generation.
    await screen.findByText(/could not compose qr/i);
    return screen.getByRole("dialog");
}

describe("QRCodeButton", () => {
    beforeEach(() => {
        jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
        global.fetch = fetchMock;
    });

    afterEach(() => {
        jest.restoreAllMocks();
        fetchMock.mockReset();
        global.fetch = originalFetch;
    });

    it("shows the LinkID username below the QR code, not the display name", async () => {
        const dialog = await openDialog("janedoe");

        const image = within(dialog).getByRole("img");
        const identity = within(dialog).getByText("@janedoe");
        expect(image.compareDocumentPosition(identity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(dialog).not.toHaveTextContent("Jane Doe");
    });

    it("names the profile in the image's alternative text", async () => {
        const dialog = await openDialog("janedoe");

        expect(within(dialog).getByRole("img", { name: "QR code for @janedoe" })).toBeInTheDocument();
    });

    it("describes the dialog with the username", async () => {
        const dialog = await openDialog("janedoe");

        expect(dialog).toHaveAccessibleDescription("@janedoe");
    });

    it("claims no identity when the username is unknown", async () => {
        const dialog = await openDialog();

        expect(dialog).not.toHaveTextContent("@");
        expect(within(dialog).getByRole("img")).toHaveAccessibleName("QR Code with profile picture");
    });

    it.each([
        ["janedoe", "linkid-qr-janedoe.png"],
        [undefined, "linkid-qr-profile.png"],
    ])("downloads with username %s as %s", async (linkidUsername, filename) => {
        const downloads: string[] = [];
        jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
            downloads.push(this.download);
        });
        await openDialog(linkidUsername);

        fireEvent.click(screen.getByRole("button", { name: "Download QR Code" }));

        expect(downloads).toEqual([filename]);
    });

    it("makes no request when the dialog opens", async () => {
        await openDialog("janedoe");

        expect(fetchMock).not.toHaveBeenCalled();
    });
});

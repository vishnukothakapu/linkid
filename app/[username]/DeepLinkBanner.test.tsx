import { render, screen, waitFor } from "@testing-library/react";
import { DeepLinkBanner } from "./DeepLinkBanner";

afterEach(() => {
  jest.restoreAllMocks();
});

it("renders nothing when deepLink status is none", () => {
  const { container } = render(
    <DeepLinkBanner
      deepLink={{ status: "none" }}
      username="vishnu"
      hasResume={true}
      hasNewsletter={true}
    />
  );

  expect(container.firstChild).toBeNull();
});

it("renders an expired fallback banner with a clean profile link", () => {
  render(
    <DeepLinkBanner
      deepLink={{ status: "expired", expiredAt: "2026-01-01T00:00:00.000Z" }}
      username="vishnu"
      hasResume={true}
      hasNewsletter={true}
    />
  );

  expect(screen.getByText(/This deep link has expired/i)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Clear link parameters/i })).toHaveAttribute(
    "href",
    "/vishnu"
  );
});

it("renders an invalid fallback banner with the error reason", () => {
  render(
    <DeepLinkBanner
      deepLink={{ status: "invalid", reason: 'Unknown profile section "nope".' }}
      username="vishnu"
      hasResume={true}
      hasNewsletter={true}
    />
  );

  expect(screen.getByText(/Invalid deep link/i)).toBeInTheDocument();
  expect(screen.getByText(/Unknown profile section "nope"/i)).toBeInTheDocument();
});

it("renders a missing section fallback when resume is requested but unavailable", () => {
  render(
    <DeepLinkBanner
      deepLink={{ status: "valid", section: "resume", utm: {} }}
      username="vishnu"
      hasResume={false}
      hasNewsletter={false}
    />
  );

  expect(
    screen.getByText(/Requested section or link wasn't found/i)
  ).toBeInTheDocument();
});

it("renders a missing section fallback when the targeted DOM element is not rendered", async () => {
  render(
    <DeepLinkBanner
      deepLink={{ status: "valid", section: "socials", utm: {} }}
      username="vishnu"
      hasResume={true}
      hasNewsletter={true}
    />
  );

  expect(
    await screen.findByText(/Requested section or link wasn't found/i)
  ).toBeInTheDocument();
});

it("renders the context note and scrolls to the matched item on valid deep links", async () => {
  const scrollIntoView = jest.fn();
  const targetElement = document.createElement("div");
  targetElement.id = "deeplink-item-link-1";
  targetElement.scrollIntoView = scrollIntoView;
  document.body.appendChild(targetElement);

  try {
    render(
      <DeepLinkBanner
        deepLink={{
          status: "valid",
          section: "links",
          highlight: "github",
          note: "Check out my open source repos",
          utm: { source: "linkedin" },
        }}
        username="vishnu"
        matchedItemId="link-1"
        hasResume={true}
        hasNewsletter={true}
      />
    );

    expect(screen.getByText("Check out my open source repos")).toBeInTheDocument();
    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalledWith({
        behavior: "smooth",
        block: "center",
      });
    });
  } finally {
    document.body.removeChild(targetElement);
  }
});

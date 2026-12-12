import { cache } from "../src/lib/queries";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/lib/auth-store";
import { EventsPage } from "../src/features/events/EventsPage";

const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

function eventFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "event-1",
    code: "EVT-001",
    name: "Jazz Night",
    venue: "Blue Room",
    category: "music",
    startsAt: inDays(2),
    priceCents: 1500,
    capacity: 100,
    seatsAvailable: 40,
    createdById: "admin-1",
    createdAt: inDays(-1),
    ...overrides,
  };
}

function stubFetchWithEvents(events: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(JSON.stringify(events), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    ),
  );
}

function renderPage() {
  return render(
    <QueryClientProvider client={cache}>
      <MemoryRouter>
        <AuthProvider>
          <EventsPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  cache.clear();
  sessionStorage.clear();
  window.localStorage.clear();
  window.localStorage.setItem("incubyte-token", "test-token");
  window.localStorage.setItem(
    "incubyte-user",
    JSON.stringify({ id: "user-1", email: "a@example.com", role: "user" }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("EventsPage Book button rules", () => {
  it("enables Book for a future event with seats left", async () => {
    stubFetchWithEvents([eventFixture()]);
    renderPage();
    const button = await screen.findByRole("button", { name: /^book$/i });
    expect(button).toBeEnabled();
  });

  it("disables Book with a sold-out reason when no seats remain", async () => {
    stubFetchWithEvents([eventFixture({ seatsAvailable: 0 })]);
    renderPage();
    const button = await screen.findByRole("button", { name: /^book$/i });
    expect(button).toBeDisabled();
    expect(await screen.findByText(/sold out/i)).toBeInTheDocument();
  });

  it("disables Book with a started reason for past events", async () => {
    stubFetchWithEvents([eventFixture({ startsAt: new Date(Date.now() - DAY).toISOString() })]);
    renderPage();
    const button = await screen.findByRole("button", { name: /^book$/i });
    expect(button).toBeDisabled();
    expect(await screen.findByText(/started/i)).toBeInTheDocument();
  });
});

it("filters the loaded catalogue without a network round trip", async () => {
  stubFetchWithEvents([
    eventFixture(),
    eventFixture({ id: "other", name: "Film Festival", venue: "Cinema", category: "film" }),
  ]);
  renderPage();
  await screen.findByText("Jazz Night");
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  fireEvent.change(screen.getByLabelText("Venue"), { target: { value: "cinema" } });
  expect(screen.queryByText("Jazz Night")).not.toBeInTheDocument();
  expect(screen.getByText("Film Festival")).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
});

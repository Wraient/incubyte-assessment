import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingDialog } from "../src/features/events/BookingDialog";

const DAY = 86_400_000;

const event = {
  id: "event-1",
  code: "EVT-001",
  name: "Jazz Night",
  venue: "Blue Room",
  category: "music",
  startsAt: new Date(Date.now() + DAY).toISOString(),
  priceCents: 1500,
  capacity: 100,
  seatsAvailable: 10,
  createdById: "admin-1",
  createdAt: new Date().toISOString(),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BookingDialog", () => {
  it("updates the total when ticket count changes and confirms the booking", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      void url;
      void init;
      return new Response(
        JSON.stringify({
          id: "booking-1",
          eventId: "event-1",
          tickets: 2,
          unitPriceCents: 1500,
          totalCents: 3000,
          status: "confirmed",
          createdAt: new Date().toISOString(),
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.setItem("incubyte-token", "test-token");

    const onBooked = vi.fn();
    render(<BookingDialog event={event} onClose={vi.fn()} onBooked={onBooked} />);

    expect(screen.getByText(/total/i)).toHaveTextContent("$15.00");
    fireEvent.click(screen.getByRole("button", { name: /increase tickets/i }));
    expect(screen.getByText(/total/i)).toHaveTextContent("$30.00");

    fireEvent.click(screen.getByRole("button", { name: /confirm booking/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/events/event-1/book");
    expect(JSON.parse(String(init.body))).toEqual({ tickets: 2 });
    await waitFor(() => expect(onBooked).toHaveBeenCalled());
  });

  it("does not allow increasing beyond seats available", () => {
    render(
      <BookingDialog
        event={{ ...event, seatsAvailable: 1 }}
        onClose={vi.fn()}
        onBooked={vi.fn()}
      />,
    );
    const increase = screen.getByRole("button", { name: /increase tickets/i });
    expect(increase).toBeDisabled();
  });
});

it("locks quantity and prevents duplicate purchases while the server is deciding", async () => {
  let resolve!: (value: Response) => void;
  const fetchMock = vi.fn(
    () =>
      new Promise<Response>((done) => {
        resolve = done;
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const booked = vi.fn();
  render(<BookingDialog event={event} onClose={vi.fn()} onBooked={booked} />);
  fireEvent.click(screen.getByRole("button", { name: "Confirm booking" }));
  const pending = screen.getByRole("button", { name: "Booking…" });
  expect(pending).toBeDisabled();
  expect(screen.getByRole("button", { name: "Increase tickets" })).toBeDisabled();
  fireEvent.click(pending);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  resolve(new Response(JSON.stringify({ error: { code: "sold_out" } }), { status: 409 }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Not enough seats");
  expect(booked).not.toHaveBeenCalled();
});

// @vitest-environment happy-dom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateResult } from "@/app/actions/moments";
import type { FormState } from "@/lib/form-state";
import { NewMoment } from "./new-moment";
import { PeoplePicker, type Chosen } from "./people-picker";
import { PhotoTiles } from "./photo-tiles";
import { reorderTiles, type PhotoTile } from "./use-photo-uploads";

// Spec 0006 AC-2 to AC-9, AC-14, AC-15, AC-18, AC-19

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }));
const create = vi.fn<(input: unknown) => Promise<CreateResult | undefined>>();
vi.mock("@/app/actions/moments", () => ({ createMomentAction: (input: unknown) => create(input) }));
const lookup = vi.fn<(prev: FormState, data: FormData) => Promise<FormState>>();
const send = vi.fn<(prev: FormState, data: FormData) => Promise<FormState>>();
const respond = vi.fn<(prev: FormState, data: FormData) => Promise<FormState>>();
vi.mock("@/app/actions/circle", () => ({
  lookupPersonAction: (p: FormState, d: FormData) => lookup(p, d),
  sendRequestAction: (p: FormState, d: FormData) => send(p, d),
  respondRequestAction: (p: FormState, d: FormData) => respond(p, d),
}));
// A photo that never finishes preparing keeps the page in the "preparing" state.
vi.mock("@/lib/photo-prepare", () => ({
  PrepareError: class extends Error {},
  PREPARE_MESSAGES: { unreadable: "This photo can't be read in this browser." },
  preparePhoto: () => new Promise(() => undefined),
}));

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

beforeEach(() => {
  create.mockReset();
  lookup.mockReset();
  send.mockReset();
  respond.mockReset();
  push.mockReset();
  // The device clock: 9 November 2026, midday in the test's own timezone.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 9, 12, 0, 0));
});
afterEach(() => vi.useRealTimers());

const me = { id: "u1", displayName: "Me Myself" };
const friends = [
  { id: "u2", displayName: "Pal One", username: "palone" },
  { id: "u3", displayName: "Pal Two", username: "paltwo" },
];

function renderNew(people = friends) {
  return render(<NewMoment momentId="m1" token="t" me={me} friends={people} />);
}
/** Step 1 to step 2 without photos. */
function compose(people = friends) {
  renderNew(people);
  fireEvent.click(screen.getByRole("button", { name: "Write without photos" }));
}

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.submit(document.querySelector("form")!);
const dateDialog = () => screen.getByRole("dialog", { name: "When was it?", hidden: true });
const search = (value: string) => fireEvent.change(screen.getByLabelText(/Search your friends/), { target: { value } });

describe("NewMoment steps (AC-2)", () => {
  it("starts with a big Add photos button and a Write without photos link", () => {
    renderNew();
    expect(screen.getByRole("button", { name: /Add photos/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Write without photos" })).toBeTruthy();
    expect(screen.queryByLabelText("Title")).toBeNull();
  });

  it("moves to step 2 at once when photos are chosen, and Share waits for them (AC-15)", () => {
    renderNew();
    const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Choose photos"), { target: { files: [file] } });
    expect(screen.getByLabelText("Title")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Add more/ })).toBeTruthy();
    type("Title", "Beach day");
    expect(screen.getByText("Share is waiting for your photos to finish.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Share" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("NewMoment title, caption and date (AC-4 to AC-6)", () => {
  it("disables Share with a line saying why until a title is typed", () => {
    compose();
    expect((screen.getByRole("button", { name: "Share" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Add a title to share.")).toBeTruthy();
    submit();
    expect(create).not.toHaveBeenCalled();
    type("Title", "Beach day");
    expect((screen.getByRole("button", { name: "Share" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("blocks an over long title and caption without cutting them", () => {
    compose();
    type("Title", "x".repeat(121));
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toHaveLength(121);
    expect(screen.getByText("Use 120 characters or fewer.")).toBeTruthy();
    type("Title", "ok");
    type(/Caption/, "y".repeat(5001));
    expect(screen.getByText("Use 5000 characters or fewer.")).toBeTruthy();
    submit();
    expect(create).not.toHaveBeenCalled();
  });

  it("shows characters left on the caption", () => {
    compose();
    type(/Caption/, "hello");
    expect(screen.getByText("4995 characters left")).toBeTruthy();
  });

  it("starts the date as today on the device clock, written out", () => {
    compose();
    expect(screen.getByRole("button", { name: /Date: 9 November 2026/ })).toBeTruthy();
  });

  it("opens a dialog to change the date, with a Today button that reads the clock again", () => {
    compose();
    fireEvent.click(screen.getByRole("button", { name: /Date: 9 November 2026/ }));
    const dialog = dateDialog();
    fireEvent.change(within(dialog).getByLabelText("Year"), { target: { value: "1998" } });
    fireEvent.change(within(dialog).getByLabelText(/Month/), { target: { value: "6" } });
    fireEvent.change(within(dialog).getByLabelText(/Day/), { target: { value: "15" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.getByRole("button", { name: /Date: 15 June 1998/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Date: 15 June 1998/ }));
    fireEvent.click(within(dateDialog()).getByRole("button", { name: "Today" }));
    expect(screen.getByRole("button", { name: /Date: 9 November 2026/ })).toBeTruthy();
  });

  it("keeps the day the page started with after midnight, until Today is pressed", () => {
    compose();
    vi.setSystemTime(new Date(2026, 10, 10, 0, 5, 0));
    expect(screen.getByRole("button", { name: /Date: 9 November 2026/ })).toBeTruthy();
  });

  it("blocks Share for a year out of range, and says so", () => {
    compose();
    type("Title", "Old");
    fireEvent.click(screen.getByRole("button", { name: /Date: 9 November 2026/ }));
    fireEvent.change(within(dateDialog()).getByLabelText("Year"), { target: { value: "1849" } });
    expect(screen.getByText("Enter a year from 1850 to 2100 to share.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Share" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("NewMoment sharing (AC-10, AC-17, AC-18)", () => {
  it("sends the typed values, the date and the tagged people", async () => {
    create.mockResolvedValue(undefined);
    compose();
    type("Title", "Beach day");
    type(/Caption/, "Sunny");
    type(/Place/, "Goa");
    search("pal two");
    fireEvent.click(screen.getByRole("button", { name: /^Pal Two @/ }));
    await act(async () => submit());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "m1",
        token: "t",
        title: "Beach day",
        story: "Sunny",
        place: "Goa",
        year: "2026",
        month: "11",
        day: "9",
        companionIds: ["u3"],
        keepsakes: [],
      }),
    );
  });

  it("sends one share when pressed twice", async () => {
    let finish: (value: CreateResult | undefined) => void = () => undefined;
    create.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    compose();
    type("Title", "Beach day");
    await act(async () => submit());
    await act(async () => submit());
    expect(create).toHaveBeenCalledTimes(1);
    await act(async () => finish(undefined));
  });

  it("keeps the page and shows a sign in link in a new tab when the session ended", async () => {
    create.mockResolvedValue({ status: "signed_out" });
    compose();
    type("Title", "Beach day");
    await act(async () => submit());
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link.getAttribute("target")).toBe("_blank");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Beach day");
  });

  it("treats an unexpected HTML reply as signed out", async () => {
    create.mockRejectedValue(new Error("An unexpected response was received from the server."));
    compose();
    type("Title", "Beach day");
    await act(async () => submit());
    expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
  });

  it("marks a person the server refused and shows its message", async () => {
    create.mockResolvedValue({
      status: "error",
      message: "One of the people you tagged can't be added any more. Remove them and share again.",
      badPeople: ["u2"],
    });
    compose();
    type("Title", "Beach day");
    search("palone");
    fireEvent.click(screen.getByRole("button", { name: /^Pal One @/ }));
    await act(async () => submit());
    expect(screen.getAllByText(/can't be added any more/i).length).toBeGreaterThan(0);
  });
});

describe("leave guard (AC-19)", () => {
  it("asks before closing the tab once something is added, not before", () => {
    compose();
    const clean = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    type("Title", "x");
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it("asks when only the date was changed", () => {
    compose();
    fireEvent.click(screen.getByRole("button", { name: /Date: 9 November 2026/ }));
    fireEvent.change(within(dateDialog()).getByLabelText("Year"), { target: { value: "1998" } });
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it("Cancel leaves at once when clean, and asks first when something is added", () => {
    compose();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(push).toHaveBeenCalledWith("/");

    push.mockReset();
    type("Title", "x");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(push).toHaveBeenCalledWith("/");
  });
});

// ---- People picker -----------------------------------------------------------------------------

function Harness({ initial = [] as Chosen[], people = friends }: { initial?: Chosen[]; people?: typeof friends }) {
  const [value, setValue] = useState<Chosen[]>(initial);
  return <PeoplePicker me={me} friends={people} value={value} onChange={setValue} />;
}

describe("PeoplePicker (AC-7 to AC-9)", () => {
  it("filters friends by name or username, ignores case and a leading @", () => {
    render(<Harness />);
    search("@PALTW");
    expect(screen.getByRole("button", { name: /^Pal Two @/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Pal One/ })).toBeNull();
    search("one");
    expect(screen.getByRole("button", { name: /^Pal One @/ })).toBeTruthy();
  });

  it("lists nobody until something is typed", () => {
    render(<Harness />);
    expect(screen.queryByRole("button", { name: /Pal One/ })).toBeNull();
  });

  it("adds a removable chip, always shows You, and never lists a person twice", () => {
    render(<Harness />);
    search("pal");
    fireEvent.click(screen.getByRole("button", { name: /^Pal One @/ }));
    const chips = screen.getByRole("list", { name: "People on this Moment" });
    expect(within(chips).getByText("You")).toBeTruthy();
    expect(within(chips).getByText("Pal One")).toBeTruthy();
    search("pal one");
    expect((screen.getByRole("button", { name: /^Pal One @/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Remove Pal One" }));
    expect(within(chips).queryByText("Pal One")).toBeNull();
  });

  it("offers Find @name only for a full valid username that is not a friend", () => {
    render(<Harness />);
    search("ab");
    expect(screen.queryByRole("button", { name: /Find @/ })).toBeNull();
    search("palone");
    expect(screen.queryByRole("button", { name: /Find @/ })).toBeNull();
    search("@newperson");
    expect(screen.getByRole("button", { name: "Find @newperson" })).toBeTruthy();
  });

  it("says no one has that username when the lookup finds nobody", async () => {
    lookup.mockResolvedValue({ message: "No one has that username." });
    render(<Harness />);
    search("nobody1");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Find @nobody1" })));
    expect(screen.getByText("No one has that username.")).toBeTruthy();
    expect(lookup.mock.calls[0][1].get("username")).toBe("nobody1");
  });

  it("sends a request and adds a Pending chip with the explanation line", async () => {
    lookup.mockResolvedValue({ ok: true, person: { id: "u9", displayName: "New Person" }, status: "none" });
    send.mockResolvedValue({ ok: true, status: "sent", message: "Request sent." });
    render(<Harness />);
    search("newperson");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Find @newperson" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send request and tag" })));
    expect(send.mock.calls[0][1].get("personId")).toBe("u9");
    const chips = screen.getByRole("list", { name: "People on this Moment" });
    expect(within(chips).getByText("Pending")).toBeTruthy();
    expect(screen.getByText(/The request stays even if you cancel this Moment/)).toBeTruthy();
  });

  it("gives a normal friend chip when the request is accepted at once, and adds them to the friends", async () => {
    lookup.mockResolvedValue({ ok: true, person: { id: "u9", displayName: "New Person" }, status: "received" });
    respond.mockResolvedValue({ ok: true, status: "accepted", message: "Request accepted." });
    render(<Harness />);
    search("newperson");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Find @newperson" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Accept and tag" })));
    const chips = screen.getByRole("list", { name: "People on this Moment" });
    expect(within(chips).getByText("New Person")).toBeTruthy();
    expect(within(chips).queryByText("Pending")).toBeNull();
    search("newper");
    expect(screen.getByRole("button", { name: /^New Person @/ })).toBeTruthy();
  });

  it("adds no chip and shows the Circle message when sending is refused", async () => {
    lookup.mockResolvedValue({ ok: true, person: { id: "u9", displayName: "New Person" }, status: "none" });
    send.mockResolvedValue({ message: "You have sent a lot of requests. Please try again later." });
    render(<Harness />);
    search("newperson");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Find @newperson" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send request and tag" })));
    expect(screen.getByText(/sent a lot of requests/)).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "People on this Moment" })).queryByText("New Person")).toBeNull();
  });

  it("covers the other lookup outcomes", async () => {
    lookup.mockResolvedValueOnce({ person: { id: "u1", displayName: "Me Myself" }, status: "self" });
    render(<Harness />);
    search("mememe");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Find @mememe" })));
    expect(screen.getByText("That is you.")).toBeTruthy();

    lookup.mockResolvedValueOnce({ ok: true, person: { id: "u8", displayName: "Sent Person" }, status: "sent" });
    search("sentone");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Find @sentone" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Request sent, tag until they accept" })));
    expect(send).not.toHaveBeenCalled();
    expect(within(screen.getByRole("list", { name: "People on this Moment" })).getByText("Pending")).toBeTruthy();

    lookup.mockResolvedValueOnce({ ok: true, person: { id: "u7", displayName: "Old Friend" }, status: "accepted" });
    search("oldone");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Find @oldone" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
    expect(within(screen.getByRole("list", { name: "People on this Moment" })).getByText("Old Friend")).toBeTruthy();
  });

  it("stops at 30 people including you, with the line, and disables the search", () => {
    const many: Chosen[] = Array.from({ length: 29 }, (_, i) => ({ id: `x${i}`, displayName: `Person ${i}`, pending: i % 2 === 0 }));
    render(<Harness initial={many} />);
    expect(screen.getByText("A Moment can have up to 30 people, including you.")).toBeTruthy();
    expect((screen.getByLabelText(/Search your friends/) as HTMLInputElement).disabled).toBe(true);
  });
});

// ---- Photos --------------------------------------------------------------------------------------

const tile = (over: Partial<PhotoTile> & { uid: string }): PhotoTile => ({
  name: `${over.uid}.jpg`,
  status: "ready",
  percent: 100,
  ...over,
});

// happy-dom has no layout, so give each strip item a box: 100 pixels apart, 80 wide.
function stubStripLayout() {
  const rect = (left: number) => ({ x: left, y: 0, left, top: 0, width: 80, height: 80, right: left + 80, bottom: 80, toJSON: () => ({}) }) as DOMRect;
  return vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this.tagName === "LI" ? rect(Array.from(this.parentElement?.children ?? []).indexOf(this) * 100) : rect(0);
  });
}

function renderTiles(tiles: PhotoTile[], selectedUid: string | null = null) {
  const fns = { onSelect: vi.fn(), onAddMore: vi.fn(), onRetry: vi.fn(), onRemove: vi.fn(), onReorder: vi.fn() };
  render(<PhotoTiles tiles={tiles} selectedUid={selectedUid} notice={null} {...fns} />);
  return fns;
}

describe("PhotoTiles (AC-3, AC-14)", () => {
  it("says the status of the selected photo and of each small one in words", () => {
    renderTiles(
      [
        tile({ uid: "a", status: "preparing" }),
        tile({ uid: "b", status: "uploading", percent: 40 }),
        tile({ uid: "c", status: "ready" }),
        tile({ uid: "d", status: "failed", error: "Upload failed. Check your connection and press Retry." }),
      ],
      "b",
    );
    expect(screen.getByText("Photo 2 of 4: Uploading 40%")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
    expect(screen.getByRole("button", { name: "Photo 1, Preparing" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Photo 3, Ready" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Photo 4, Failed" })).toBeTruthy();
  });

  it("selects a photo from the strip, and shows the first by default", () => {
    const { onSelect } = renderTiles([tile({ uid: "a", previewUrl: "blob:a" }), tile({ uid: "b" })]);
    expect(screen.getByAltText("Preview of photo 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Photo 2, Ready" }));
    expect(onSelect).toHaveBeenCalledWith("b");
  });

  it("offers Retry only for a failed selected photo, with Remove", () => {
    const { onRetry, onRemove } = renderTiles([tile({ uid: "a" }), tile({ uid: "d", status: "failed", error: "x" })], "d");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledWith("d");
    fireEvent.click(screen.getByRole("button", { name: "Remove photo 2" }));
    expect(onRemove).toHaveBeenCalledWith("d");
  });

  it("hides Retry on a photo that did not fail", () => {
    renderTiles([tile({ uid: "a" })], "a");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("has no Move earlier or Move later buttons (AC-25)", () => {
    renderTiles([tile({ uid: "a" }), tile({ uid: "b" }), tile({ uid: "c" })], "b");
    expect(screen.queryByRole("button", { name: /Move photo/ })).toBeNull();
    expect(screen.queryByText("Move earlier")).toBeNull();
  });

  it("picks a photo up with Space, moves it with the arrows, drops it, and says each step in words (AC-25)", async () => {
    const spy = stubStripLayout();
    try {
      const { onReorder } = renderTiles([tile({ uid: "a" }), tile({ uid: "b" }), tile({ uid: "c" })], "a");
      const thumb = screen.getByRole("button", { name: "Photo 2, Ready" });
      fireEvent.keyDown(thumb, { code: "Space", key: " " });
      expect(await screen.findByText("Picked up photo 2 of 3.")).toBeTruthy();
      fireEvent.keyDown(document, { code: "ArrowRight", key: "ArrowRight" });
      expect(await screen.findByText("Photo 2 is now position 3 of 3.")).toBeTruthy();
      fireEvent.keyDown(document, { code: "Space", key: " " });
      expect(await screen.findByText("Dropped photo at position 3 of 3.")).toBeTruthy();
      expect(onReorder).toHaveBeenCalledWith("b", 2);
    } finally {
      spy.mockRestore();
    }
  });

  it("puts a picked up photo back with Escape (AC-25)", async () => {
    const spy = stubStripLayout();
    try {
      const { onReorder } = renderTiles([tile({ uid: "a" }), tile({ uid: "b" }), tile({ uid: "c" })], "a");
      fireEvent.keyDown(screen.getByRole("button", { name: "Photo 2, Ready" }), { code: "Space", key: " " });
      expect(await screen.findByText("Picked up photo 2 of 3.")).toBeTruthy();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20)); // dnd-kit listens for keys a moment after pick up
      });
      fireEvent.keyDown(document, { code: "Escape", key: "Escape" });
      expect(await screen.findByText("Move cancelled. Photo 2 is back at position 2 of 3.")).toBeTruthy();
      expect(onReorder).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("does not pick a photo up with Enter, which keeps selecting (AC-25)", () => {
    renderTiles([tile({ uid: "a" }), tile({ uid: "b" })], "a");
    fireEvent.keyDown(screen.getByRole("button", { name: "Photo 2, Ready" }), { code: "Enter", key: "Enter" });
    expect(screen.queryByText(/Picked up photo/)).toBeNull();
  });

  it("cannot pick up the only photo (AC-25)", () => {
    renderTiles([tile({ uid: "a" })], "a");
    fireEvent.keyDown(screen.getByRole("button", { name: "Photo 1, Ready" }), { code: "Space", key: " " });
    expect(screen.queryByText(/Picked up photo/)).toBeNull();
  });

  it("disables Add more at 15 photos", () => {
    renderTiles(Array.from({ length: 15 }, (_, i) => tile({ uid: `p${i}` })));
    expect((screen.getByRole("button", { name: /Add more/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("reorderTiles (AC-25)", () => {
  const ids = (list: PhotoTile[]) => list.map((t) => t.uid).join("");
  const list = [tile({ uid: "a" }), tile({ uid: "b" }), tile({ uid: "c" }), tile({ uid: "d" })];

  it("moves a photo forward and back", () => {
    expect(ids(reorderTiles(list, "a", 2))).toBe("bcad");
    expect(ids(reorderTiles(list, "d", 0))).toBe("dabc");
  });

  it("keeps the same list when nothing changes or the place is out of range", () => {
    expect(reorderTiles(list, "b", 1)).toBe(list);
    expect(reorderTiles(list, "b", 9)).toBe(list);
    expect(reorderTiles(list, "zzz", 0)).toBe(list);
  });

  it("keeps each photo's own data, so the selected photo stays selected by id", () => {
    const moved = reorderTiles(list, "a", 3);
    expect(moved.find((t) => t.uid === "a")).toBe(list[0]);
  });
});

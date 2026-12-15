// @vitest-environment happy-dom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { CreateResult } from "@/app/actions/moments";
import type { FormState } from "@/lib/form-state";
import { NewMoment } from "./new-moment";
import { PeoplePicker, type Chosen } from "./people-picker";
import { isPhotoFile } from "./photo-area";
import { PhotoTiles } from "./photo-tiles";
import { reorderTiles, type PhotoTile } from "./use-photo-uploads";

// Spec 0006 AC-2 to AC-9, AC-14, AC-15, AC-18, AC-19

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));
const create = vi.fn<(input: unknown) => Promise<CreateResult | undefined>>();
const update = vi.fn<(input: unknown) => Promise<CreateResult | undefined>>();
vi.mock("@/app/actions/moments", () => ({
  createMomentAction: (input: unknown) => create(input),
  updateMomentAction: (input: unknown) => update(input),
}));
const lookup = vi.fn<(prev: FormState, data: FormData) => Promise<FormState>>();
const send = vi.fn<(prev: FormState, data: FormData) => Promise<FormState>>();
const respond =
  vi.fn<(prev: FormState, data: FormData) => Promise<FormState>>();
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
  const proto = HTMLDialogElement.prototype as unknown as Record<
    string,
    unknown
  >;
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
  update.mockReset();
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
/** The one screen, with no photos (spec 0014). */
function compose(people = friends) {
  renderNew(people);
}

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.submit(document.querySelector("form")!);
const dateDialog = () =>
  screen.getByRole("dialog", { name: "When was it?", hidden: true });
const search = (value: string) =>
  fireEvent.change(screen.getByLabelText(/Search your friends/), {
    target: { value },
  });
/** Waits past the short typing pause, so the automatic exact lookup has run (spec 0006 AC-8). */
const lookupDone = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 750));
  });

describe("NewMoment one screen (spec 0014 AC-1, AC-5)", () => {
  it("shows the photo area and every field at once, with no steps", () => {
    renderNew();
    expect(screen.getByRole("button", { name: "Add photos" })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Write without photos" }),
    ).toBeNull();
    expect(screen.getByLabelText("Title, optional")).toBeTruthy();
    expect(screen.getByLabelText(/Caption/)).toBeTruthy();
  });

  it("keeps the text when photos are added, and Share waits for them (spec 0006 AC-15)", () => {
    renderNew();
    type("Title, optional", "Beach day");
    const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Choose photos"), {
      target: { files: [file] },
    });
    expect(
      (screen.getByLabelText("Title, optional") as HTMLInputElement).value,
    ).toBe("Beach day");
    expect(screen.getByRole("button", { name: "Add photos" })).toBeTruthy();
    expect(
      screen.getByText("Share is waiting for your photos to finish."),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Share Moment",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
});

describe("drop to add photos (spec 0014 AC-6)", () => {
  const dropEvent = (type: string, files: File[] = []) => {
    const event = new Event(type, {
      cancelable: true,
      bubbles: true,
    }) as DragEvent;
    Object.defineProperty(event, "dataTransfer", {
      value: { types: ["Files"], files },
    });
    return event;
  };

  it("adds dropped images, cancels the browser's own handling, and says when files were not photos", () => {
    renderNew();
    const over = dropEvent("dragenter");
    act(() => {
      window.dispatchEvent(over);
    });
    expect(over.defaultPrevented).toBe(true);
    expect(screen.getByText("Drop to add photos")).toBeTruthy();
    const drop = dropEvent("drop", [
      new File(["x"], "a.jpg", { type: "image/jpeg" }),
      new File(["y"], "notes.txt", { type: "text/plain" }),
    ]);
    act(() => {
      window.dispatchEvent(drop);
    });
    expect(drop.defaultPrevented).toBe(true);
    expect(screen.queryByText("Drop to add photos")).toBeNull();
    expect(screen.getByRole("list", { name: "Your photos" })).toBeTruthy();
    expect(screen.getByText("Only photos can be added.")).toBeTruthy();
  });

  it("treats a typeless .heic file as a photo, and ignores drags that carry no files", () => {
    expect(isPhotoFile(new File(["x"], "IMG_1.HEIC", { type: "" }))).toBe(true);
    expect(isPhotoFile(new File(["x"], "doc.pdf", { type: "" }))).toBe(false);
    renderNew();
    const text = new Event("drop", { cancelable: true }) as DragEvent;
    Object.defineProperty(text, "dataTransfer", {
      value: { types: ["text/plain"], files: [] },
    });
    act(() => {
      window.dispatchEvent(text);
    });
    expect(text.defaultPrevented).toBe(false);
  });

  it("stops listening when the page goes away", () => {
    const { unmount } = renderNew();
    unmount();
    const drop = dropEvent("drop", [
      new File(["x"], "a.jpg", { type: "image/jpeg" }),
    ]);
    window.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(false);
  });
});

describe("minimum content and the optional title (spec 0014 AC-2, AC-3)", () => {
  it("disables Share with a line saying why until there is a photo, a title or a caption", () => {
    compose();
    expect(
      (
        screen.getByRole("button", {
          name: "Share Moment",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      screen.getByText("Add a photo, a title or a caption to share."),
    ).toBeTruthy();
    submit();
    expect(create).not.toHaveBeenCalled();
    type(/Caption/, "  ");
    expect(
      (
        screen.getByRole("button", {
          name: "Share Moment",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    type(/Caption/, "Just words");
    expect(
      (
        screen.getByRole("button", {
          name: "Share Moment",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    type(/Caption/, "");
    type("Title, optional", "Only a title");
    expect(
      (
        screen.getByRole("button", {
          name: "Share Moment",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("shows the date hint always, and what a partial date will save", () => {
    compose();
    fireEvent.click(
      screen.getByRole("button", { name: /Date: 9 November 2026/ }),
    );
    const dialog = dateDialog();
    expect(
      within(dialog).getByText(
        /Not sure of the exact day\? Choose just a year or a month\./,
      ),
    ).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText(/Month/), {
      target: { value: "" },
    });
    expect(
      within(dialog).getByText("Leave blank if you only know the year."),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(
      screen.getByText(/Year only\. No month or day is saved\./),
    ).toBeTruthy();
  });
});

describe("NewMoment title, caption and date (AC-4 to AC-6)", () => {
  it("blocks an over long title and caption without cutting them", () => {
    compose();
    type("Title, optional", "x".repeat(121));
    expect(
      (screen.getByLabelText("Title, optional") as HTMLInputElement).value,
    ).toHaveLength(121);
    expect(screen.getByText("Use 120 characters or fewer.")).toBeTruthy();
    type("Title, optional", "ok");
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
    expect(
      screen.getByRole("button", { name: /Date: 9 November 2026/ }),
    ).toBeTruthy();
  });

  it("opens a dialog to change the date, with a Today button that reads the clock again", () => {
    compose();
    fireEvent.click(
      screen.getByRole("button", { name: /Date: 9 November 2026/ }),
    );
    const dialog = dateDialog();
    fireEvent.change(within(dialog).getByLabelText("Year"), {
      target: { value: "1998" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Month/), {
      target: { value: "6" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Day/), {
      target: { value: "15" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(
      screen.getByRole("button", { name: /Date: 15 June 1998/ }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Date: 15 June 1998/ }));
    fireEvent.click(
      within(dateDialog()).getByRole("button", { name: "Today" }),
    );
    expect(
      screen.getByRole("button", { name: /Date: 9 November 2026/ }),
    ).toBeTruthy();
  });

  it("keeps the day the page started with after midnight, until Today is pressed", () => {
    compose();
    vi.setSystemTime(new Date(2026, 10, 10, 0, 5, 0));
    expect(
      screen.getByRole("button", { name: /Date: 9 November 2026/ }),
    ).toBeTruthy();
  });

  it("blocks Share for a year out of range, and says so", () => {
    compose();
    type("Title, optional", "Old");
    fireEvent.click(
      screen.getByRole("button", { name: /Date: 9 November 2026/ }),
    );
    fireEvent.change(within(dateDialog()).getByLabelText("Year"), {
      target: { value: "1849" },
    });
    expect(
      screen.getByText("Enter a year from 1850 to 2100 to share."),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Share Moment",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
});

describe("NewMoment sharing (AC-10, AC-17, AC-18)", () => {
  it("sends the typed values, the date and the tagged people", async () => {
    create.mockResolvedValue(undefined);
    compose();
    type("Title, optional", "Beach day");
    type(/Caption/, "Sunny");
    type(/Place/, "Goa");
    search("pal two");
    fireEvent.click(screen.getByRole("option", { name: /^Pal Two @/ }));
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
    type("Title, optional", "Beach day");
    await act(async () => submit());
    await act(async () => submit());
    expect(create).toHaveBeenCalledTimes(1);
    await act(async () => finish(undefined));
  });

  it("shares words only with an empty title (spec 0014 AC-2, AC-3)", async () => {
    create.mockResolvedValue(undefined);
    compose();
    type(/Caption/, "Just words");
    await act(async () => submit());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "",
        story: "Just words",
        keepsakes: [],
      }),
    );
  });

  it("locks the fields and Cancel while sharing, and shows Sharing (spec 0014 AC-11)", async () => {
    let finish: (value: CreateResult | undefined) => void = () => undefined;
    create.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    compose();
    type("Title, optional", "Beach day");
    await act(async () => submit());
    expect(
      (document.querySelector("fieldset") as HTMLFieldSetElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByRole("button", { name: /Sharing/ })).toBeTruthy();
    await act(async () =>
      finish({ status: "error", message: "Could not share." }),
    );
    expect(
      (document.querySelector("fieldset") as HTMLFieldSetElement).disabled,
    ).toBe(false);
    expect(screen.getByRole("alert").textContent).toContain("Could not share.");
  });

  it("shows a field refusal under the field and other refusals in the banner (spec 0014 AC-12)", async () => {
    create.mockResolvedValue({
      status: "error",
      message: "Please check the form.",
      fields: { place: "Too long." },
    });
    compose();
    type(/Caption/, "Words");
    await act(async () => submit());
    expect(screen.getByText("Too long.")).toBeTruthy();
    create.mockResolvedValue({
      status: "error",
      message: "Add a photo, a title or a caption to share.",
    });
    await act(async () => submit());
    expect(screen.getByRole("alert").textContent).toContain("Add a photo");
  });

  it("keeps the page and shows a sign in link in a new tab when the session ended", async () => {
    create.mockResolvedValue({ status: "signed_out" });
    compose();
    type("Title, optional", "Beach day");
    await act(async () => submit());
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(
      (screen.getByLabelText("Title, optional") as HTMLInputElement).value,
    ).toBe("Beach day");
  });

  it("treats an unexpected HTML reply as signed out", async () => {
    create.mockRejectedValue(
      new Error("An unexpected response was received from the server."),
    );
    compose();
    type("Title, optional", "Beach day");
    await act(async () => submit());
    expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
  });

  it("marks a person the server refused and shows its message", async () => {
    create.mockResolvedValue({
      status: "error",
      message:
        "One of the people you tagged can't be added any more. Remove them and share again.",
      badPeople: ["u2"],
    });
    compose();
    type("Title, optional", "Beach day");
    search("palone");
    fireEvent.click(screen.getByRole("option", { name: /^Pal One @/ }));
    await act(async () => submit());
    expect(
      screen.getAllByText(/can't be added any more/i).length,
    ).toBeGreaterThan(0);
  });
});

describe("leave guard (AC-19)", () => {
  it("asks before closing the tab once something is added, not before", () => {
    compose();
    const clean = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    type("Title, optional", "x");
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it("asks when only the date was changed", () => {
    compose();
    fireEvent.click(
      screen.getByRole("button", { name: /Date: 9 November 2026/ }),
    );
    fireEvent.change(within(dateDialog()).getByLabelText("Year"), {
      target: { value: "1998" },
    });
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it("Cancel leaves at once when clean, and asks first when something is added", () => {
    compose();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(push).toHaveBeenCalledWith("/");

    push.mockReset();
    type("Title, optional", "x");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(push).toHaveBeenCalledWith("/");
  });
});

// ---- People picker -----------------------------------------------------------------------------

function Harness({
  initial = [] as Chosen[],
  people = friends,
}: {
  initial?: Chosen[];
  people?: typeof friends;
}) {
  const [value, setValue] = useState<Chosen[]>(initial);
  return (
    <PeoplePicker me={me} friends={people} value={value} onChange={setValue} />
  );
}

describe("PeoplePicker keyboard (search, pick and add without the mouse)", () => {
  const searchBox = () => screen.getByLabelText(/Search your friends/);

  it("Enter picks the first match and keeps the focus in the box, without submitting the Moment", () => {
    compose();
    search("pal");
    fireEvent.keyDown(searchBox(), { key: "Enter" });
    expect(screen.getByRole("button", { name: "Remove Pal One" })).toBeTruthy();
    expect((searchBox() as HTMLInputElement).value).toBe("");
    expect(create).not.toHaveBeenCalled();
  });

  it("the arrows move the highlight, Enter picks it, and Escape clears the search", () => {
    compose();
    search("pal");
    fireEvent.keyDown(searchBox(), { key: "ArrowDown" });
    expect(
      screen
        .getByRole("option", { name: /^Pal Two @/ })
        .getAttribute("aria-selected"),
    ).toBe("true");
    fireEvent.keyDown(searchBox(), { key: "Enter" });
    expect(screen.getByRole("button", { name: "Remove Pal Two" })).toBeTruthy();
    search("zzz");
    fireEvent.keyDown(searchBox(), { key: "Escape" });
    expect((searchBox() as HTMLInputElement).value).toBe("");
  });

  it("shows an unknown username as a row by itself, and Enter sends the request and tags them", async () => {
    lookup.mockResolvedValue({
      ok: true,
      status: "none",
      person: { id: "u9", displayName: "New Person" },
    });
    send.mockResolvedValue({ ok: true, status: "sent" });
    compose();
    search("newperson");
    await lookupDone();
    expect(
      screen
        .getByRole("option", { name: /Send request and tag/ })
        .getAttribute("aria-selected"),
    ).toBe("true");
    await act(async () => {
      fireEvent.keyDown(searchBox(), { key: "Enter" });
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Pending")).toBeTruthy();
  });

  it("adds someone who is already a friend in the same step as the lookup", async () => {
    lookup.mockResolvedValue({
      ok: true,
      status: "accepted",
      person: { id: "u9", displayName: "Late Friend" },
    });
    compose();
    search("latefriend");
    await lookupDone();
    expect(
      screen.getByRole("button", { name: "Remove Late Friend" }),
    ).toBeTruthy();
  });
});

describe("PeoplePicker (AC-7 to AC-9)", () => {
  it("filters friends by name or username, ignores case and a leading @", () => {
    render(<Harness />);
    search("@PALTW");
    expect(screen.getByRole("option", { name: /^Pal Two @/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Pal One/ })).toBeNull();
    search("one");
    expect(screen.getByRole("option", { name: /^Pal One @/ })).toBeTruthy();
  });

  it("lists nobody until something is typed", () => {
    render(<Harness />);
    expect(screen.queryByRole("button", { name: /Pal One/ })).toBeNull();
  });

  it("adds a removable chip, always shows You, and never lists a person twice", () => {
    render(<Harness />);
    search("pal");
    fireEvent.click(screen.getByRole("option", { name: /^Pal One @/ }));
    const chips = screen.getByRole("list", { name: "People on this Moment" });
    expect(within(chips).getByText("You")).toBeTruthy();
    expect(within(chips).getByText("Pal One")).toBeTruthy();
    search("pal one");
    expect(
      screen
        .getByRole("option", { name: /^Pal One @/ })
        .getAttribute("aria-disabled"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Remove Pal One" }));
    expect(within(chips).queryByText("Pal One")).toBeNull();
  });

  it("looks a name up by itself, only for a full valid username that matches none of your friends", async () => {
    lookup.mockResolvedValue({ message: "No one has that username." });
    render(<Harness />);
    search("ab");
    await lookupDone();
    search("palone");
    await lookupDone();
    expect(lookup).not.toHaveBeenCalled();
    expect(screen.queryByRole("option", { name: /Find @/ })).toBeNull();
    search("@newperson");
    await lookupDone();
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(lookup.mock.calls[0][1].get("username")).toBe("newperson");
  });

  it("says no one has that username when the lookup finds nobody", async () => {
    lookup.mockResolvedValue({ message: "No one has that username." });
    render(<Harness />);
    search("nobody1");
    await lookupDone();
    expect(screen.getByText("No one has that username.")).toBeTruthy();
    expect(lookup.mock.calls[0][1].get("username")).toBe("nobody1");
  });

  it("sends a request and adds a Pending chip with the explanation line", async () => {
    lookup.mockResolvedValue({
      ok: true,
      person: { id: "u9", displayName: "New Person" },
      status: "none",
    });
    send.mockResolvedValue({
      ok: true,
      status: "sent",
      message: "Request sent.",
    });
    render(<Harness />);
    search("newperson");
    await lookupDone();
    await act(async () =>
      fireEvent.click(
        screen.getByRole("option", { name: /Send request and tag/ }),
      ),
    );
    expect(send.mock.calls[0][1].get("personId")).toBe("u9");
    const chips = screen.getByRole("list", { name: "People on this Moment" });
    expect(within(chips).getByText("Pending")).toBeTruthy();
    expect(
      screen.getByText(/The request stays even if you cancel this Moment/),
    ).toBeTruthy();
  });

  it("gives a normal friend chip when the request is accepted at once, and adds them to the friends", async () => {
    lookup.mockResolvedValue({
      ok: true,
      person: { id: "u9", displayName: "New Person" },
      status: "received",
    });
    respond.mockResolvedValue({
      ok: true,
      status: "accepted",
      message: "Request accepted.",
    });
    render(<Harness />);
    search("newperson");
    await lookupDone();
    await act(async () =>
      fireEvent.click(screen.getByRole("option", { name: /Accept and tag/ })),
    );
    const chips = screen.getByRole("list", { name: "People on this Moment" });
    expect(within(chips).getByText("New Person")).toBeTruthy();
    expect(within(chips).queryByText("Pending")).toBeNull();
    search("newper");
    expect(screen.getByRole("option", { name: /^New Person @/ })).toBeTruthy();
  });

  it("adds no chip and shows the Circle message when sending is refused", async () => {
    lookup.mockResolvedValue({
      ok: true,
      person: { id: "u9", displayName: "New Person" },
      status: "none",
    });
    send.mockResolvedValue({
      message: "You have sent a lot of requests. Please try again later.",
    });
    render(<Harness />);
    search("newperson");
    await lookupDone();
    await act(async () =>
      fireEvent.click(
        screen.getByRole("option", { name: /Send request and tag/ }),
      ),
    );
    expect(screen.getByText(/sent a lot of requests/)).toBeTruthy();
    expect(
      within(
        screen.getByRole("list", { name: "People on this Moment" }),
      ).queryByText("New Person"),
    ).toBeNull();
  });

  it("covers the other lookup outcomes", async () => {
    lookup.mockResolvedValueOnce({
      person: { id: "u1", displayName: "Me Myself" },
      status: "self",
    });
    render(<Harness />);
    search("mememe");
    await lookupDone();
    expect(screen.getByText("That is you.")).toBeTruthy();

    lookup.mockResolvedValueOnce({
      ok: true,
      person: { id: "u8", displayName: "Sent Person" },
      status: "sent",
    });
    search("sentone");
    await lookupDone();
    await act(async () =>
      fireEvent.click(
        screen.getByRole("option", {
          name: /Request sent, tag until they accept/,
        }),
      ),
    );
    expect(send).not.toHaveBeenCalled();
    expect(
      within(
        screen.getByRole("list", { name: "People on this Moment" }),
      ).getByText("Pending"),
    ).toBeTruthy();

    lookup.mockResolvedValueOnce({
      ok: true,
      person: { id: "u7", displayName: "Old Friend" },
      status: "accepted",
    });
    search("oldone");
    await lookupDone();
    // Already a friend: added in the same step as the lookup.
    expect(
      within(
        screen.getByRole("list", { name: "People on this Moment" }),
      ).getByText("Old Friend"),
    ).toBeTruthy();
  });

  it("stops at 30 people including you, with the line, and disables the search", () => {
    const many: Chosen[] = Array.from({ length: 29 }, (_, i) => ({
      id: `x${i}`,
      displayName: `Person ${i}`,
      pending: i % 2 === 0,
    }));
    render(<Harness initial={many} />);
    expect(
      screen.getByText("A Moment can have up to 30 people, including you."),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText(/Search your friends/) as HTMLInputElement)
        .disabled,
    ).toBe(true);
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
  const rect = (left: number) =>
    ({
      x: left,
      y: 0,
      left,
      top: 0,
      width: 80,
      height: 80,
      right: left + 80,
      bottom: 80,
      toJSON: () => ({}),
    }) as DOMRect;
  return vi
    .spyOn(Element.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: Element) {
      return this.tagName === "LI"
        ? rect(
            Array.from(this.parentElement?.children ?? []).indexOf(this) * 100,
          )
        : rect(0);
    });
}

function renderTiles(tiles: PhotoTile[], selectedUid: string | null = null) {
  const fns = {
    onSelect: vi.fn(),
    onAddMore: vi.fn(),
    onRetry: vi.fn(),
    onRemove: vi.fn(),
    onReorder: vi.fn(),
  };
  render(
    <PhotoTiles
      tiles={tiles}
      selectedUid={selectedUid}
      notice={null}
      {...fns}
    />,
  );
  return fns;
}

describe("PhotoTiles (AC-3, AC-14)", () => {
  it("says the status of the selected photo and of each small one in words", () => {
    renderTiles(
      [
        tile({ uid: "a", status: "preparing" }),
        tile({ uid: "b", status: "uploading", percent: 40 }),
        tile({ uid: "c", status: "ready" }),
        tile({
          uid: "d",
          status: "failed",
          error: "Upload failed. Check your connection and press Retry.",
        }),
      ],
      "b",
    );
    expect(screen.getByText("Photo 2 of 4: Uploading 40%")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "40",
    );
    expect(
      screen.getByRole("button", { name: "Photo 1, Preparing" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Photo 3, Ready" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Photo 4, Failed" }),
    ).toBeTruthy();
  });

  it("selects a photo from the strip, and shows the first by default", () => {
    const { onSelect } = renderTiles([
      tile({ uid: "a", previewUrl: "blob:a" }),
      tile({ uid: "b" }),
    ]);
    expect(screen.getByAltText("Preview of photo 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Photo 2, Ready" }));
    expect(onSelect).toHaveBeenCalledWith("b");
  });

  it("offers Retry only for a failed selected photo, with Remove", () => {
    const { onRetry, onRemove } = renderTiles(
      [tile({ uid: "a" }), tile({ uid: "d", status: "failed", error: "x" })],
      "d",
    );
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
    renderTiles(
      [tile({ uid: "a" }), tile({ uid: "b" }), tile({ uid: "c" })],
      "b",
    );
    expect(screen.queryByRole("button", { name: /Move photo/ })).toBeNull();
    expect(screen.queryByText("Move earlier")).toBeNull();
  });

  it("picks a photo up with Space, moves it with the arrows, drops it, and says each step in words (AC-25)", async () => {
    const spy = stubStripLayout();
    try {
      const { onReorder } = renderTiles(
        [tile({ uid: "a" }), tile({ uid: "b" }), tile({ uid: "c" })],
        "a",
      );
      const thumb = screen.getByRole("button", { name: "Photo 2, Ready" });
      fireEvent.keyDown(thumb, { code: "Space", key: " " });
      expect(await screen.findByText("Picked up photo 2 of 3.")).toBeTruthy();
      fireEvent.keyDown(document, { code: "ArrowRight", key: "ArrowRight" });
      expect(
        await screen.findByText("Photo 2 is now position 3 of 3."),
      ).toBeTruthy();
      fireEvent.keyDown(document, { code: "Space", key: " " });
      expect(
        await screen.findByText("Dropped photo at position 3 of 3."),
      ).toBeTruthy();
      expect(onReorder).toHaveBeenCalledWith("b", 2);
    } finally {
      spy.mockRestore();
    }
  });

  it("puts a picked up photo back with Escape (AC-25)", async () => {
    const spy = stubStripLayout();
    try {
      const { onReorder } = renderTiles(
        [tile({ uid: "a" }), tile({ uid: "b" }), tile({ uid: "c" })],
        "a",
      );
      fireEvent.keyDown(
        screen.getByRole("button", { name: "Photo 2, Ready" }),
        { code: "Space", key: " " },
      );
      expect(await screen.findByText("Picked up photo 2 of 3.")).toBeTruthy();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20)); // dnd-kit listens for keys a moment after pick up
      });
      fireEvent.keyDown(document, { code: "Escape", key: "Escape" });
      expect(
        await screen.findByText(
          "Move cancelled. Photo 2 is back at position 2 of 3.",
        ),
      ).toBeTruthy();
      expect(onReorder).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("does not pick a photo up with Enter, which keeps selecting (AC-25)", () => {
    renderTiles([tile({ uid: "a" }), tile({ uid: "b" })], "a");
    fireEvent.keyDown(screen.getByRole("button", { name: "Photo 2, Ready" }), {
      code: "Enter",
      key: "Enter",
    });
    expect(screen.queryByText(/Picked up photo/)).toBeNull();
  });

  it("cannot pick up the only photo (AC-25)", () => {
    renderTiles([tile({ uid: "a" })], "a");
    fireEvent.keyDown(screen.getByRole("button", { name: "Photo 1, Ready" }), {
      code: "Space",
      key: " ",
    });
    expect(screen.queryByText(/Picked up photo/)).toBeNull();
  });

  it("disables the Add photos tile at 15 photos (spec 0014 AC-7)", () => {
    renderTiles(Array.from({ length: 15 }, (_, i) => tile({ uid: `p${i}` })));
    expect(
      (screen.getByRole("button", { name: "Add photos" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});

describe("reorderTiles (AC-25)", () => {
  const ids = (list: PhotoTile[]) => list.map((t) => t.uid).join("");
  const list = [
    tile({ uid: "a" }),
    tile({ uid: "b" }),
    tile({ uid: "c" }),
    tile({ uid: "d" }),
  ];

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

describe("NewMoment edit mode", () => {
  const existingPhotos: PhotoTile[] = [
    {
      uid: "k1",
      name: "Photo 1",
      status: "ready",
      percent: 100,
      previewUrl: "https://s/1.jpg",
      stripUrl: "https://s/1-thumb.jpg",
      width: 800,
      height: 600,
      bytes: 1000,
      key: "moments/m1/00000000-0000-4000-8000-000000000001.jpg",
      thumbKey: "moments/m1/00000000-0000-4000-8000-000000000001-thumb.jpg",
    },
    {
      uid: "k2",
      name: "Photo 2",
      status: "ready",
      percent: 100,
      previewUrl: "https://s/2.jpg",
      stripUrl: "https://s/2-thumb.jpg",
      width: 800,
      height: 600,
      bytes: 1200,
      key: "moments/m1/00000000-0000-4000-8000-000000000002.jpg",
      thumbKey: "moments/m1/00000000-0000-4000-8000-000000000002-thumb.jpg",
    },
  ];

  function renderEdit(
    over: Partial<React.ComponentProps<typeof NewMoment>["initial"]> = {},
  ) {
    return render(
      <NewMoment
        momentId="m1"
        token="t"
        me={me}
        friends={friends}
        initial={{
          title: "Old title",
          story: "Old story",
          eventDate: "2020-05-09",
          place: "Pune",
          people: [{ id: "u2", displayName: "Pal One", pending: false }],
          photos: existingPhotos,
          ...over,
        }}
      />,
    );
  }

  it("pre-fills existing Moment fields, photos, and people", () => {
    renderEdit();
    expect(screen.getByRole("heading", { name: "Edit Moment" })).toBeTruthy();
    expect(
      (screen.getByLabelText("Title, optional") as HTMLInputElement).value,
    ).toBe("Old title");
    expect(
      (screen.getByLabelText(/Caption/) as HTMLTextAreaElement).value,
    ).toBe("Old story");
    expect(
      (screen.getByLabelText("Place, optional") as HTMLInputElement).value,
    ).toBe("Pune");
    expect(
      screen.getByRole("button", { name: /Date: 9 May 2020/ }),
    ).toBeTruthy();
    expect(screen.getByText("2 of 15")).toBeTruthy();
    expect(screen.getByText("With Pal One")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeTruthy();
  });

  it("submits edited fields and remaining photos via updateMomentAction", async () => {
    update.mockResolvedValue(undefined);
    renderEdit();
    type("Title, optional", "Updated title");
    type(/Caption/, "Updated story");
    fireEvent.click(screen.getByRole("button", { name: "Remove photo 1" }));
    expect(screen.getByText("1 of 15")).toBeTruthy();
    await act(async () => submit());
    expect(create).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "m1",
        token: "t",
        title: "Updated title",
        story: "Updated story",
        place: "Pune",
        year: "2020",
        month: "5",
        day: "9",
        companionIds: ["u2"],
        keepsakes: [
          expect.objectContaining({
            key: existingPhotos[1].key,
            thumbKey: existingPhotos[1].thumbKey,
          }),
        ],
      }),
    );
  });

  it("leaves cleanly when unchanged, and asks to discard when edited", () => {
    renderEdit();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(push).toHaveBeenCalledWith("/moments/m1", {
      transitionTypes: ["nav-back"],
    });

    push.mockReset();
    type("Title, optional", "Changed");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(push).toHaveBeenCalledWith("/moments/m1", {
      transitionTypes: ["nav-back"],
    });
  });

  it("keeps edits and asks to press Save changes again when signed out", async () => {
    update.mockResolvedValue({ status: "signed_out" });
    renderEdit();
    type("Title, optional", "Still here");
    await act(async () => submit());
    expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(screen.getByText(/press Save changes again/)).toBeTruthy();
    expect(
      (screen.getByLabelText("Title, optional") as HTMLInputElement).value,
    ).toBe("Still here");
  });
});

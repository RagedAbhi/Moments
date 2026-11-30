// @vitest-environment happy-dom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddEchoResult, DeleteEchoResult, PrepareEchoResult } from "@/app/actions/echoes";
import { ToastProvider } from "@/components/ui/toast";
import type { EchoView } from "@/lib/data/moments";
import { EchoComposer, mentionQuery } from "./echo-composer";
import { EchoesSection } from "./echoes-section";
import { dirtyCount } from "./leave-guard";

// Spec 0009 AC-1, AC-3, AC-8, AC-10, AC-12. Spec 0010 AC-12 to AC-15 (the Echo field).

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));
const add = vi.fn<(input: unknown) => Promise<AddEchoResult>>();
const prepare = vi.fn<(momentId: string) => Promise<PrepareEchoResult>>();
const del = vi.fn<(momentId: string, echoId: string) => Promise<DeleteEchoResult>>();
vi.mock("@/app/actions/echoes", () => ({
  addEchoAction: (input: unknown) => add(input),
  prepareEchoAction: (m: string) => prepare(m),
  deleteEchoAction: (m: string, e: string) => del(m, e),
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

const people = [
  { id: "u3", displayName: "Cara Cole", username: "cara" },
  { id: "u4", displayName: "Dan Dee", username: "dan" },
];

beforeEach(() => {
  add.mockReset();
  prepare.mockReset();
  del.mockReset();
  refresh.mockReset();
  prepare.mockResolvedValue({ status: "ok", echoId: "e1", people });
});

const preview = (n = 1) => ({ echoCount: n, latestEchoes: [] });
const onAdded = vi.fn();

function composer(over: Partial<React.ComponentProps<typeof EchoComposer>> = {}) {
  onAdded.mockReset();
  return render(
    <ToastProvider>
      <EchoComposer momentId="m1" authorName="Ana" variant="inline" onAdded={onAdded} {...over} />
    </ToastProvider>,
  );
}

const field = () => screen.getByRole("combobox", { name: "Add an Echo" }) as HTMLTextAreaElement;
const share = () => screen.getByRole("button", { name: /Share|Sharing/ }) as HTMLButtonElement;
const type = (text: string) => fireEvent.change(field(), { target: { value: text, selectionStart: text.length } });
const focus = async () => {
  await act(async () => {
    fireEvent.focus(field());
  });
};

describe("the Echo field (spec 0010 AC-12, AC-13)", () => {
  it("asks the server for its id and people only when first focused, and only once", async () => {
    composer();
    expect(prepare).not.toHaveBeenCalled();
    expect(share().disabled).toBe(true);
    await focus();
    await focus();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(prepare).toHaveBeenCalledWith("m1");
  });

  it("keeps Share disabled with a reason until ready and until there are words", async () => {
    let resolve!: (r: PrepareEchoResult) => void;
    prepare.mockReturnValue(new Promise((r) => (resolve = r)));
    composer();
    await focus();
    type("It rained");
    expect(share().disabled).toBe(true);
    expect(screen.getByText("Getting ready...")).toBeTruthy();
    await act(async () => resolve({ status: "ok", echoId: "e1", people }));
    expect(share().disabled).toBe(false);
    type("");
    expect(share().disabled).toBe(true);
    expect(screen.getByText("Write something to share your Echo.")).toBeTruthy();
  });

  it("shows Try again when preparing fails, keeps the words, and works after a retry", async () => {
    prepare.mockResolvedValueOnce({ status: "error", message: "We could not get the Echo box ready. Please try again." });
    composer();
    type("Some words");
    await focus();
    expect(screen.getByText("We could not get the Echo box ready. Please try again.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(field().value).toBe("Some words");
    expect(share().disabled).toBe(false);
  });

  it("shows the remaining count from 200 left and blocks Share over the limit without cutting anything", async () => {
    composer();
    await focus();
    type("x".repeat(1700));
    expect(screen.queryByText(/characters left/)).toBeNull();
    type("x".repeat(1800));
    expect(screen.getByText("200 characters left.")).toBeTruthy();
    type("x".repeat(2003));
    expect(screen.getByText("3 characters over the limit.")).toBeTruthy();
    expect(share().disabled).toBe(true);
    expect(field().value).toHaveLength(2003);
  });
});

describe("mentions with @ (spec 0010 AC-14)", () => {
  it("finds an @ at the start or after a space only", () => {
    expect(mentionQuery("@an", 3)).toEqual({ start: 0, query: "an" });
    expect(mentionQuery("hi @an", 6)).toEqual({ start: 3, query: "an" });
    expect(mentionQuery("mail@an", 7)).toBeNull();
    expect(mentionQuery("hi @an there", 12)).toBeNull();
  });

  it("opens a list, filters at once, chooses with the keyboard, and turns the choice into a chip", async () => {
    composer();
    await focus();
    type("hello @");
    const list = screen.getByRole("listbox", { name: "People to mention" });
    expect(within(list).getAllByRole("option")).toHaveLength(2);
    type("hello @DAN");
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(1);
    type("hello @");
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(field().value).toBe("hello ");
    expect(screen.getByRole("button", { name: "Remove Dan Dee" })).toBeTruthy();
    expect(screen.getByText(/Mentioned people can read this whole Moment/)).toBeTruthy();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes the list with Escape or a click outside", async () => {
    composer();
    await focus();
    type("@");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    type("@c");
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("says there is no one to mention when the server sent nobody", async () => {
    prepare.mockResolvedValue({ status: "ok", echoId: "e1", people: [] });
    composer();
    await focus();
    type("@");
    expect(screen.getByText("There is no one to mention yet.")).toBeTruthy();
  });

  it("stops at 10 chips with a notice", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, displayName: `Pal ${i}`, username: `pal${i}` }));
    prepare.mockResolvedValue({ status: "ok", echoId: "e1", people: many });
    composer();
    await focus();
    for (let i = 0; i < 10; i += 1) {
      type("@pal" + i);
      fireEvent.keyDown(field(), { key: "Enter" });
    }
    type("@pal11");
    expect(screen.getByText("An Echo can mention up to 10 people.")).toBeTruthy();
  });
});

describe("sharing (spec 0010 AC-15)", () => {
  it("shares with Ctrl+Enter, clears the field, says Echo added and takes the next id", async () => {
    add.mockResolvedValue({ status: "ok", nextId: "e2", preview: preview(4) });
    composer();
    await focus();
    type("Hello");
    await act(async () => {
      fireEvent.keyDown(field(), { key: "Enter", ctrlKey: true });
    });
    expect(add).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("");
    expect(screen.getByText("Echo added")).toBeTruthy();
    expect(onAdded).toHaveBeenCalledWith(preview(4));

    add.mockResolvedValue({ status: "ok", nextId: "e3", preview: preview(5) });
    type("More");
    await act(async () => {
      fireEvent.click(share());
    });
    expect(add).toHaveBeenLastCalledWith({ momentId: "m1", id: "e2", text: "More", mentionIds: [] });
  });

  it("sends a chosen mention", async () => {
    add.mockResolvedValue({ status: "ok", nextId: "e2", preview: preview() });
    composer();
    await focus();
    type("Hi @car");
    fireEvent.keyDown(field(), { key: "Enter" });
    await act(async () => {
      fireEvent.click(share());
    });
    expect(add).toHaveBeenCalledWith({ momentId: "m1", id: "e1", text: "Hi ", mentionIds: ["u3"] });
  });

  it("replaces the field with the 100 Echoes line, or the former friend line, when there is no next id", async () => {
    add.mockResolvedValue({ status: "ok", nextId: null, preview: preview(100) });
    const first = composer();
    await focus();
    type("Last");
    await act(async () => {
      fireEvent.click(share());
    });
    expect(screen.getByText("This Moment has 100 Echoes, the most it can hold.")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    first.unmount();

    add.mockResolvedValue({ status: "ok", nextId: null, preview: preview(7) });
    composer();
    await focus();
    type("Last");
    await act(async () => {
      fireEvent.click(share());
    });
    expect(screen.getByText(/you can only add Echoes and likes while you are friends with Ana/)).toBeTruthy();
  });

  it("marks a person who can no longer be mentioned and keeps what was typed", async () => {
    add.mockResolvedValue({
      status: "error",
      message: "One of the people you mentioned can't be mentioned any more. Remove them and share again.",
      fields: { mentions: "x" },
      badPeople: ["u3"],
    });
    composer();
    await focus();
    type("It rained @car");
    fireEvent.keyDown(field(), { key: "Enter" });
    await act(async () => {
      fireEvent.click(share());
    });
    expect(screen.getByText("You can no longer mention Cara Cole.")).toBeTruthy();
    expect(field().value).toBe("It rained ");
  });

  it("shows a gone line when the Moment was deleted", async () => {
    add.mockResolvedValue({ status: "gone" });
    composer();
    await focus();
    type("Hello");
    await act(async () => {
      fireEvent.click(share());
    });
    expect(screen.getByText("This Moment is no longer available.")).toBeTruthy();
  });

  it("shows a sign in link when the session ended, and keeps the words", async () => {
    add.mockResolvedValue({ status: "signed_out" });
    composer();
    await focus();
    type("It rained all day");
    await act(async () => {
      fireEvent.click(share());
    });
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("target")).toBe("_blank");
    expect(field().value).toBe("It rained all day");
  });

  it("uses one registry and one beforeunload listener, and asks only with unsent content", async () => {
    const event = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const one = composer();
    expect(event()).toBe(false);
    type("Unsent");
    expect(event()).toBe(true);
    expect(dirtyCount()).toBe(1);
    one.unmount();
    expect(event()).toBe(false);
    expect(dirtyCount()).toBe(0);
  });
});

const person = (id: string, displayName: string) => ({ id, displayName });
const echo = (over: Partial<EchoView> & { id: string }): EchoView => ({
  author: person("u2", "Ben Bell"),
  text: "Line one\nLine two",
  mentions: [],
  likedBy: [],
  keepsakes: [],
  createdAt: new Date("2026-11-09T18:30:00Z"),
  ...over,
});

function section(
  over: Partial<React.ComponentProps<typeof EchoesSection>> = {},
) {
  return render(
    <ToastProvider>
      <EchoesSection
        momentId="m1"
        momentAuthorId="u1"
        authorName="Ana"
        echoes={[]}
        viewerId="u2"
        viewerName="Ben Bell"
        access="can_add"
        {...over}
      />
    </ToastProvider>,
  );
}

describe("the Echoes section (AC-1, AC-3, AC-8, AC-12)", () => {
  it("says there are none, and the thread heading is the #echoes anchor", () => {
    section();
    const heading = screen.getByRole("heading", { name: "Echoes (0)" });
    expect(heading.id).toBe("echoes");
    expect(screen.getByText("No Echoes yet.")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Add an Echo" })).toBeNull();
  });

  it("lists Echoes in order with the count, keeps line breaks and names mentions, with You for the viewer", () => {
    section({
      viewerId: "u2",
      echoes: [
        echo({
          id: "a",
          mentions: [person("u3", "Cara Cole"), person("u2", "Ben Bell")],
        }),
        echo({ id: "b", author: person("u1", "Ana Ames"), text: "Second" }),
      ],
    });
    expect(screen.getByRole("heading", { name: "Echoes (2)" })).toBeTruthy();
    const items = screen.getAllByRole("listitem");
    expect(within(items[0]).getByText("You")).toBeTruthy();
    expect(
      within(items[0]).getByText("Mentioned: Cara Cole, You"),
    ).toBeTruthy();
    expect(within(items[0]).getByText(/Line one/).className).toContain(
      "whitespace-pre-line",
    );
    expect(within(items[1]).getByText("Ana Ames")).toBeTruthy();
    expect(within(items[0]).getByText(/2026/)).toBeTruthy();
  });

  it("shows no box to a mentioned reader, and says who mentioned them", () => {
    section({
      viewerId: "u9",
      access: "reader_only",
      echoes: [
        echo({ id: "a", mentions: [person("u9", "Rita")] }),
        echo({
          id: "b",
          author: person("u5", "Eli E"),
          mentions: [person("u9", "Rita")],
        }),
      ],
    });
    expect(screen.queryByRole("form", { name: "Add an Echo" })).toBeNull();
    expect(
      screen.getByText(
        "You can read this Moment because Ben Bell, Eli E mentioned you in an Echo.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Delete|Remove/ })).toBeNull();
  });

  it("names at most three people, then others", () => {
    const authors = ["A One", "B Two", "C Three", "D Four"].map((n, i) =>
      echo({
        id: `x${i}`,
        author: person(`a${i}`, n),
        mentions: [person("u9", "Rita")],
      }),
    );
    section({
      viewerId: "u9",
      access: "reader_only",
      echoes: authors,
    });
    expect(
      screen.getByText(/A One, B Two, C Three and others mentioned you/),
    ).toBeTruthy();
  });

  it("replaces the box with a line for a former friend of the author, and for a full Moment", () => {
    const { unmount } = section({
      access: "not_friend_of_author",
    });
    expect(
      screen.getByText(
        "You can read this Moment, but you can only add Echoes and likes while you are friends with Ana.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Add an Echo" })).toBeNull();
    unmount();
    section({ access: "full" });
    expect(
      screen.getByText("This Moment has 100 Echoes, the most it can hold."),
    ).toBeTruthy();
  });
});

describe("Delete and Remove (AC-10)", () => {
  const two = [
    echo({ id: "mine", author: person("u2", "Ben Bell") }),
    echo({ id: "theirs", author: person("u5", "Eli E") }),
  ];

  it("shows Delete on your own Echo only, when you are not the Moment's author", () => {
    section({ viewerId: "u2", momentAuthorId: "u1", echoes: two });
    expect(
      screen.getByRole("button", { name: "Delete your Echo" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it("shows Remove on everyone else's Echo, and Delete on your own, to the Moment's author", () => {
    section({
      viewerId: "u1",
      momentAuthorId: "u1",
      echoes: [...two, echo({ id: "own", author: person("u1", "Ana Ames") })],
    });
    expect(
      screen.getAllByRole("button", { name: /^Remove .*Echo$/ }),
    ).toHaveLength(2);
    expect(
      screen.getAllByRole("button", { name: "Delete your Echo" }),
    ).toHaveLength(1);
  });

  it("asks first, then deletes, says so and refreshes", async () => {
    del.mockResolvedValue({ status: "ok" });
    section({ viewerId: "u1", momentAuthorId: "u1", echoes: [two[1]] });
    fireEvent.click(
      screen.getByRole("button", { name: "Remove Eli E's Echo" }),
    );
    expect(
      screen.getByRole("heading", {
        name: "Remove Eli E's Echo from this Moment?",
      }),
    ).toBeTruthy();
    expect(screen.getByText(/they will not be told/)).toBeTruthy();
    expect(del).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove Echo" }));
    });
    expect(del).toHaveBeenCalledWith("m1", "theirs");
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByText("Echo deleted")).toBeTruthy();
  });

  it("keeps the Echo and says so when the delete fails", async () => {
    del.mockResolvedValue({
      status: "error",
      message: "We could not delete that Echo. Please try again.",
    });
    section({ viewerId: "u2", momentAuthorId: "u1", echoes: [two[0]] });
    fireEvent.click(screen.getByRole("button", { name: "Delete your Echo" }));
    expect(
      screen.getByRole("heading", { name: "Delete this Echo?" }),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete Echo" }));
    });
    expect(
      screen.getByText("We could not delete that Echo. Please try again."),
    ).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";
import { gapsIn, gmailComposeUrl, mailtoUrl, toDetailsBody } from "./reply";

describe("reply helpers", () => {
  it("finds the gaps left to fill, each once and in order", () => {
    expect(gapsIn("My rate is [your expected rate]. Call me [times you are free]. Rate again: [your expected rate].")).toEqual(["your expected rate", "times you are free"]);
    expect(gapsIn("Nothing to fill. [x] is too short to be one.")).toEqual([]);
  });

  it("builds a Gmail compose link with the reply, and leaves out a recipient that is not an address", () => {
    const url = new URL(gmailComposeUrl(" priya@agency.example ", "Re: Role & more", "Hi Priya,\n\nThanks."));
    expect(url.origin + url.pathname).toBe("https://mail.google.com/mail/");
    expect(url.searchParams.get("view")).toBe("cm");
    expect(url.searchParams.get("to")).toBe("priya@agency.example");
    expect(url.searchParams.get("su")).toBe("Re: Role & more");
    expect(url.searchParams.get("body")).toBe("Hi Priya,\n\nThanks.");
    expect(new URL(gmailComposeUrl("not an address", "S", "B")).searchParams.has("to")).toBe(false);
    expect(new URL(gmailComposeUrl("a@b.example, c@d.example", "S", "B")).searchParams.has("to")).toBe(false);
  });

  it("builds a mail link for the computer's own mail program", () => {
    expect(mailtoUrl("priya@agency.example", "Re: Role", "Line one\nLine two")).toBe("mailto:priya%40agency.example?subject=Re%3A%20Role&body=Line%20one%0ALine%20two");
    expect(mailtoUrl("", "S", "B")).toBe("mailto:?subject=S&body=B");
  });

  it("sends an empty answer as none", () => {
    expect(toDetailsBody({ workAuthorization: " US citizen ", availability: "  ", location: "" })).toEqual({ workAuthorization: "US citizen", availability: null, location: null });
  });
});

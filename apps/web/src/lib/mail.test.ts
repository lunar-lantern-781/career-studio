import { describe, expect, it } from "vitest";
import { checkedAgo, GMAIL_DRAFTS_URL, gmailReturnMessage, hourLabel, isGoogleConsentUrl, isGoogleMailLink, leadPlace, leadSender, preparingLabel } from "./mail";

describe("job emails", () => {
  it("names an hour of the day", () => {
    expect([0, 8, 12, 13, 23].map(hourLabel)).toEqual(["12:00 AM", "8:00 AM", "12:00 PM", "1:00 PM", "11:00 PM"]);
  });

  it("says how connecting Gmail went, and nothing for a word it does not know", () => {
    expect(gmailReturnMessage("connected")?.kind).toBe("success");
    expect(gmailReturnMessage("declined")?.text).toContain("not allowed");
    expect(gmailReturnMessage("expired")?.kind).toBe("warning");
    expect(gmailReturnMessage("failed")?.kind).toBe("warning");
    expect(gmailReturnMessage("<script>")).toBeNull();
    expect(gmailReturnMessage(null)).toBeNull();
  });

  it("offers only Google's own addresses to be opened", () => {
    expect(isGoogleMailLink("https://mail-settings.google.com/mail/vf-abc")).toBe(true);
    expect(isGoogleMailLink("https://mail.google.com/mail/vf-abc")).toBe(true);
    for (const bad of [null, "", "http://mail.google.com/mail/vf-abc", "https://mail.google.com.evil.example/vf", "javascript:alert(1)", "https://evil.example/?https://mail.google.com"]) expect(isGoogleMailLink(bad)).toBe(false);
    expect(isGoogleConsentUrl("https://accounts.google.com/o/oauth2/v2/auth?client_id=x")).toBe(true);
    for (const bad of [null, "https://accounts.google.com.evil.example/", "http://accounts.google.com/", "https://evil.example/"]) expect(isGoogleConsentUrl(bad)).toBe(false);
  });

  it("describes where a requirement is and who sent it", () => {
    expect(leadPlace({ company: "Contoso Bank", location: "Austin, TX" })).toBe("Contoso Bank · Austin, TX");
    expect(leadPlace({ company: null, location: "Remote" })).toBe("Remote");
    expect(leadPlace({ company: " ", location: null })).toBe("");
    expect(leadSender({ fromName: "Dana Lee", fromAddress: "dana@x.example" })).toBe("Dana Lee");
    expect(leadSender({ fromName: " ", fromAddress: "dana@x.example" })).toBe("dana@x.example");
  });

  it("says which reply is being prepared, and where drafts are", () => {
    expect([preparingLabel(0, 1), preparingLabel(0, 3), preparingLabel(2, 3), preparingLabel(5, 3)]).toEqual(["Preparing a reply…", "Preparing a reply 1 of 3…", "Preparing a reply 3 of 3…", "Preparing a reply 3 of 3…"]);
    expect(GMAIL_DRAFTS_URL).toBe("https://mail.google.com/mail/#drafts");
  });

  it("says how long ago the last check was", () => {
    const now = new Date("2026-12-15T12:00:00");
    const ago = (minutes: number) => checkedAgo(new Date(now.getTime() - minutes * 60_000).toISOString(), now);
    expect([ago(0), ago(12), ago(125), ago(60 * 30)]).toEqual(["just now", "12 min ago", "2 h ago", "yesterday"]);
  });
});

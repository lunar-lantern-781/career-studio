import { describe, expect, it } from "vitest";
import { gmailReturnMessage, hourLabel, isGoogleConsentUrl, isGoogleMailLink, leadPlace, leadSender } from "./mail";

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
});

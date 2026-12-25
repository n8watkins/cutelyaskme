import { describe, expect, it } from "vitest";
import { formatRecipientName } from "./planner-copy";

describe("the name on an invite", () => {
  it("reads a link's dashes as spaces and starts each word with a capital", () => {
    expect(formatRecipientName("mary-jane")).toBe("Mary Jane");
    expect(formatRecipientName("Your-Name")).toBe("Your Name");
    expect(formatRecipientName(undefined)).toBe("Hey");
  });

  it("spells a name the way it was typed", () => {
    for (const name of ["McKenna", "DeShawn", "D’Angelo", "JJ", "José", "प्रिया"]) {
      expect(formatRecipientName(encodeURIComponent(name))).toBe(name);
    }
  });
});

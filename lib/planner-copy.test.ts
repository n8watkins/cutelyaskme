import { describe, expect, it } from "vitest";
import { formatName, formatRecipientName, slugForName } from "./planner-copy";

describe("the name on an invite", () => {
  it("reads a link's dashes as spaces and starts each word with a capital", () => {
    expect(formatRecipientName("mary-jane")).toBe("Mary Jane");
    expect(formatRecipientName("Your-Name")).toBe("Your Name");
    expect(formatRecipientName(undefined)).toBe("Hey");
  });

  it("spells a name the way it was typed, whatever is in it", () => {
    for (const name of ["McKenna", "D’Angelo", "JJ", "José", "Anne-Marie", "Min-jun", "Sam 100%"]) {
      expect(formatName(name)).toBe(name);
    }
    expect(formatName(" mary jane ")).toBe("Mary Jane");
    expect(formatName("jean-luc")).toBe("Jean-Luc");
    expect(formatName(" ")).toBe("Hey");
  });

  it("makes a link that brings the name back whole", () => {
    // The last four hold an invisible joiner or a geresh: Sinhala, Bengali, Persian and Hebrew.
    for (const name of ["McKenna", "D’Angelo", "O'Brien", "प्रिया", "ප්\u200dරියන්ත", "র\u200d্যাচেল", "علی\u200cرضا", "ג\u05f3ורג\u05f3"]) {
      expect(formatRecipientName(encodeURIComponent(slugForName(name)))).toBe(name);
    }
    expect(slugForName("mary jane 💕")).toBe("mary-jane");
    expect(slugForName("../../etc?x=1#a")).toBe("etc-x-1-a");
    expect(slugForName("💕")).toBe("");
  });
});

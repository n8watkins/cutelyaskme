/**
 * A name the way it was typed, with a capital on every word. McKenna, D'Angelo
 * and Min-jun keep theirs. "jean-luc", all in small letters, reads "Jean-Luc".
 */
export function formatName(name: string) {
  return (
    name
      .trim()
      .split(" ")
      .map((word) =>
        (word === word.toLowerCase() ? word.split("-") : [word])
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join("-"),
      )
      .join(" ") || "Hey"
  );
}

/** The name in an invite link: "mary-jane" reads "Mary Jane". */
export function formatRecipientName(slug = "") {
  return formatName(decodeURIComponent(slug).replace(/[-_]+/g, " "));
}

/**
 * The other way round, a name as the end of an invite link. What belongs to a
 * letter stays with it, so "प्रिया" and "D’Angelo" come back whole: marks,
 * apostrophes, the Hebrew geresh, and the invisible joiners some scripts use.
 */
export function slugForName(name: string) {
  return (name.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}\p{Join_Control}'’\u05f3]*/gu) ?? []).join("-");
}

export const noButtonLabels = [
  "No",
  "wait",
  "but consider yes",
  "tiny ouch",
  "you're really trying huh",
  "what if yes though",
  "this feels personal",
  "the heart says yes",
  "bold move honestly",
  "I respect the effort",
  "still no? wow",
  "okay but dinner",
  "think of the dessert",
] as const;

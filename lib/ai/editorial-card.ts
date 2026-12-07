import type { CardContent } from "./factual-card";

export const POSTCARD_UNAVAILABLE = "A validated factual PostCard could not be generated. Your LinkedIn draft is ready to copy or save.";

/** The caller must finish editorial validation before invoking this optional stage. */
export async function generateOptionalEditorialCard(generate: () => Promise<CardContent>) {
  try {
    const card = await generate();
    const valid = card.mode === "headline" ? card.points.length === 0 && !card.takeaway :
      card.mode === "excerpt" ? card.points.length === 1 && !card.takeaway :
      card.mode === "facts" && card.points.length >= 1 && card.points.length <= 3;
    if (!valid || card.points.some((point) => !point.trim())) {
      throw new Error("Invalid PostCard content");
    }
    return { cardPoints: card.points, cardTakeaway: card.takeaway, cardMode: card.mode, cardWarning: "" };
  } catch {
    // Never return unvalidated visual content or expose raw provider errors.
    return { cardPoints: [], cardTakeaway: "", cardMode: null, cardWarning: POSTCARD_UNAVAILABLE };
  }
}

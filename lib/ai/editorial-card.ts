type CardContent = { points: string[]; takeaway: string };

export const POSTCARD_UNAVAILABLE = "A validated factual PostCard could not be generated. Your LinkedIn draft is ready to copy or save.";

/** The caller must finish editorial validation before invoking this optional stage. */
export async function generateOptionalEditorialCard(generate: () => Promise<CardContent>) {
  try {
    const card = await generate();
    if (card.points.length !== 3 || card.points.some((point) => !point.trim()) || !card.takeaway.trim()) {
      throw new Error("Invalid PostCard content");
    }
    return { cardPoints: card.points, cardTakeaway: card.takeaway, cardWarning: "" };
  } catch {
    // Never return unvalidated visual content or expose raw provider errors.
    return { cardPoints: [], cardTakeaway: "", cardWarning: POSTCARD_UNAVAILABLE };
  }
}

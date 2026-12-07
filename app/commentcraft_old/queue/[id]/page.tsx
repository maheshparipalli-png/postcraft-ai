import { redirect } from "next/navigation";

export default function LegacyCommentCraftReviewRedirect() {
  redirect("/comment?view=queue");
}

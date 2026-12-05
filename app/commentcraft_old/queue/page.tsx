import { redirect } from "next/navigation";

export default function LegacyCommentCraftQueueRedirect() {
  redirect("/comment?view=queue");
}

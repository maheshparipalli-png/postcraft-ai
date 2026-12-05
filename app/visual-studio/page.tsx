import { redirect } from "next/navigation";

// Keep existing bookmarks pointed at the current LinkedIn PostCard composer.
export default function VisualStudioRedirect() {
  redirect("/postcard-v2");
}

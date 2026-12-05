import { redirect } from "next/navigation";
// The separate scheduler screen is no longer present. Keep old bookmarks functional.
export default function AutoPublishRedirect(){redirect("/auto-post");}

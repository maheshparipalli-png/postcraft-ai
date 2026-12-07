import { redirect } from "next/navigation";
// Old public bookmarks now resolve to the active CommentCraft interface.
export default async function CommentCraftRedirect({params}:{params:Promise<{legacy?:string[]}>}){
 const {legacy}=await params;
 redirect(legacy?.[0]==="queue"?"/comment?view=queue":"/comment");
}

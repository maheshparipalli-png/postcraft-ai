import { redirect } from "next/navigation";

// The classic generator is archived under _legacy; saved visuals remain at their original routes.
export default async function PostCardRedirect({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams,q=new URLSearchParams();
  for(const key of ["draft","import","linkedinError","headline","body","closing","template"]){
    const value=params[key];if(typeof value==="string")q.set(key,value);
  }
  redirect("/postcard-v2"+(q.size?"?"+q.toString():""));
}

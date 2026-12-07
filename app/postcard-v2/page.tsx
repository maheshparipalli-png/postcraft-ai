import PostCardComposer from "./composer";

export default async function PostCardV2Page({ searchParams }: {
  searchParams: Promise<{ import?: string; draft?: string; linkedinError?: string; headline?:string; body?:string; closing?:string; template?:string }>;
}) {
  const params = await searchParams;
  return <PostCardComposer key={String(params.import || params.draft || (params.headline || params.body || params.closing ? JSON.stringify([params.headline,params.body,params.closing]) : "index"))} importId={typeof params.import === "string" ? params.import : ""} draftId={typeof params.draft === "string" ? params.draft : ""} linkedinError={typeof params.linkedinError === "string" ? params.linkedinError : ""} legacyFields={{headline:typeof params.headline==="string"?params.headline:"",body:typeof params.body==="string"?params.body:"",closing:typeof params.closing==="string"?params.closing:"",template:typeof params.template==="string"?params.template:""}} />;
}

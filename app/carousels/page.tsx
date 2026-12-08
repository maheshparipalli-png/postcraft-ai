import CarouselStudio from "./studio";

export default async function CarouselsPage({ searchParams }: { searchParams: Promise<{ import?: string; draft?: string; build?: string }> }) {
  const params = await searchParams;
  return <CarouselStudio importId={typeof params.import === "string" ? params.import : ""} draftId={typeof params.draft === "string" ? params.draft : ""} autoBuild={params.build === "1"} />;
}

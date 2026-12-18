export type StudioSectionId =
  | "home"
  | "discover"
  | "create"
  | "engage"
  | "publish"
  | "analyse";

export type StudioSubLink = {
  label: string;
  description: string;
  href: string;
  exact?: boolean;
};

export type StudioSection = {
  id: StudioSectionId;
  label: string;
  href: string;
  ownedPrefixes: string[];
  subLinks: StudioSubLink[];
};

export const STUDIO_SECTIONS: StudioSection[] = [
  {
    id: "home",
    label: "Home",
    href: "/home",
    ownedPrefixes: ["/home", "/settings"],
    subLinks: [
      { label: "Studio Dashboard", description: "Recent projects, drafts & activity", href: "/home", exact: true },
      { label: "Brand & Voice", description: "Audience, tone rules & signature profile", href: "/settings/brand" },
    ],
  },
  {
    id: "discover",
    label: "Discover",
    href: "/ideas",
    ownedPrefixes: ["/ideas", "/discover"],
    subLinks: [
      { label: "Idea Radar", description: "Curated news, trends & story angles", href: "/ideas", exact: true },
      { label: "Quick Topic & Source", description: "Discover news & verify URLs", href: "/", exact: true },
      { label: "Inspiration Library", description: "Manual LinkedIn inspiration (Stage 3)", href: "/discover/inspiration" },
    ],
  },
  {
    id: "create",
    label: "Create",
    href: "/studio",
    ownedPrefixes: ["/studio", "/create", "/postcard", "/postcard-v2", "/carousel-ideas", "/carousels", "/video", "/story-studio", "/visual-explainer"],
    subLinks: [
      { label: "Unified Content Studio", description: "One idea across multiple LinkedIn formats", href: "/studio" },
      { label: "Text Writer", description: "Write & refine grounded LinkedIn posts", href: "/create" },
      { label: "PostCard V2", description: "Branded posters & visual graphics", href: "/postcard-v2" },
      { label: "Carousel Ideas", description: "Daily verified carousel concepts", href: "/carousel-ideas" },
      { label: "Carousel Studio", description: "Slide editor & PDF export", href: "/carousels" },
      { label: "Video Studio", description: "Rights-aware scenes, captions & video", href: "/video" },
      { label: "AI Visual Explainer", description: "Interactive scene & motion explainer", href: "/visual-explainer" },
    ],
  },
  {
    id: "engage",
    label: "Engage",
    href: "/engage",
    ownedPrefixes: ["/comment", "/engage", "/commentcraft", "/commentcraft_old"],
    subLinks: [
      { label: "Engage Hub", description: "Discussion intelligence, follow-ups & reply drafts", href: "/engage", exact: true },
      { label: "CommentCraft", description: "Thoughtful LinkedIn comment drafting & OCR queue", href: "/comment" },
    ],
  },
  {
    id: "publish",
    label: "Publish",
    href: "/publish",
    ownedPrefixes: ["/publish", "/workspace", "/auto-publish", "/auto-post"],
    subLinks: [
      { label: "Publish Hub", description: "LinkedIn queue, calendar & publication records", href: "/publish", exact: true },
      { label: "Drafts & Workspace", description: "Manage saved posts & PostCard drafts", href: "/workspace" },
    ],
  },
  {
    id: "analyse",
    label: "Analyse",
    href: "/analyse",
    ownedPrefixes: ["/analyse"],
    subLinks: [
      { label: "Performance Overview", description: "Published output & Stage 7 analytics hub", href: "/analyse" },
    ],
  },
];

export function activeStudioSection(pathname: string): StudioSectionId | null {
  if (!pathname) return null;
  if (pathname === "/") return "discover";
  for (const section of STUDIO_SECTIONS) {
    if (section.ownedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"))) {
      return section.id;
    }
  }
  return null;
}

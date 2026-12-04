"use client";

import Link from "next/link";
import NextImage from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Template = "quote" | "story" | "success" | "person" | "history" | "thought";
type ImportedSourceProvenance = {
  contentSource?: "article" | "youtube_transcript" | "youtube_description" | "youtube_metadata";
  transcriptStatus?: "available" | "processing" | "unavailable" | "failed" | null;
  transcriptMethod?: "captions" | "asr" | "provider" | "none" | null;
  transcriptConfidence?: "high" | "medium" | "low" | null;
  transcriptLanguage?: string | null;
};
type BackgroundId = "gradient" | "dark" | "photo" | "minimal" | "abstract" | "ink" | "nature";

const templates: { id: Template; name: string; description: string }[] = [
  { id: "quote", name: "Motivational Quote", description: "Real quote from a curated feed" },
  { id: "story", name: "Motivational Story", description: "Short story with a life lesson" },
  { id: "success", name: "Success Story", description: "Achievement, comeback, or breakthrough" },
];

const backgrounds: { id: BackgroundId; name: string; className: string }[] = [
  { id: "gradient", name: "Gradient", className: "bg-[linear-gradient(135deg,#dff5fb,#c9d8ff_58%,#9b8cff)]" },
  { id: "ink", name: "Ink", className: "bg-[linear-gradient(135deg,#f4e9dc,#303640)]" },
  { id: "dark", name: "Dark", className: "bg-[linear-gradient(145deg,#0f172a,#25334a)]" },
  { id: "minimal", name: "Minimal", className: "bg-[#f7f5ef]" },
  { id: "abstract", name: "Abstract", className: "bg-[linear-gradient(160deg,#e8edf5,#d6dce7)]" },
  { id: "nature", name: "Nature", className: "bg-[linear-gradient(145deg,#edf0df,#cbd8c0)]" },
  { id: "photo", name: "Landscape", className: "bg-[linear-gradient(160deg,#d7e9f2,#8caec1)]" },
];

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function estimateTextWidth(text: string, fontSize: number, fontWeight = 400) {
  const weightFactor = fontWeight >= 600 ? 0.56 : fontWeight >= 500 ? 0.54 : 0.52;
  return text.length * fontSize * weightFactor;
}

function wrapText(text: string, maxWidth: number, fontSize: number, fontWeight = 400) {
  const value = text.trim();
  if (!value) return [];

  const words = value.split(/\s+/);
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas?.getContext("2d");

  if (ctx) {
    ctx.font = `${fontWeight} ${fontSize}px Arial`;
  }

  const measure = (candidate: string) =>
    ctx ? ctx.measureText(candidate).width : estimateTextWidth(candidate, fontSize, fontWeight);

  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const next = line ? `${line} ${word}` : word;

    if (measure(next) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }

  if (line) lines.push(line);
  return lines;
}

function fitText(text: string, options: {
  maxWidth: number;
  maxLines: number;
  startSize: number;
  minSize: number;
  weight?: number;
  lineHeight?: number;
}) {
  const weight = options.weight ?? 400;
  for (let size = options.startSize; size >= options.minSize; size -= 2) {
    const lines = wrapText(text, options.maxWidth, size, weight);
    if (lines.length <= options.maxLines) {
      return { lines, size, gap: options.lineHeight ?? size * 1.2 };
    }
  }
  const size = options.minSize;
  return { lines: wrapText(text, options.maxWidth, size, weight), size, gap: options.lineHeight ?? size * 1.2 };
}

function fitSingleLine(text: string, maxWidth: number, startSize: number, minSize: number, weight = 400) {
  const value = text.trim();
  if (!value) return { text: "", size: startSize };

  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas?.getContext("2d");

  if (ctx) {
    for (let size = startSize; size >= minSize; size -= 2) {
      ctx.font = `${weight} ${size}px Arial`;
      if (ctx.measureText(value).width <= maxWidth) return { text: value, size };
    }
  } else {
    for (let size = startSize; size >= minSize; size -= 2) {
      if (estimateTextWidth(value, size, weight) <= maxWidth) return { text: value, size };
    }
  }

  return { text: value, size: minSize };
}

function initial(name: string) {
  return name.trim().slice(0, 1).toUpperCase() || "P";
}

export default function PostCardPage() {
  const [template, setTemplate] = useState<Template>("quote");
  const [isDiscoverImport, setIsDiscoverImport] = useState(false);
  const [isCreateImport, setIsCreateImport] = useState(false);
  const [name, setName] = useState("Your Name");
  const [profileLocked, setProfileLocked] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [handle, setHandle] = useState("@yourhandle");
  const [headline, setHeadline] = useState("Working hard is not your edge anymore.");
  const [body, setBody] = useState(
    "It is the minimum price of entry. What separates you is where you direct that effort, and who grows because of it."
  );
  const [closing, setClosing] = useState(
    "Work earns a seat, but people-centered impact builds a legacy."
  );
  const [quoteHash, setQuoteHash] = useState<string | null>(null);
  const [quoteAuthor, setQuoteAuthor] = useState("");
  const [currentCategory, setCurrentCategory] = useState("");
  const [storyHash, setStoryHash] = useState<string | null>(null);
  const [storySourceName, setStorySourceName] = useState("");
  const [storySourceTitle, setStorySourceTitle] = useState("");
  const [storySourceUrl, setStorySourceUrl] = useState("");
  const [storyCategory, setStoryCategory] = useState("");
  const [sourceSummary, setSourceSummary] = useState("");
  const [sourceProvenance, setSourceProvenance] = useState<ImportedSourceProvenance | null>(null);
  const [source, setSource] = useState("Source: PostCard");
  const [photo, setPhoto] = useState<string | null>(null);
  const [background, setBackground] = useState<BackgroundId>("gradient");
  const [visualImageUrl, setVisualImageUrl] = useState<string | null>(null);
  const [visualStoragePath, setVisualStoragePath] = useState<string | null>(null);
  const [visualPrompt, setVisualPrompt] = useState("");
  const [visualConcept, setVisualConcept] = useState("");
  const [motivationalSentence, setMotivationalSentence] = useState("");
  const [visualGenerating, setVisualGenerating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const [savedCardId, setSavedCardId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [cardGenerated, setCardGenerated] = useState(false);
  const [generateMessage, setGenerateMessage] = useState("");
  const [generationCount, setGenerationCount] = useState(0);
  const [linkedinConnected, setLinkedinConnected] = useState(false);
  const [linkedinLoading, setLinkedinLoading] = useState(false);
  const [linkedinMessage, setLinkedinMessage] = useState("");
  const [linkedinPost, setLinkedinPost] = useState("");
  const [quoteStoryGenerating, setQuoteStoryGenerating] = useState(false);
  const linkedinCommentary = linkedinPost.trim() || (template === "quote" ? [headline.trim(), body.trim()].filter(Boolean).join("\n\n") : body.trim() || headline.trim());
  const [linkedinPublished, setLinkedinPublished] = useState(false);
  const router = useRouter();
  const [linkedinNotice, setLinkedinNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const initials = useMemo(() => initial(name), [name]);



  useEffect(() => {
    let cancelled = false;

    async function applyLocalProfile() {
      try {
        const savedProfile = window.localStorage.getItem("postcraft-postcard-profile");
        if (!savedProfile) return false;
        const localProfile = JSON.parse(savedProfile) as { name?: string; handle?: string; photo?: string | null };
        if (!localProfile.name || !localProfile.handle || cancelled) return false;
        setName(localProfile.name);
        setHandle(localProfile.handle);
        setPhoto(localProfile.photo || null);
        setProfileLocked(true);
        setEditingProfile(false);
        return true;
      } catch {
        return false;
      }
    }

    async function loadAccountProfile() {
      const localLoaded = await applyLocalProfile();

      try {
        const response = await fetch("/api/postcard/profile", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled) return;

        if (data?.profile) {
          setName(data.profile.name || "");
          setHandle(data.profile.handle || "");
          setPhoto(data.profile.photo || null);
          setProfileLocked(Boolean(data.profile.name && data.profile.handle));
          setEditingProfile(false);
          window.localStorage.setItem(
            "postcraft-postcard-profile",
            JSON.stringify({
              name: data.profile.name || "",
              handle: data.profile.handle || "",
              photo: data.profile.photo || null,
            }),
          );
        } else if (!localLoaded) {
          setProfileLocked(false);
        }
      } catch {
        // Local profile remains available when account storage is unavailable.
      }
    }

    loadAccountProfile();
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveProfile() {
    if (!name.trim() || !handle.trim()) return;

    const profile = {
      name: name.trim(),
      handle: handle.trim(),
      photo: photo || null,
    };

    setProfileSaving(true);
    setProfileMessage("");

    // Save locally first so the profile is immediately remembered on this browser.
    window.localStorage.setItem("postcraft-postcard-profile", JSON.stringify(profile));
    setName(profile.name);
    setHandle(profile.handle);
    setPhoto(profile.photo);
    setProfileLocked(true);
    setEditingProfile(false);

    try {
      const response = await fetch("/api/postcard/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setProfileMessage("Saved on this device. Sign in to sync this profile to your account.");
        return;
      }

      const saved = {
        name: data.profile.name,
        handle: data.profile.handle,
        photo: data.profile.photo || null,
      };
      window.localStorage.setItem("postcraft-postcard-profile", JSON.stringify(saved));
      setName(saved.name);
      setHandle(saved.handle);
      setPhoto(saved.photo);
      setProfileMessage("Profile saved to your account.");
    } catch {
      setProfileMessage("Saved on this device. Account sync will retry when available.");
    } finally {
      setProfileSaving(false);
    }
  }

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem("postcraft-idea-radar-postcard");
      if (stored) {
        const imported = JSON.parse(stored) as {
          headline?: string;
          body?: string;
          linkedinPost?: string;
          closing?: string;
          template?: Template;
          source?: string;
          sourceUrl?: string;
          sourceTitle?: string;
          sourceSummary?: string;
          sourceProvenance?: ImportedSourceProvenance | null;
          origin?: string;
        };

        if (imported.template && templates.some((item) => item.id === imported.template)) {
          setTemplate(imported.template);
        }
        if (imported.origin === "discover") {
          setIsDiscoverImport(true);
        }
        if (imported.origin === "create") {
          setIsCreateImport(true);
        }
        if (imported.headline) setHeadline(imported.headline);
        if (imported.body) setBody(imported.body);
        if (imported.linkedinPost) {
          setLinkedinPost(imported.linkedinPost);
        }
        if (imported.closing) setClosing(imported.closing);
        if (imported.source) setSource(imported.source.startsWith("Source:") ? imported.source : `Source: ${imported.source}`);
        if (imported.sourceTitle) setStorySourceTitle(imported.sourceTitle);
        if (imported.sourceUrl) setStorySourceUrl(imported.sourceUrl);
        if (imported.source) setStorySourceName(imported.source);
        if (imported.sourceSummary) setSourceSummary(imported.sourceSummary);
        if (imported.sourceProvenance) setSourceProvenance(imported.sourceProvenance);

        if (imported.headline || imported.body || imported.closing) {
          setGenerateMessage(
            imported.origin === "discover"
              ? "Imported from Discover. Your PostCard preview is ready — refine the visual, then save or publish."
              : imported.origin === "create"
                ? "Your LinkedIn post has been formatted for PostCard. Edit the title, key points and takeaway, then refine the visual."
                : "Imported from Idea Radar. Refine the visual, then save or publish."
          );
        }

        window.sessionStorage.removeItem("postcraft-idea-radar-postcard");
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const importedHeadline = params.get("headline");
      const importedBody = params.get("body");
      const importedClosing = params.get("closing");
      const importedTemplate = params.get("template") as Template | null;

      if (importedTemplate && templates.some((item) => item.id === importedTemplate)) {
        setTemplate(importedTemplate);
      }
      if (importedHeadline) setHeadline(importedHeadline);
      if (importedBody) setBody(importedBody);
      if (importedClosing) setClosing(importedClosing);
    } catch {
      // Keep the normal PostCard defaults if imported content is unavailable.
    }
  }, []);

  useEffect(() => {
    fetch("/api/linkedin/status").then((response) => response.json()).then((data) => setLinkedinConnected(Boolean(data?.connected))).catch(() => undefined);
  }, []);

  function loadPhoto(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhoto(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  }

  function buildSvg(backgroundId = background) {
    const safeName = escapeXml(name);
    const safeHandle = escapeXml(handle);
    const safeSource = escapeXml(source);
    const textColor = backgroundId === "dark" ? "#ffffff" : "#171717";
    const mutedColor = backgroundId === "dark" ? "#b9b9b9" : "#777";

    const avatar = photo
      ? `<image href="${escapeXml(photo)}" x="64" y="62" width="104" height="104" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)"/>`
      : `<circle cx="116" cy="114" r="52" fill="#171717"/><text x="116" y="128" text-anchor="middle" font-family="Arial,sans-serif" font-size="40" fill="white">${escapeXml(initials)}</text>`;

    const textLines = (items: string[], x: number, y: number, size: number, weight = 400, gap = size * 1.2, anchor = "start") =>
      items.map((line, index) =>
        `<text x="${x}" y="${y + index * gap}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${textColor}">${escapeXml(line)}</text>`
      ).join("");

    let content = "";
    if (template === "quote") {
      const quoteFit = fitText(headline || "Your motivational quote goes here.", {
        maxWidth: 900, maxLines: 6, startSize: 64, minSize: 42, weight: 500, lineHeight: 66,
      });
      const authorFit = fitSingleLine(body || (quoteAuthor ? `— ${quoteAuthor}` : ""), 820, 30, 22, 400);
      const quoteY = 300;
      const quoteEnd = quoteY + Math.max(1, quoteFit.lines.length - 1) * quoteFit.gap + quoteFit.size;
      const authorY = quoteEnd + 72;

      content = `
        <text x="68" y="255" font-family="Georgia,serif" font-size="96" font-weight="700" fill="${textColor}" opacity=".18">“</text>
        ${textLines(quoteFit.lines, 68, quoteY, quoteFit.size, 500, quoteFit.gap)}
        ${body ? `<text x="68" y="${authorY}" font-family="Arial,sans-serif" font-size="${authorFit.size}" font-weight="400" fill="${mutedColor}">${escapeXml(authorFit.text)}</text>` : ""}
      `;
    } else if (template === "story") {
      const titleFit = fitText(headline || "Your motivational story title.", {
        maxWidth: 900, maxLines: 3, startSize: 54, minSize: 38, weight: 600, lineHeight: 58,
      });
      const bodyPoints = body.split(/\n+/).map((point) => point.trim()).filter(Boolean).slice(0, 3);
      const hasMultiplePoints = bodyPoints.length > 1;
      const bodyFits = hasMultiplePoints
        ? bodyPoints.map((point) =>
            fitText(point, {
              maxWidth: 800, maxLines: 2, startSize: 25, minSize: 20, weight: 400, lineHeight: 30,
            })
          )
        : [fitText(body || "Generate a short story with a turning point and a lesson.", {
            maxWidth: 900, maxLines: 10, startSize: 27, minSize: 21, weight: 400, lineHeight: 32,
          })];
      const lessonFit = fitText(closing || "The lesson stays with you.", {
        maxWidth: 900, maxLines: 3, startSize: 30, minSize: 24, weight: 600, lineHeight: 36,
      });

      // Discover handoffs use concise visual points while the complete LinkedIn
      // post remains in the editable text-behind-the-PostCard field.
      const titleY = 285;
      const titleEnd = titleY + Math.max(1, titleFit.lines.length - 1) * titleFit.gap + titleFit.size;
      const bodyY = titleEnd + 36;
      const bodyMarkup = hasMultiplePoints
        ? bodyFits.map((fit, index) => {
            const pointY = bodyY + bodyFits.slice(0, index).reduce((sum, item) => sum + Math.max(1, item.lines.length) * item.gap, 0) + index * 22;
            return `
              <circle cx="76" cy="${pointY - 8}" r="5" fill="${textColor}"/>
              ${textLines(fit.lines, 100, pointY, fit.size, 400, fit.gap)}
            `;
          }).join("")
        : textLines(bodyFits[0].lines, 68, bodyY, bodyFits[0].size, 400, bodyFits[0].gap);
      const bodyHeight = hasMultiplePoints
        ? bodyFits.reduce((sum, fit) => sum + Math.max(1, fit.lines.length) * fit.gap, 0) + Math.max(0, bodyFits.length - 1) * 22
        : Math.max(1, bodyFits[0].lines.length) * bodyFits[0].gap;
      const bodyEnd = bodyY + bodyHeight + (hasMultiplePoints ? 4 : 0);
      const dividerY = bodyEnd + 30;
      const lessonY = dividerY + 50;

      content = `
        <text x="68" y="215" font-family="Arial,sans-serif" font-size="18" font-weight="700" letter-spacing="3" fill="${mutedColor}">${isDiscoverImport ? "A NEWS ARTICLE" : isCreateImport ? "A LINKEDIN IDEA" : "A SHORT STORY"}</text>
        ${textLines(titleFit.lines, 68, titleY, titleFit.size, 600, titleFit.gap)}
        ${bodyMarkup}
        <line x1="68" y1="${dividerY}" x2="193" y2="${dividerY}" stroke="${textColor}" stroke-width="7" stroke-linecap="round"/>
        ${textLines(lessonFit.lines, 68, lessonY, lessonFit.size, 600, lessonFit.gap)}
      `;
    } else {
      const headlineFit = fitText(headline || "Your main thought goes here.", {
        maxWidth: 900, maxLines: 5, startSize: 68, minSize: 46, weight: 500, lineHeight: 68,
      });
      const bodyFit = fitText(body || "Add the supporting thought that explains why this matters.", {
        maxWidth: 900, maxLines: 7, startSize: 31, minSize: 25, weight: 400, lineHeight: 38,
      });
      const closingFit = fitText(closing || "End with a clear human takeaway.", {
        maxWidth: 900, maxLines: 4, startSize: 32, minSize: 26, weight: 600, lineHeight: 39,
      });

      const contentX = 68;
      const formatLabel = ({
        success: "A SUCCESS STORY",
        person: "PERSON OF THE DAY",
        history: "A MOMENT IN HISTORY",
        thought: "THOUGHT EXPERIMENT",
      } as Record<string, string>)[template] || "POSTCARD";
      const headlineY = 285;
      const headlineEnd = headlineY + Math.max(1, headlineFit.lines.length - 1) * headlineFit.gap + headlineFit.size;
      const bodyY = headlineEnd + 50;
      const bodyEnd = bodyY + Math.max(1, bodyFit.lines.length - 1) * bodyFit.gap + bodyFit.size;
      const dividerY = bodyEnd + 26;
      const closingY = dividerY + 56;

      content = `
        ${textLines([formatLabel], contentX, 220, 18, 700, 24)}
        ${textLines(headlineFit.lines, contentX, headlineY, headlineFit.size, 500, headlineFit.gap)}
        ${textLines(bodyFit.lines, contentX, bodyY, bodyFit.size, 400, bodyFit.gap)}
        <line x1="${contentX}" y1="${dividerY}" x2="${contentX + 125}" y2="${dividerY}" stroke="${textColor}" stroke-width="7" stroke-linecap="round"/>
        ${textLines(closingFit.lines, contentX, closingY, closingFit.size, 600, closingFit.gap)}
      `;
    }

    let backgroundMarkup = '<rect width="1080" height="1080" fill="#dff5fb"/>';
    if (backgroundId === "dark") {
      backgroundMarkup = '<rect width="1080" height="1080" fill="#151515"/><circle cx="900" cy="120" r="260" fill="#2a2a2a" opacity=".65"/>';
    } else if (backgroundId === "gradient") {
      backgroundMarkup = '<rect width="1080" height="1080" fill="url(#gradientBg)"/><path d="M-60 840C180 690 320 730 480 800s310 80 660-210v490H-60z" fill="#6f8fff" opacity=".22"/><path d="M-60 930C210 760 390 820 550 875s300 50 650-220v425H-60z" fill="#6d4cff" opacity=".18"/>';
    } else if (backgroundId === "photo") {
      backgroundMarkup = '<rect width="1080" height="1080" fill="url(#photoBg)"/><circle cx="820" cy="230" r="115" fill="#f8e4bd" opacity=".9"/><path d="M0 690L220 500l170 150 190-250 500 390v290H0z" fill="#7896a0" opacity=".88"/><path d="M0 800l210-155 180 125 200-175 490 310v175H0z" fill="#46636e" opacity=".92"/><path d="M0 905l220-125 180 110 200-140 480 245v150H0z" fill="#304d58" opacity=".88"/>';
    } else if (backgroundId === "abstract") {
      backgroundMarkup = '<rect width="1080" height="1080" fill="#e9edf4"/><path d="M-80 620C180 360 360 390 510 540s310 210 650-20v560H-80z" fill="#d7deea"/><path d="M-80 760c260-250 430-210 600-50s310 160 640-70v440H-80z" fill="#c5cedd" opacity=".72"/>';
    } else if (backgroundId === "ink") {
      backgroundMarkup = '<rect width="1080" height="1080" fill="#f4e9dc"/><path d="M760 0c-40 190-220 260-260 430s170 250 80 430-260 120-420 220H1080V0z" fill="#242b33" opacity=".97"/><path d="M860 -20C790 170 900 250 980 310s60 120 150 190" fill="none" stroke="#d9a13a" stroke-width="8" opacity=".95"/><path d="M850 0C800 160 880 230 955 290" fill="none" stroke="#d9a13a" stroke-width="3" opacity=".7"/> ';
    } else if (backgroundId === "nature") {
      backgroundMarkup = '<rect width="1080" height="1080" fill="#f2f0e7"/><path d="M820 80c-180 140-190 350-60 500s100 280-10 500h330V0z" fill="#d5dfc9"/><path d="M940 160c-150 130-160 320-30 480s80 270 0 440" fill="none" stroke="#839b78" stroke-width="38" opacity=".65"/>';
    } else if (backgroundId === "minimal") {
      backgroundMarkup = '<rect width="1080" height="1080" fill="#f7f5ef"/>';
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
      <defs>
        <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="1 0 0 0 .91 0 1 0 0 .91 0 0 1 0 .89 0 0 0 .08 0"/></filter>
        <linearGradient id="gradientBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f7d6c9"/><stop offset="100%" stop-color="#c9d8ff"/></linearGradient>
        <linearGradient id="photoBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#b8d3df"/><stop offset="100%" stop-color="#7896a0"/></linearGradient>
        <clipPath id="avatarClip"><circle cx="116" cy="114" r="52"/></clipPath>
      </defs>
      ${backgroundMarkup}

      ${avatar}
      <text x="188" y="105" font-family="Arial,sans-serif" font-size="36" font-weight="700" fill="${textColor}">${safeName}</text>
      <text x="188" y="145" font-family="Arial,sans-serif" font-size="28" fill="${mutedColor}">${safeHandle}</text>

      ${content}
      <text x="68" y="1020" font-family="Arial,sans-serif" font-size="18" fill="${mutedColor}">${safeSource}</text>
    </svg>`;
  }

  async function renderPngDataUrl(backgroundId: BackgroundId) {
    const svg = buildSvg(backgroundId);
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise<string>((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = 1080;
          canvas.height = 1080;
          const ctx = canvas.getContext("2d");
          if (!ctx) { reject(new Error("Could not create the image canvas.")); return; }
          ctx.drawImage(image, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        };
        image.onerror = () => reject(new Error("Could not render the PostCard image."));
        image.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function generateCardCopy() {
    setGenerating(true);
    setCardGenerated(false);
    setGenerateMessage("");
    const nextCount = generationCount + 1;

    if (template === "quote") {
      try {
        const response = await fetch("/api/postcard/quote", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !data?.quote) throw new Error(data?.error || "Could not retrieve a motivational quote.");
        setHeadline(data.quote.text || "");
        setBody(data.quote.author ? `— ${data.quote.author}` : "");
        setClosing("");
        setSource(data.attribution || "Inspirational quotes provided by ZenQuotes API");
        setQuoteHash(data.quote.hash || null);
        setQuoteAuthor(data.quote.author || "");
        setCurrentCategory(data.quote.category || "");
        setLinkedinPost("");
        setStoryHash(null);
        setStorySourceName("");
        setStorySourceTitle("");
        setStorySourceUrl("");
        setStoryCategory("");
        setGenerationCount(nextCount);
        setCardGenerated(true);
        setGenerateMessage(`Your PostCard is ready. Fresh ${data.quote.category || "topic"} quote selected.`);
      } catch (error) {
        setGenerateMessage(error instanceof Error ? error.message : "Could not retrieve a motivational quote.");
      } finally {
        setGenerating(false);
      }
      return;
    }

    if (template === "story") {
      const category = storyCategory || "random";
      try {
        const response = await fetch(`/api/postcard/story?category=${encodeURIComponent(category)}`, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !data?.story) throw new Error(data?.error || "Could not retrieve a motivational story.");
        setHeadline(data.story.title || "");
        setBody(data.story.body || "");
        setClosing(data.story.lesson || "");
        setLinkedinPost(data.story.linkedinPost || "");
        setStoryHash(data.story.hash || null);
        setStorySourceName(data.story.sourceName || "");
        setStorySourceTitle(data.story.sourceTitle || "");
        setStorySourceUrl(data.story.sourceUrl || "");
        setStoryCategory(data.story.category || category);
        setSource(data.story.sourceName ? `Source: ${data.story.sourceName}` : "Source: PostCard");
        setQuoteHash(null);
        setQuoteAuthor("");
        setGenerationCount(nextCount);
        setCardGenerated(true);
        setGenerateMessage(`Your PostCard is ready. Fresh ${data.story.category || category} story selected.`);
      } catch (error) {
        // If the RSS-backed story pool is empty or temporarily unavailable,
        // fall back to PostCard's normal AI writer so Generate still produces a card.
        try {
          const fallbackResponse = await fetch("/api/ai", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "postcard",
              template: "story",
              idea: "",
              category: `motivational story focused on ${category}`,
              variationSeed: Math.random().toString(36).slice(2, 10),
              previousHeadline: headline,
              previousBody: body,
              previousClosing: closing,
              headline: "",
              supportingThought: "",
              closing: "",
              source: "",
            }),
          });
          const fallbackData = await fallbackResponse.json().catch(() => null);
          if (!fallbackResponse.ok || !fallbackData?.headline || !fallbackData?.body || !fallbackData?.closing) {
            throw new Error(fallbackData?.error || "AI story fallback did not return a complete story.");
          }
          setHeadline(fallbackData.headline);
          setBody(fallbackData.body);
          setClosing(fallbackData.closing);
          setLinkedinPost(fallbackData.linkedinPost || "");
          setStoryHash(null);
          setStorySourceName("");
          setStorySourceTitle("");
          setStorySourceUrl("");
          setStoryCategory(category);
          setSource("Source: PostCard AI");
          setQuoteHash(null);
          setQuoteAuthor("");
          setGenerationCount(nextCount);
          setCardGenerated(true);
          setGenerateMessage("Your motivational story is ready. The live story feed was unavailable, so PostCard AI created an original story instead.");
        } catch (fallbackError) {
          const primaryMessage = error instanceof Error ? error.message : "Motivational story feed unavailable.";
          const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : "AI story generation failed.";
          setGenerateMessage(`Could not generate a motivational story. ${primaryMessage} ${fallbackMessage}`);
        }
      } finally {
        setGenerating(false);
      }
      return;
    }

    const directions: Record<Exclude<Template, "quote" | "story">, string> = {
      success: "a true-to-life success, comeback, breakthrough, or achievement story",
      person: "an inspiring person, their journey, and one useful lesson from their life or work",
      history: "a historical moment, what happened, and why it still matters today",
      thought: "a thought experiment built around a surprising but useful question",
    };
    const direction = directions[template as Exclude<Template, "quote" | "story">] || "a practical life lesson";
    const seed = Math.random().toString(36).slice(2, 10);
    setGenerationCount(nextCount);
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "postcard",
          template,
          idea: "",
          category: direction,
          variationSeed: seed,
          previousHeadline: headline,
          previousBody: body,
          previousClosing: closing,
          headline: "",
          supportingThought: "",
          closing: "",
          source: "",
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Could not generate the card copy.");
      if (data.headline) setHeadline(data.headline);
      if (data.body) setBody(data.body);
      if (data.closing) setClosing(data.closing);
      setLinkedinPost(data.linkedinPost || "");
      if (data.headline || data.body || data.closing) setCardGenerated(true);
      setGenerateMessage("Your PostCard is ready. You can edit the text or background before downloading.");
    } catch (error) {
      setGenerateMessage(error instanceof Error ? error.message : "Could not generate the card copy.");
    } finally {
      setGenerating(false);
    }
  }
  async function generateQuoteLinkedinStory() {
    if (quoteStoryGenerating || !headline.trim()) return;

    setQuoteStoryGenerating(true);
    setGenerateMessage("");

    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "quoteStory",
          quote: headline.trim(),
          author: quoteAuthor.trim(),
          category: currentCategory || "general motivation",
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.linkedinPost) {
        throw new Error(data?.error || "Could not create the LinkedIn story.");
      }

      setLinkedinPost(data.linkedinPost);
      setGenerateMessage("Smart LinkedIn story created from the quote. Edit it before publishing if you like.");
    } catch (error) {
      setGenerateMessage(error instanceof Error ? error.message : "Could not create the LinkedIn story.");
    } finally {
      setQuoteStoryGenerating(false);
    }
  }

  async function generateVisual() {
    if (visualGenerating) return;
    setVisualGenerating(true);
    setGenerateMessage("");

    try {
      const analysisResponse = await fetch("/api/ai/visual-storytelling", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ headline, body, closing, visualStyle: "editorial" }),
      });
      const analysisData = await analysisResponse.json().catch(() => null);
      if (!analysisResponse.ok || !analysisData?.plan) {
        throw new Error(analysisData?.error || "Could not develop the visual direction.");
      }

      const plan = analysisData.plan as {
        imagePrompt?: string;
        visualConcept?: string;
        motivationalSentence?: string;
      };
      if (!plan.imagePrompt || !plan.visualConcept || !plan.motivationalSentence) {
        throw new Error("Visual storytelling AI returned an incomplete plan.");
      }

      setVisualPrompt(plan.imagePrompt);
      setVisualConcept(plan.visualConcept);
      setMotivationalSentence(plan.motivationalSentence);
      const response = await fetch("/api/ai/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: plan.imagePrompt,
          width: 1200,
          height: 1500,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.images?.[0]?.url) {
        throw new Error(data?.error || "Could not generate the visual.");
      }
      setVisualImageUrl(data.images[0].url);
      setVisualStoragePath(data.images[0].storagePath || null);
      setGenerateMessage("Visual generated and stored. You can now save the PostCard.");
    } catch (error) {
      setGenerateMessage(error instanceof Error ? error.message : "Could not generate the visual.");
    } finally {
      setVisualGenerating(false);
    }
  }

  async function saveCard() {
    setSaving(true);
    setSaved(false);
    setGenerateMessage("");
    try {
      const response = await fetch("/api/postcard/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template,
          background,
          name,
          handle,
          photo,
          headline,
          body,
          closing,
          stat: "",
          statLabel: "",
          source,
          quoteHash: template === "quote" ? quoteHash : null,
          quoteText: template === "quote" ? headline : "",
          quoteAuthor: template === "quote" ? quoteAuthor : "",
          quoteCategory: template === "quote" ? currentCategory : "",
          storyHash: template === "story" ? storyHash : null,
          storySourceName: template === "story" ? storySourceName : "",
          storySourceTitle: template === "story" ? storySourceTitle : "",
          storySourceUrl: template === "story" ? storySourceUrl : "",
          storyCategory: template === "story" ? storyCategory : "",
          imageUrl: visualImageUrl,
          imageStoragePath: visualStoragePath,
          visualPrompt,
          motivationalSentence,
          visualConcept,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Could not save the PostCard.");
      setSaved(true);
      setSavedCardId(data.id);
    } catch (error) {
      setGenerateMessage(error instanceof Error ? error.message : "Could not save the PostCard.");
    } finally {
      setSaving(false);
    }
  }

  async function publishToLinkedIn() {
    if (linkedinPublished) return;
    if (!linkedinConnected) { router.push("/api/linkedin/connect"); return; }
    setLinkedinLoading(true);
    setLinkedinMessage("");
    try {
      const backgroundId = background;
      const imageDataUrl = await renderPngDataUrl(backgroundId);
      const response = await fetch("/api/linkedin/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commentary: linkedinCommentary,
          sourceUrl: null,
          sourceTitle: name ? "PostCard by " + name : "PostCard visual",
          imageDataUrl,
          includeSourceImage: false,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Could not publish to LinkedIn.");
      setLinkedinPublished(true);
      setLinkedinMessage("Published to your LinkedIn profile.");
    } catch (error) {
      setLinkedinMessage(error instanceof Error ? error.message : "Could not publish to LinkedIn.");
    } finally {
      setLinkedinLoading(false);
    }
  }

  async function downloadPng(backgroundId = background) {
    setDownloading(true);
    try {
      const svg = buildSvg(backgroundId);
      const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 1080;
        canvas.height = 1080;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(image, 0, 0);
        URL.revokeObjectURL(url);
        canvas.toBlob((png) => {
          if (!png) return;
          const downloadUrl = URL.createObjectURL(png);
          const a = document.createElement("a");
          a.href = downloadUrl;
          a.download = "postcard.png";
          a.click();
          URL.revokeObjectURL(downloadUrl);
        }, "image/png");
        setDownloading(false);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        setDownloading(false);
      };
      image.src = url;
    } catch {
      setDownloading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f7f5] text-neutral-900">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <header className="flex items-end justify-between border-b border-neutral-300/80 py-6 sm:py-7">
          <div>
            <Link href="/" className="font-serif text-[22px] font-semibold tracking-[-0.03em]">POSTCARD</Link>
            <div className="mt-0.5 text-[11px] uppercase tracking-[0.2em] text-neutral-500">AI visual studio</div>
          </div>
          <nav className="flex items-center gap-3 text-sm">
            <Link href="/" className="text-neutral-500 hover:text-neutral-900">PostCraft</Link>
            <Link
              href="/postcard/saved"
              className="rounded-full border border-neutral-900 bg-white px-4 py-2 text-xs font-semibold text-neutral-900 transition hover:bg-neutral-900 hover:text-white"
            >
              Saved PostCards →
            </Link>
          </nav>
        </header>

        <section className="mx-auto grid max-w-7xl grid-cols-1 gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)] lg:items-start lg:gap-12 lg:py-10">
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-[0.2em] text-neutral-500">Visual studio</div>
            <h1 className="mt-5 max-w-3xl font-serif text-5xl leading-[.98] tracking-[-0.045em] sm:text-7xl">
              Turn a story into a beautiful LinkedIn PostCard.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-neutral-600">
              Generate a short motivational or success story, choose a template, and publish to LinkedIn.
            </p>

            <div className="mt-10 border-t border-neutral-900 pt-7">
              <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">1 / Your brand <span className="font-normal tracking-normal">(optional)</span></div>
              {profileLocked && !editingProfile ? (
                <div className="mt-4 flex items-center justify-between rounded-lg border border-neutral-200 bg-white/60 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-neutral-900 text-xs font-semibold text-white">
                      {photo ? <NextImage src={photo} alt="" fill sizes="36px" unoptimized className="object-cover" /> : initial(name)}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{name}</div>
                      <div className="truncate text-xs text-neutral-500">{handle}</div>
                    </div>
                    <span className="text-xs font-medium text-green-700">✓ Saved</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingProfile(true)}
                    className="ml-4 shrink-0 text-xs font-semibold text-neutral-500 underline underline-offset-4 hover:text-neutral-900"
                  >
                    Edit
                  </button>
                </div>
              ) : (
                <>
                  <div className="mt-4 grid gap-5 sm:grid-cols-[120px_1fr_1fr] sm:items-end">
                    <div>
                      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => loadPhoto(e.target.files?.[0])} />
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border border-neutral-300 bg-neutral-900 text-center text-xs font-semibold text-white transition hover:opacity-90"
                        aria-label={photo ? "Change profile photo" : "Upload profile photo"}
                      >
                        {photo ? (
                          <NextImage src={photo} alt="" fill sizes="96px" unoptimized className="object-cover" />
                        ) : (
                          <span className="px-3">◉<br />Upload photo</span>
                        )}
                      </button>
                    </div>
                    <Field label="Your Name" value={name} onChange={setName} placeholder="e.g. Mahesh Paripalli" />
                    <Field label="Handle (e.g. @yourhandle)" value={handle} onChange={setHandle} placeholder="e.g. @maheshparipalli" />
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={saveProfile}
                      disabled={!name.trim() || !handle.trim()}
                      className="rounded-full border border-neutral-900 px-4 py-2 text-xs font-semibold hover:bg-neutral-900 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {profileSaving ? "Saving..." : "Save brand profile"}
                    </button>
                    <span className="text-[11px] text-neutral-400">Used on your PostCards and remembered for future cards.</span>
                  </div>
                </>
              )}
              {profileMessage && <div className="mt-3 text-[11px] text-neutral-500">{profileMessage}</div>}
            </div>

            <div className="mt-10 border-t border-neutral-900 pt-7">
              <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">2 / Choose a format</div>
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                {templates.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTemplate(item.id);
                      setCardGenerated(false);
                      setGenerateMessage("");
                      setSaved(false);
                      setSavedCardId(null);
                      setHeadline("");
                      setBody("");
                      setClosing("");
                      setVisualImageUrl(null);
                      setVisualStoragePath(null);
                      setVisualPrompt("");
                      setVisualConcept("");
                      setMotivationalSentence("");
                      setLinkedinPost("");
                      setQuoteHash(null);
                      setQuoteAuthor("");
                      setStoryHash(null);
                      setStorySourceName("");
                      setStorySourceTitle("");
                      setStorySourceUrl("");
                      setStoryCategory("");
                      setSource(
                        item.id === "quote"
                          ? "Inspirational quotes provided by ZenQuotes API"
                          : item.id === "story"
                            ? "Motivational story source"
                            : "Source: PostCard"
                      );
                    }}
                    className={`border px-4 py-4 text-left transition ${template === item.id ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 hover:border-neutral-900"}`}
                  >
                    <div className="text-sm font-semibold">{item.name}</div>
                    <div className={`mt-1 text-xs leading-5 ${template === item.id ? "text-neutral-300" : "text-neutral-500"}`}>{item.description}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 border border-neutral-200 bg-white px-4 py-4">
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">3 / Topic</div>
              <p className="mt-2 text-sm text-neutral-700">PostCraft randomly selects one of 9 topics for every new PostCard.</p>
              <p className="mt-1 text-[11px] leading-5 text-neutral-500">Leadership · Entrepreneurship · Discipline · Creativity · Learning · Courage · Success · Life · Sports</p>
            </div>

            <div className="mt-5">
              <button
                type="button"
                onClick={generateCardCopy}
                disabled={generating}
                className="flex w-full items-center justify-center rounded-md bg-[#1677e8] px-5 py-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0f67cf] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {generating ? "✦ Generating PostCard..." : "✦ Generate PostCard"}
              </button>
              <p className="mt-2 text-center text-[11px] text-neutral-400">Quotes use curated feeds; stories use source material; factual formats should be verified before publishing.</p>
            </div>



            <div className="mt-10 scroll-mt-8 border-t border-neutral-300 pt-7" id="postcard-editor">
              <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">4 / Edit your content</div>

              {template === "quote" ? (
                <div className="mt-5 space-y-5">
                  <Field label="Quote" value={headline} onChange={(value) => { setHeadline(value); setLinkedinPost(""); }} textarea />
                  <Field label="Author" value={body.replace(/^—\s*/, "")} onChange={(value) => { setBody(value ? `— ${value}` : ""); setQuoteAuthor(value); setLinkedinPost(""); }} />
                  <p className="text-[11px] leading-5 text-neutral-500">Quotes come from an external feed. Once you save or publish one, it is excluded from your future selections for 90 days.</p>
                </div>
              ) : template === "story" ? (
                <div className="mt-5 space-y-5">
                  <Field label={isDiscoverImport ? "Article headline" : isCreateImport ? "Post title" : "Story title"} value={headline} onChange={(value) => { setHeadline(value); if (!isCreateImport && !isDiscoverImport) setLinkedinPost(""); }} />
                  <Field label="Key points" value={body} onChange={(value) => { setBody(value); }} textarea />
                  <Field label="Lesson" value={closing} onChange={(value) => { setClosing(value); if (!isCreateImport && !isDiscoverImport) setLinkedinPost(""); }} textarea />
                  <p className="text-[11px] leading-5 text-neutral-500">
                    {isDiscoverImport
                      ? "Imported from Discover as a news article. The visual uses concise key points and a takeaway, while the complete LinkedIn post stays editable below."
                      : isCreateImport
                        ? "Created from your LinkedIn post. The visual uses a title, three concise key points and a takeaway. Your full LinkedIn post remains editable below."
                        : "PostCard reads current RSS feed items, then creates an original short story from the source material. The same source story is excluded for you for 90 days after saving."}
                  </p>
                  {storySourceName && (
                    <div className="space-y-2 text-[11px] leading-5 text-neutral-500">
                      <p>
                        Source material: <span className="font-medium text-neutral-700">{storySourceName}</span>
                        {storySourceTitle ? <> · {storySourceTitle}</> : null}
                        {storySourceUrl ? <> · <a href={storySourceUrl} target="_blank" rel="noreferrer" className="underline">open source</a></> : null}
                      </p>
                      {sourceProvenance && (
                        <div className="flex flex-wrap gap-2 uppercase tracking-[0.08em]">
                          <span className="rounded-full border border-neutral-300 px-2 py-0.5">
                            {sourceProvenance.contentSource === "youtube_transcript" ? "Verified YouTube transcript" : sourceProvenance.contentSource === "youtube_description" ? "YouTube description" : sourceProvenance.contentSource === "youtube_metadata" ? "YouTube metadata" : "Verified article"}
                          </span>
                          {sourceProvenance.transcriptMethod && sourceProvenance.transcriptMethod !== "none" && <span className="rounded-full border border-neutral-300 px-2 py-0.5">{sourceProvenance.transcriptMethod}</span>}
                          {sourceProvenance.transcriptConfidence && <span className="rounded-full border border-neutral-300 px-2 py-0.5">{sourceProvenance.transcriptConfidence} confidence</span>}
                          {sourceProvenance.transcriptLanguage && <span className="rounded-full border border-neutral-300 px-2 py-0.5">{sourceProvenance.transcriptLanguage}</span>}
                        </div>
                      )}
                      {sourceSummary && <p className="max-w-2xl">{sourceSummary}</p>}
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-5 space-y-5">
                  <Field
                    label={template === "success" ? "Story title" : template === "person" ? "Person" : template === "history" ? "Historical moment" : template === "thought" ? "Thought experiment" : "PostCard"}
                    value={headline}
                    onChange={(value) => { setHeadline(value); setLinkedinPost(""); }}
                  />
                  <Field
                    label={template === "success" ? "Story" : template === "person" ? "Why this person matters" : template === "history" ? "What happened" : template === "thought" ? "Explore the idea" : "Practice"}
                    value={body}
                    onChange={(value) => { setBody(value); setLinkedinPost(""); }}
                    textarea
                  />
                  <Field
                    label={template === "success" ? "Lesson" : template === "person" ? "Takeaway" : template === "history" ? "Why it matters today" : template === "thought" ? "Question to leave with the reader" : "Reflection"}
                    value={closing}
                    onChange={(value) => { setClosing(value); setLinkedinPost(""); }}
                    textarea
                  />
                  <p className="text-[11px] leading-5 text-neutral-500">
                    Generate creates a fresh version for this format. For people and historical moments, verify factual details before publishing.
                  </p>
                </div>
              )}

              {generateMessage && <div className="mt-5 text-xs text-neutral-600">{generateMessage}</div>}

              <div className="mt-8 border-t border-neutral-200 pt-7" id="linkedin-text-post">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">LinkedIn text post</div>
                    <h3 className="mt-1 font-serif text-xl tracking-tight">The text behind your PostCard</h3>
                    <p className="mt-1 text-xs leading-5 text-neutral-500">
                      {template === "quote"
                        ? "Turn the quote into a small human story with a natural lesson. The story is interpretive and does not invent facts about the quote author."
                        : isDiscoverImport
                          ? "This is the complete LinkedIn post from Discover. It remains editable and is intentionally separate from the text on the visual card."
                          : "This is the fuller post that will be published to LinkedIn. It is intentionally different from the text on the visual card."}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-2">
                    {template === "quote" && (
                      <button
                        type="button"
                        onClick={generateQuoteLinkedinStory}
                        disabled={quoteStoryGenerating || !headline.trim()}
                        className="rounded-full border border-neutral-900 bg-white px-3 py-2 text-xs font-semibold text-neutral-900 hover:bg-neutral-900 hover:text-white disabled:opacity-50"
                      >
                        {quoteStoryGenerating ? "Creating story..." : linkedinPost.trim() ? "Regenerate story" : "Create smart story"}
                      </button>
                    )}
                    {linkedinPost.trim() && (
                      <button type="button" onClick={() => navigator.clipboard?.writeText(linkedinPost)} className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:border-neutral-900 hover:text-neutral-900">
                        Copy text
                      </button>
                    )}
                  </div>
                </div>
                <textarea value={linkedinPost} onChange={(event) => setLinkedinPost(event.target.value)} placeholder={template === "quote" ? "Click “Create smart story” to turn this quote into a LinkedIn story." : "Generate a PostCard to create the LinkedIn text post."} rows={10} className="mt-4 w-full resize-y rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm leading-6 text-neutral-800 outline-none transition focus:border-neutral-900 focus:bg-white" aria-label="LinkedIn text post" />
                <div className="mt-2 flex items-center justify-between gap-4 text-[11px] text-neutral-400">
                  <span>{linkedinPost.trim() ? linkedinPost.trim().split(/\s+/).filter(Boolean).length + " words" : "No LinkedIn text generated yet."}</span>
                  {linkedinPost.trim() && <span>Edit it here before publishing.</span>}
                </div>
              </div>

              <div className="mt-5">
                <Field label="Source / footer" value={source} onChange={setSource} />
              </div>
            </div>

            <div className="mt-10 border-t border-neutral-300 pt-7">
              <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">5 / Choose a background</div>
              <div className="mt-4 grid grid-cols-4 gap-3">
                {backgrounds.map((item) => (
                  <button key={item.id} type="button" onClick={() => setBackground(item.id)} className="group text-left">
                    <span className={`relative block aspect-square overflow-hidden rounded-lg border-2 transition ${item.className} ${background === item.id ? "border-blue-500 ring-2 ring-blue-100" : "border-transparent group-hover:border-neutral-400"}`}>
                      {background === item.id && <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-[11px] font-bold text-white">✓</span>}
                    </span>
                    <span className="mt-1.5 block text-center text-[11px] text-neutral-500">{item.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={saveCard}
                disabled={saving}
                className={`rounded-full px-5 py-3 text-sm font-semibold transition ${saved ? "border border-green-600 bg-green-50 text-green-700" : "border border-neutral-900 bg-white text-neutral-900 hover:bg-neutral-100"} disabled:opacity-60`}
              >
                {saving ? "Saving..." : saved ? "✓ Saved" : "Save card"}
              </button>
              {savedCardId && (
                <>
                  <Link href={`/postcard/${savedCardId}`} className="border-b border-neutral-900 pb-1 text-xs font-medium">Open this card →</Link>
                  <Link href="/postcard/saved" className="border-b border-neutral-500 pb-1 text-xs font-medium text-neutral-600 hover:text-neutral-900">Open all saved cards →</Link>
                </>
              )}
              <button type="button" onClick={() => downloadPng()} disabled={downloading} className="rounded-full bg-neutral-900 px-5 py-3 text-sm font-semibold text-white hover:bg-neutral-700 disabled:opacity-50">
                {downloading ? "Creating card..." : "Download PNG →"}
              </button>
              <button
                type="button"
                onClick={publishToLinkedIn}
                disabled={linkedinLoading || linkedinPublished || !linkedinCommentary}
                className={`rounded-full px-5 py-3 text-sm font-semibold text-white transition ${linkedinPublished ? "cursor-not-allowed bg-neutral-400" : "bg-[#0A66C2] hover:bg-[#084f96]"} disabled:opacity-70`}
              >
                {linkedinLoading ? "Publishing..." : linkedinPublished ? "✓ Published to LinkedIn" : linkedinConnected ? "Publish to LinkedIn →" : "Connect LinkedIn →"}
              </button>
              <Link href="/postcard/saved" className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:border-neutral-900 hover:text-neutral-900">📁 Saved PostCards</Link>
              <span className="text-xs text-neutral-500">Ready for your LinkedIn feed</span>
              {(linkedinMessage || linkedinNotice) && <span className="w-full text-xs text-neutral-600">{linkedinMessage || linkedinNotice}</span>}
            </div>
          </div>

          <aside className="min-w-0 lg:sticky lg:top-8 lg:col-start-2 lg:row-start-1" aria-label="PostCard live preview">
            <section className="border border-neutral-200 bg-white p-4 shadow-sm sm:p-5" aria-live="polite">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">Live preview</div>
                  <h2 className="mt-1 font-serif text-xl tracking-tight">Your PostCard</h2>
                  <p className="mt-1 text-xs leading-5 text-neutral-500">
                    {cardGenerated ? "Your content is ready. Edit any text and the preview updates automatically." : "A live preview of your design. Generate content or edit the text to make it yours."}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${cardGenerated ? "bg-green-50 text-green-700" : "bg-neutral-100 text-neutral-500"}`}>
                  {cardGenerated ? "Content ready" : "Draft"}
                </span>
              </div>
              <div className="mx-auto w-full max-w-[620px] overflow-hidden rounded-lg border border-neutral-100 bg-neutral-50 shadow-sm [&>svg]:block [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: buildSvg() }} />
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" onClick={generateCardCopy} disabled={generating} className="rounded-full bg-[#1677e8] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0f67cf] disabled:cursor-not-allowed disabled:opacity-60">{generating ? "Generating..." : "Next Post →"}</button>
                <button type="button" onClick={() => downloadPng()} disabled={downloading} className="rounded-full border border-neutral-300 px-4 py-2.5 text-xs font-semibold text-neutral-800 transition hover:border-neutral-900 disabled:opacity-50">
                  {downloading ? "Creating PNG..." : "Download PNG"}
                </button>
              </div>
              {generateMessage && <p className="mt-3 text-xs leading-5 text-neutral-600">{generateMessage}</p>}
            </section>
          </aside>
        </section>
      </div>
    </main>
  );
}

function Field({ label, value, onChange, textarea = false, disabled = false, placeholder = "" }: { label: string; value: string; onChange: (value: string) => void; textarea?: boolean; disabled?: boolean; placeholder?: string }) {
  const className = "mt-2 w-full border-b border-neutral-300 bg-transparent px-0 py-2 text-sm outline-none transition focus:border-neutral-900";
  return (
    <label className="block">
      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">{label}</span>
      {textarea ? (
        <textarea rows={3} value={value} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={className + " resize-y leading-6 disabled:cursor-not-allowed disabled:text-neutral-400"} />
      ) : (
        <input value={value} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={className + " disabled:cursor-not-allowed disabled:text-neutral-400"} />
      )}
    </label>
  );
}

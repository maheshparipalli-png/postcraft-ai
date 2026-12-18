import type { createClient } from "@/lib/supabase/server";
import { isMissingRelationError } from "@/lib/ai/usage";
import {
  normalizeProjectInput,
  seedBrandProfileFromPostCard,
  type BrandProfileInput,
} from "./projects-domain";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function ensurePersonalWorkspace(supabase: ServerSupabase, userId: string) {
  const { data: existing, error: selectError } = await supabase
    .from("workspaces")
    .select("id,name,slug,created_at,updated_at")
    .eq("owner_user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (selectError) {
    if (isMissingRelationError(selectError)) return { workspace: null, migrationPending: true as const };
    throw selectError;
  }
  if (existing) return { workspace: existing, migrationPending: false as const };

  const { data: created, error: insertError } = await supabase
    .from("workspaces")
    .upsert(
      { owner_user_id: userId, name: "Personal Studio", slug: "personal" },
      { onConflict: "owner_user_id,slug" },
    )
    .select("id,name,slug,created_at,updated_at")
    .single();

  if (insertError) throw insertError;
  return { workspace: created, migrationPending: false as const };
}

export async function getBrandProfile(supabase: ServerSupabase, userId: string) {
  const { data, error } = await supabase
    .from("brand_profiles")
    .select("id,workspace_id,display_name,headline,handle,audience,industry,tone_rules,voice_samples,forbidden_phrases,is_default,updated_at")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (isMissingRelationError(error)) {
      const { data: legacy } = await supabase
        .from("postcard_profiles")
        .select("name,handle")
        .eq("user_id", userId)
        .maybeSingle();
      return { profile: null, seeded: seedBrandProfileFromPostCard(legacy), migrationPending: true as const };
    }
    throw error;
  }

  if (data) {
    return { profile: data, seeded: null, migrationPending: false as const };
  }

  const { data: legacy } = await supabase
    .from("postcard_profiles")
    .select("name,handle")
    .eq("user_id", userId)
    .maybeSingle();

  return { profile: null, seeded: seedBrandProfileFromPostCard(legacy), migrationPending: false as const };
}

export async function upsertBrandProfile(supabase: ServerSupabase, userId: string, input: BrandProfileInput) {
  const { workspace, migrationPending } = await ensurePersonalWorkspace(supabase, userId);
  if (migrationPending || !workspace) {
    throw new Error("Studio foundation migration (20261218103000_studio_foundation.sql) has not been applied yet.");
  }

  const { data: existing } = await supabase
    .from("brand_profiles")
    .select("id")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .limit(1)
    .maybeSingle();

  const payload = {
    workspace_id: workspace.id,
    user_id: userId,
    display_name: input.displayName,
    headline: input.headline,
    handle: input.handle,
    audience: input.audience,
    industry: input.industry,
    tone_rules: input.toneRules,
    voice_samples: input.voiceSamples,
    forbidden_phrases: input.forbiddenPhrases,
    is_default: true,
    updated_at: new Date().toISOString(),
  };

  const query = existing?.id
    ? supabase.from("brand_profiles").update(payload).eq("id", existing.id).eq("user_id", userId)
    : supabase.from("brand_profiles").insert(payload);

  const { data, error } = await query
    .select("id,workspace_id,display_name,headline,handle,audience,industry,tone_rules,voice_samples,forbidden_phrases,is_default,updated_at")
    .single();
  if (error) throw error;

  // Keep PostCard V2 signature profile aligned best-effort when handle is provided.
  if (input.handle) {
    await supabase
      .from("postcard_profiles")
      .upsert(
        { user_id: userId, name: input.displayName, handle: input.handle, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
  }

  return data;
}

export async function listStudioProjects(supabase: ServerSupabase, userId: string, limit = 25) {
  const { data, error } = await supabase
    .from("content_projects")
    .select("id,title,topic,source_kind,source_idea_id,status,summary,created_at,updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingRelationError(error)) return { projects: [], migrationPending: true as const };
    throw error;
  }

  return { projects: data ?? [], migrationPending: false as const };
}

export async function createStudioProject(supabase: ServerSupabase, userId: string, rawBody: unknown) {
  const input = normalizeProjectInput(rawBody);
  const { workspace, migrationPending } = await ensurePersonalWorkspace(supabase, userId);
  if (migrationPending || !workspace) {
    throw new Error("Studio foundation migration (20261218103000_studio_foundation.sql) has not been applied yet.");
  }

  const { profile } = await getBrandProfile(supabase, userId);

  const { data: project, error: projectError } = await supabase
    .from("content_projects")
    .insert({
      user_id: userId,
      workspace_id: workspace.id,
      brand_profile_id: profile?.id ?? null,
      title: input.title,
      topic: input.topic,
      source_kind: input.sourceKind,
      source_idea_id: input.sourceIdeaId,
      status: "intake",
      summary: input.summary,
    })
    .select("id,title,topic,source_kind,source_idea_id,status,summary,created_at,updated_at")
    .single();

  if (projectError) throw projectError;

  if (input.sourceUrl || input.summary) {
    await supabase.from("research_sources").insert({
      project_id: project.id,
      user_id: userId,
      url: input.sourceUrl,
      title: input.title,
      publisher: input.sourceUrl ? new URL(input.sourceUrl).hostname.replace(/^www\./, "") : "User note",
      content_source: input.sourceKind === "youtube" ? "youtube_metadata" : input.sourceUrl ? "article" : "user_note",
      extracted_text: input.summary,
      verified: false,
    });
  }

  await supabase.from("content_strategies").insert({
    project_id: project.id,
    user_id: userId,
    recommended_formats: ["text", "poster", "carousel"],
  });

  return project;
}

export async function getStudioProjectDetail(supabase: ServerSupabase, userId: string, projectId: string) {
  const { data: project, error } = await supabase
    .from("content_projects")
    .select("id,title,topic,source_kind,source_idea_id,status,summary,brand_profile_id,created_at,updated_at")
    .eq("id", projectId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    if (isMissingRelationError(error)) return { project: null, migrationPending: true as const };
    throw error;
  }
  if (!project) return { project: null, migrationPending: false as const };

  const [{ data: sources }, { data: strategy }, { data: deliverables }] = await Promise.all([
    supabase
      .from("research_sources")
      .select("id,url,title,publisher,content_source,extracted_text,claims,verified,created_at")
      .eq("project_id", project.id)
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("content_strategies")
      .select("id,editorial_angles,selected_angle,fact_gaps,recommended_formats,approved_at,updated_at")
      .eq("project_id", project.id)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("content_deliverables")
      .select("id,format,title,current_revision_id,status,legacy_post_id,legacy_video_project_id,created_at,updated_at")
      .eq("project_id", project.id)
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  return {
    project: {
      ...project,
      sources: sources ?? [],
      strategy: strategy ?? null,
      deliverables: deliverables ?? [],
    },
    migrationPending: false as const,
  };
}

export async function loadStudioDashboard(supabase: ServerSupabase, userId: string) {
  const [projectsResult, brandResult, postsRes, cardDraftsRes, videoProjectsRes, publicationsRes] = await Promise.all([
    listStudioProjects(supabase, userId, 10),
    getBrandProfile(supabase, userId),
    supabase
      .from("posts")
      .select("id,title,topic,status,updated_at,created_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(8),
    supabase
      .from("postcard_v2_drafts")
      .select("draft_id,title,origin,status,revision,updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(8),
    supabase
      .from("video_projects")
      .select("id,title,topic,aspect_ratio,status,updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(6),
    supabase
      .from("postcraft_publications")
      .select("id,source_title,publish_status,published_at,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const posts = postsRes.error ? [] : (postsRes.data ?? []);
  const cardDrafts = cardDraftsRes.error ? [] : (cardDraftsRes.data ?? []);
  const videoProjects = videoProjectsRes.error ? [] : (videoProjectsRes.data ?? []);
  const publications = publicationsRes.error ? [] : (publicationsRes.data ?? []);

  return {
    migrationPending: projectsResult.migrationPending || brandResult.migrationPending,
    projects: projectsResult.projects,
    brandProfile: brandResult.profile,
    seededBrandProfile: brandResult.seeded,
    legacyDrafts: {
      posts,
      cardDrafts,
      videoProjects,
    },
    publishing: {
      publishedCount: publications.filter((item) => item.publish_status === "published").length,
      recent: publications.slice(0, 5),
    },
  };
}

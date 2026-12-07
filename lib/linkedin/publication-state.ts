export const activePublicationStatuses = ["publishing", "published", "uncertain"] as const;

export type ActivePublicationStatus = (typeof activePublicationStatuses)[number];

export function publicationDuplicateMessage(status: string | null | undefined) {
  if (status === "published") return "This content has already been published.";
  return "A previous publishing attempt is still active or may have reached LinkedIn. Check your LinkedIn profile before retrying.";
}

export function failedReservationStatus(postRequestStarted: boolean): "failed" | "uncertain" {
  return postRequestStarted ? "uncertain" : "failed";
}

export function linkedinResponseIsUncertain(status: number) {
  return status === 408 || status >= 500;
}

export function isPublicationComplete(status: string | null | undefined) {
  return status === "published";
}

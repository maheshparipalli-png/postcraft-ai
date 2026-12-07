import type { Comment, HistoryItem } from "./types";
import type { ReviewItem } from "@/lib/comment-intelligence-v2/review-queue";

const FAVORITES_KEY = "comment-favorites";
const HISTORY_KEY = "comment-history";
const QUEUE_KEY = "comment-review-queue-v1";
const INTERESTS_KEY = "comment-review-interests-v1";
export function getReviewQueue(): ReviewItem[]{const value=read<ReviewItem[]>(QUEUE_KEY,[]);return Array.isArray(value)?value:[];}
export function saveReviewQueue(items:ReviewItem[]){write(QUEUE_KEY,items);}
export function getReviewInterests():string{const value=read<string>(INTERESTS_KEY,"");return typeof value==="string"?value:"";}
export function saveReviewInterests(value:string){write(INTERESTS_KEY,value);}
const MAX_HISTORY = 20;

function read<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Guest-mode persistence is best effort.
  }
}

export function getFavorites(): Record<string, Comment> {
  return read<Record<string, Comment>>(FAVORITES_KEY, {});
}

export function saveFavorite(comment: Comment) {
  const favorites = getFavorites();
  favorites[comment.id] = { ...comment, is_favorite: true };
  write(FAVORITES_KEY, favorites);
}

export function removeFavorite(id: string) {
  const favorites = getFavorites();
  delete favorites[id];
  write(FAVORITES_KEY, favorites);
}

export function getHistory(): HistoryItem[] {
  return read<HistoryItem[]>(HISTORY_KEY, []);
}

export function updateHistoryComment(comment: Comment) {
  write(HISTORY_KEY, getHistory().map(item => ({ ...item, comments: item.comments.map(previous => previous.id === comment.id ? comment : previous) })));
}

export function addHistory(item: HistoryItem) {
  const history = [item, ...getHistory().filter(existing => existing.id !== item.id)].slice(0, MAX_HISTORY);
  write(HISTORY_KEY, history);
}

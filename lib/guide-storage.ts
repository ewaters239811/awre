import type { GuideConversation, GuideMessage } from "@/lib/types";
import { createId } from "@/lib/id";

const STORAGE_KEY = "aura.guideConversations.v1";
export const GUIDE_CONVERSATIONS_CHANGED_EVENT = "clearpth:guide-conversations-changed";

export function createOpeningMessage(): GuideMessage {
  return {
    role: "assistant",
    content:
      "I am here. Tell me what is on your mind today, and we will find what needs to become clear.",
    createdAt: new Date().toISOString(),
  };
}

export function createConversation(): GuideConversation {
  const now = new Date().toISOString();

  return {
    id: createId("conversation"),
    title: "New conversation",
    createdAt: now,
    updatedAt: now,
    messages: [createOpeningMessage()],
  };
}

export function createUserMessage(content: string): GuideMessage {
  return {
    role: "user",
    content,
    createdAt: new Date().toISOString(),
  };
}

export function createAssistantMessage(content: string): GuideMessage {
  return {
    role: "assistant",
    content,
    createdAt: new Date().toISOString(),
  };
}

export function getGuideConversations(): GuideConversation[] {
  if (!isBrowser()) return [];

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getLatestGuideConversation() {
  return getGuideConversations()[0] ?? null;
}

export function replaceGuideConversations(conversations: GuideConversation[]) {
  if (!isBrowser()) return;

  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(
        conversations
          .map((conversation) => ({
            ...conversation,
            title: getConversationTitle(conversation),
          }))
          .sort(
            (a, b) =>
              new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
          ),
      ),
    );
    window.dispatchEvent(new Event(GUIDE_CONVERSATIONS_CHANGED_EVENT));
  } catch {
    // Safari private browsing or storage limits can block writes.
  }
}

export function saveGuideConversation(conversation: GuideConversation) {
  if (!isBrowser()) return;

  try {
    const conversations = getGuideConversations();
    const next = [
      {
        ...conversation,
        title: getConversationTitle(conversation),
        updatedAt: new Date().toISOString(),
      },
      ...conversations.filter((item) => item.id !== conversation.id),
    ];

    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(GUIDE_CONVERSATIONS_CHANGED_EVENT));
  } catch {
    // Safari private browsing or storage limits can block writes.
  }
}

export function deleteGuideConversation(id: string) {
  if (!isBrowser()) return [];

  try {
    const next = getGuideConversations().filter((item) => item.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(GUIDE_CONVERSATIONS_CHANGED_EVENT));
    return next;
  } catch {
    return [];
  }
}

export function clearGuideConversations() {
  try {
    if (isBrowser()) {
      localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new Event(GUIDE_CONVERSATIONS_CHANGED_EVENT));
    }
  } catch {
    // Storage may be unavailable in some browser modes.
  }
}

function getConversationTitle(conversation: GuideConversation) {
  const firstUserMessage = conversation.messages.find(
    (message) => message.role === "user",
  );

  if (!firstUserMessage) return conversation.title;

  const title = firstUserMessage.content.trim().replace(/\s+/g, " ");
  return title.length > 42 ? `${title.slice(0, 42)}...` : title;
}

function isBrowser() {
  return typeof window !== "undefined";
}

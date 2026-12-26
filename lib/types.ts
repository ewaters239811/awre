export type PillarName = "Thinking" | "Doing" | "Feeling";

export type CheckInDraft = {
  manifestationId?: string;
  desiredReality?: string;
  innerFoundation?: string;
  checkInJournal?: string;
  journalEntryId?: string;
  thinkingScore: number;
  willingScore: number;
  feelingScore: number;
  dominantThought: string;
  avoidedAction: string;
  currentFeeling: string;
  highestBeingChoice: string;
};

export type AlignmentPrescription = {
  thoughtCorrection: string;
  actionStep: string;
  embodimentPractice: string;
  identityAffirmation: string;
};

export type DeeperPerspective = {
  principleId: string;
  reflection: string;
  question: string;
  practice: string;
};

export type AiAlignment = AlignmentPrescription & {
  dailyGap?: string;
  summary: string;
  deeperPerspective?: DeeperPerspective | null;
};

export type AiMeditation = {
  title: string;
  intention: string;
  durationSeconds: number;
  script: string;
  closingPrompt: string;
};

export type HomeGapEvidence = {
  source: "check-in" | "journal" | "chat";
  sourceId: string;
  excerpt: string;
};

export type HomeGapKind = "pattern" | "shift" | "strength" | "snapshot" | "unclear";

export type PatternAnalysis = {
  title: string;
  reason: string;
  nextMove: string;
  nextDetail: string;
};

export type CheckInAction = {
  title: string;
  detail: string;
  source: "patterns" | "chosen";
  assignedAt: string;
  completedAt?: string;
  patternSignature?: string;
};

export type CheckInResult = CheckInDraft & {
  requiresAction?: boolean;
  gapAction?: CheckInAction;
  aiPatternAnalysis?: {
    signature: string;
    analysis: PatternAnalysis;
    generatedAt: string;
    pendingAccountSave?: boolean;
  };
  aiHomeGap?: {
    signature: string;
    statement: string;
    evidence?: HomeGapEvidence[];
    kind?: HomeGapKind;
    counterEvidence?: HomeGapEvidence[];
    generatedAt: string;
    pendingAccountSave?: boolean;
  };
  readAt?: string;
  id: string;
  createdAt: string;
  checkInDate?: string;
  beingScore: number;
  stateLabel: string;
  strongestPillar: PillarName;
  weakestPillar: PillarName;
  prescription: AlignmentPrescription;
  aiAlignment?: AiAlignment;
  aiMeditation?: AiMeditation;
  aiMeditationGeneratedAt?: string;
  aiMeditationContextSignature?: string;
  aiQuote?: string;
  aiGeneratedAt?: string;
  aiContextSignature?: string;
};

export type GuideMessage = {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

export type GuideConversation = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: GuideMessage[];
};

export type DailyRitual = {
  id: string;
  date: string;
  morningIntention: string;
  chosenBeing: string;
  protectedBoundary: string;
  eveningAlignment: string;
  eveningFragmentation: string;
  lesson: string;
  createdAt: string;
  updatedAt: string;
};

export type JournalEntry = {
  manifestationId?: string;
  id: string;
  date: string;
  content: string;
  alignedAction?: string;
  alignedActionCompletedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type OnboardingProfile = {
  manifestations?: ManifestationState;
  primaryGoal: string;
  currentChallenge: string;
  desiredState: string;
  birthDate?: string;
  practiceStyle: string;
  spiritualOpenness: string;
  commitmentLevel: string;
  guidanceTone: string;
  createdAt: string;
  updatedAt: string;
};

export const MANIFESTATION_CATEGORIES = [
  "Wealth",
  "Career",
  "Relationships",
  "Health",
  "Lifestyle",
  "Personal Growth",
  "Other",
] as const;
export type ManifestationCategory = (typeof MANIFESTATION_CATEGORIES)[number];
export type GoalDevelopment = {
  id: string;
  kind: "milestone" | "action" | "note";
  text: string;
  createdAt: string;
  completedAt?: string;
};
export type ManifestationGoal = {
  id: string;
  outcome: string;
  category: ManifestationCategory;
  targetDate?: string;
  identity: string;
  status: "active" | "archived" | "completed";
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  developments: GoalDevelopment[];
};
export type ManifestationState = {
  version: 1;
  goals: ManifestationGoal[];
  primaryGoalId: string | null;
  legacyGoalId?: string;
  innerFoundation: string;
};

export type BeingMetric = {
  label: string;
  value: string;
  detail: string;
};

export type BeingDashboardAnalysis = {
  archetype: string;
  summary: string;
  rootCause: string;
  hiddenDebt: string;
  leveragePoint: string;
  nextPractice: string;
};

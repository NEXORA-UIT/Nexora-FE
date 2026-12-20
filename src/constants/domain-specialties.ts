import { DOMAIN_CATEGORY_LABELS } from "@/constants/workspace";
import type { WorkspaceDomainCategory } from "@/types";

export interface DomainSpecialtyPreset {
  label: string;
  specialties: string[];
  skills: string[];
}

export const SKILL_TAG_LIMITS = {
  maxItems: 30,
  maxLength: 60,
} as const;

export const BOARD_MEMBER_LIMITS = {
  specialtyMaxLength: 120,
  githubUsernameMaxLength: 80,
  minActiveCards: 1,
  maxActiveCards: 100,
  defaultActiveCards: 5,
} as const;

export const PROFILE_FIELD_LIMITS = {
  headlineMaxLength: 160,
  bioMaxLength: 1000,
} as const;

/**
 * Normalizes a list of skill tags: trims whitespace, drops empty entries,
 * removes case-insensitive duplicates, and preserves first-seen order.
 */
export function normalizeSkills(skills: readonly string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const raw of skills) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(trimmed);
  }

  return normalized;
}

export const DOMAIN_SPECIALTY_PRESETS: Record<
  WorkspaceDomainCategory,
  DomainSpecialtyPreset
> = {
  SOFTWARE: {
    label: DOMAIN_CATEGORY_LABELS.SOFTWARE,
    specialties: [
      "Backend Engineering",
      "Frontend Engineering",
      "Fullstack Engineering",
      "QA Automation",
      "DevOps / Infrastructure",
      "UI/UX Design",
    ],
    skills: [
      "TypeScript",
      "React",
      "Node.js",
      "PostgreSQL",
      "Prisma",
      "Playwright",
      "Docker",
      "System Design",
    ],
  },
  MARKETING: {
    label: DOMAIN_CATEGORY_LABELS.MARKETING,
    specialties: [
      "Content Strategy",
      "Performance Marketing",
      "SEO & Organic Growth",
      "Social Media",
      "Brand Design",
    ],
    skills: [
      "Copywriting",
      "SEO",
      "Google Analytics",
      "Paid Ads",
      "Campaign Planning",
      "Social Media",
    ],
  },
  EVENT: {
    label: DOMAIN_CATEGORY_LABELS.EVENT,
    specialties: [
      "Event Production",
      "Logistics & Venue",
      "Sponsorship & Partnerships",
      "Communications & PR",
      "Guest Operations",
    ],
    skills: [
      "Run of Show",
      "Vendor Coordination",
      "Budgeting",
      "PR & Media",
      "Stage Management",
      "Risk Planning",
    ],
  },
  EDUCATION: {
    label: DOMAIN_CATEGORY_LABELS.EDUCATION,
    specialties: [
      "Curriculum Design",
      "Instruction / Teaching",
      "Assessment & QA",
      "Student Support",
      "Learning Technology",
    ],
    skills: [
      "Lesson Planning",
      "Instructional Design",
      "Rubric Design",
      "Facilitation",
      "LMS Administration",
      "Tutoring",
    ],
  },
  RESEARCH_ACADEMIC: {
    label: DOMAIN_CATEGORY_LABELS.RESEARCH_ACADEMIC,
    specialties: [
      "Literature Review",
      "Methodology & Experimentation",
      "Data Analysis",
      "Academic Writing",
      "Peer Review",
    ],
    skills: [
      "Research Design",
      "Statistical Analysis",
      "Python",
      "LaTeX",
      "Citation Management",
      "Data Visualization",
    ],
  },
  INTERNAL_OPERATIONS: {
    label: DOMAIN_CATEGORY_LABELS.INTERNAL_OPERATIONS,
    specialties: [
      "Operations Coordination",
      "Finance & Procurement",
      "People Operations / HR",
      "IT Support",
      "Process Improvement",
    ],
    skills: [
      "SOP Documentation",
      "Project Coordination",
      "Budget Tracking",
      "Stakeholder Management",
      "Excel / Sheets",
      "Automation",
    ],
  },
  OTHER: {
    label: DOMAIN_CATEGORY_LABELS.OTHER,
    specialties: [
      "Project Management",
      "Business Analysis",
      "Design",
      "Operations",
      "Quality Review",
    ],
    skills: [
      "Planning",
      "Documentation",
      "Communication",
      "Problem Solving",
      "Research",
      "Facilitation",
    ],
  },
};

const LABEL_TO_DOMAIN_MAP: Record<string, WorkspaceDomainCategory> = (() => {
  const map: Record<string, WorkspaceDomainCategory> = {
    "other / general": "OTHER",
    general: "OTHER",
  };

  for (const [domain, label] of Object.entries(DOMAIN_CATEGORY_LABELS)) {
    const key = domain as WorkspaceDomainCategory;
    map[key.toLowerCase()] = key;
    map[label.toLowerCase()] = key;
  }

  return map;
})();

/**
 * Resolves either a WorkspaceDomainCategory enum value or a human-readable
 * workspace.teamType label back into a canonical WorkspaceDomainCategory.
 */
export function resolveDomainCategory(
  teamType: string | null | undefined
): WorkspaceDomainCategory {
  if (!teamType) return "OTHER";
  const normalized = teamType.trim().toLowerCase();
  if (!normalized) return "OTHER";
  return LABEL_TO_DOMAIN_MAP[normalized] ?? "OTHER";
}

export function getDomainSpecialtyPreset(
  teamType: string | null | undefined
): DomainSpecialtyPreset {
  return DOMAIN_SPECIALTY_PRESETS[resolveDomainCategory(teamType)];
}

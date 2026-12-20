import { describe, expect, it } from "vitest";
import {
  DOMAIN_SPECIALTY_PRESETS,
  getDomainSpecialtyPreset,
  resolveDomainCategory,
} from "../domain-specialties";
import type { WorkspaceDomainCategory } from "@/types";

const ALL_DOMAINS: WorkspaceDomainCategory[] = [
  "SOFTWARE",
  "MARKETING",
  "EVENT",
  "EDUCATION",
  "RESEARCH_ACADEMIC",
  "INTERNAL_OPERATIONS",
  "OTHER",
];

describe("domain-specialties", () => {
  it("defines non-empty specialty and skill presets for all 7 workspace domains", () => {
    for (const domain of ALL_DOMAINS) {
      const preset = DOMAIN_SPECIALTY_PRESETS[domain];
      expect(preset).toBeDefined();
      expect(preset.specialties.length).toBeGreaterThan(0);
      expect(preset.skills.length).toBeGreaterThan(0);
    }
  });

  it("resolves exact enum values and display labels back to WorkspaceDomainCategory", () => {
    expect(resolveDomainCategory("SOFTWARE")).toBe("SOFTWARE");
    expect(resolveDomainCategory("Software Engineering")).toBe("SOFTWARE");
    expect(resolveDomainCategory("MARKETING")).toBe("MARKETING");
    expect(resolveDomainCategory("Marketing")).toBe("MARKETING");
    expect(resolveDomainCategory("Event Management")).toBe("EVENT");
    expect(resolveDomainCategory("Education")).toBe("EDUCATION");
    expect(resolveDomainCategory("Research & Academic")).toBe("RESEARCH_ACADEMIC");
    expect(resolveDomainCategory("Internal Operations")).toBe("INTERNAL_OPERATIONS");
    expect(resolveDomainCategory("General")).toBe("OTHER");
    expect(resolveDomainCategory("Other / General")).toBe("OTHER");
  });

  it("falls back to OTHER for unknown, null, or empty teamType values", () => {
    expect(resolveDomainCategory(null)).toBe("OTHER");
    expect(resolveDomainCategory(undefined)).toBe("OTHER");
    expect(resolveDomainCategory("")).toBe("OTHER");
    expect(resolveDomainCategory("Unknown Team")).toBe("OTHER");
  });

  it("returns the matching preset via getDomainSpecialtyPreset", () => {
    const preset = getDomainSpecialtyPreset("Marketing");
    expect(preset).toEqual(DOMAIN_SPECIALTY_PRESETS.MARKETING);
  });
});

import { describe, expect, it } from "vitest";
import {
  boardMemberProfileSchema,
  profileSchema,
} from "../profile.schema";

describe("profile and board member schemas", () => {
  it("accepts valid Unicode profile fields", () => {
    const result = profileSchema.safeParse({
      fullName: "Phan Gia Đạt",
      headline: "Kỹ sư Frontend & AI",
      skills: ["React", "TypeScript", "Thiết kế UI"],
      bio: "Chuyên xây dựng giao diện dễ dùng và hiệu năng cao.",
    });
    expect(result.success).toBe(true);
  });

  it("rejects headline > 160, bio > 1000, skills > 30, or skill > 60 chars", () => {
    expect(
      profileSchema.safeParse({
        fullName: "Alice",
        headline: "a".repeat(161),
        skills: [],
        bio: "",
      }).success
    ).toBe(false);

    expect(
      profileSchema.safeParse({
        fullName: "Alice",
        headline: "",
        skills: [],
        bio: "b".repeat(1001),
      }).success
    ).toBe(false);

    expect(
      profileSchema.safeParse({
        fullName: "Alice",
        headline: "",
        skills: Array.from({ length: 31 }, (_, i) => `Skill ${i}`),
        bio: "",
      }).success
    ).toBe(false);

    expect(
      profileSchema.safeParse({
        fullName: "Alice",
        headline: "",
        skills: ["s".repeat(61)],
        bio: "",
      }).success
    ).toBe(false);
  });

  it("validates boardMemberProfileSchema constraints accurately", () => {
    expect(
      boardMemberProfileSchema.safeParse({
        specialty: "Frontend Engineering",
        skills: ["React", "Kiểm thử E2E"],
        maxActiveCards: 5,
        githubUsername: "@phangiadat",
      }).success
    ).toBe(true);

    expect(
      boardMemberProfileSchema.safeParse({
        specialty: "",
        skills: [],
        maxActiveCards: 0,
        githubUsername: "",
      }).success
    ).toBe(false);

    expect(
      boardMemberProfileSchema.safeParse({
        specialty: "",
        skills: [],
        maxActiveCards: 101,
        githubUsername: "",
      }).success
    ).toBe(false);

    expect(
      boardMemberProfileSchema.safeParse({
        specialty: "",
        skills: [],
        maxActiveCards: 2.5,
        githubUsername: "",
      }).success
    ).toBe(false);

    expect(
      boardMemberProfileSchema.safeParse({
        specialty: "a".repeat(121),
        skills: [],
        maxActiveCards: 5,
        githubUsername: "",
      }).success
    ).toBe(false);

    expect(
      boardMemberProfileSchema.safeParse({
        specialty: "",
        skills: [],
        maxActiveCards: 5,
        githubUsername: "g".repeat(81),
      }).success
    ).toBe(false);
  });
});

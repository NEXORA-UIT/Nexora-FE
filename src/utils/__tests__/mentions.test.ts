import { describe, expect, it } from "vitest";
import type { BoardMember } from "@/types";
import {
  MENTION_MAX_COMMENT_LENGTH,
  applyMentionInsertion,
  buildMentionCandidates,
  filterMentionCandidates,
  findActiveMentionQuery,
  hydrateCommentMentions,
  normalizeSearchText,
  serializeCommentMentions,
} from "../mentions";

const U_ALICE = "11111111-1111-4111-8111-111111111111";
const U_DAT = "22222222-2222-4222-8222-222222222222";
const U_MINH_1 = "aaaa1111-3333-4333-8333-333333333333";
const U_MINH_2 = "bbbb2222-4444-4444-8444-444444444444";
const U_FORMER = "99999999-9999-4999-8999-999999999999";

const MEMBERS: BoardMember[] = [
  { id: U_ALICE, name: "Alice Smith", initials: "AS", role: "PM" },
  {
    id: U_DAT,
    name: "Phan Gia Đạt",
    initials: "PGĐ",
    role: "MEMBER",
    githubUsername: "phangiadat",
  },
  { id: U_MINH_1, name: "Minh Nguyen", initials: "MN", role: "MEMBER" },
  { id: U_MINH_2, name: "Minh Nguyen", initials: "MN", role: "MEMBER" },
];

describe("mentions utils", () => {
  it("normalizes Vietnamese accents and case", () => {
    expect(normalizeSearchText("Phan Gia Đạt")).toBe("phan gia dat");
    expect(normalizeSearchText("  Đức Anh  ")).toBe("duc anh");
  });

  it("hides current user and disambiguates duplicate names with #shortId", () => {
    const candidates = buildMentionCandidates(MEMBERS, U_ALICE);
    expect(candidates.some((c) => c.id === U_ALICE)).toBe(false);
    const minhs = candidates.filter((c) => c.name === "Minh Nguyen");
    expect(minhs.map((m) => m.displayToken)).toEqual([
      "Minh Nguyen#aaaa",
      "Minh Nguyen#bbbb",
    ]);
  });

  it("filters candidates accent-insensitively by name or githubUsername and includes @all", () => {
    const candidates = buildMentionCandidates(MEMBERS, U_ALICE);
    const byName = filterMentionCandidates(candidates, "dat");
    expect(byName.members.map((m) => m.id)).toEqual([U_DAT]);
    expect(byName.includeAll).toBe(false);

    const byGithub = filterMentionCandidates(candidates, "phangiadat");
    expect(byGithub.members.map((m) => m.id)).toEqual([U_DAT]);

    const allMatch = filterMentionCandidates(candidates, "al");
    expect(allMatch.includeAll).toBe(true);
    expect(filterMentionCandidates(candidates, "all ").includeAll).toBe(false);
    expect(filterMentionCandidates(candidates, "Phan ").members.map((m) => m.id)).toEqual([
      U_DAT,
    ]);
    expect(filterMentionCandidates(candidates, "Phan Gia Đạt ").members).toHaveLength(0);

    const emptyQuery = filterMentionCandidates(candidates, "");
    expect(emptyQuery.includeAll).toBe(true);
    expect(emptyQuery.members).toHaveLength(3);

    const solo = buildMentionCandidates([MEMBERS[0]], U_ALICE);
    expect(filterMentionCandidates(solo, "").includeAll).toBe(false);
  });

  it("finds active @ query only at valid boundaries and ignores emails or code", () => {
    expect(findActiveMentionQuery("@dat", 4)).toEqual({ start: 0, end: 4, query: "dat" });
    expect(findActiveMentionQuery("@ ", 2)).toBeNull();
    expect(findActiveMentionQuery("hi @ph", 6)).toEqual({ start: 3, end: 6, query: "ph" });
    expect(findActiveMentionQuery("(@al", 4)).toEqual({ start: 1, end: 4, query: "al" });
    expect(findActiveMentionQuery("dev@nexora.vn", 13)).toBeNull();
    expect(findActiveMentionQuery("check `@dat", 11)).toBeNull();
    expect(findActiveMentionQuery("check `@ok` @dat", 16)).toEqual({
      start: 12,
      end: 16,
      query: "dat",
    });
    expect(findActiveMentionQuery("```\n@dat\n```", 8)).toBeNull();
    expect(findActiveMentionQuery("~~~\n@dat", 8)).toBeNull();
  });

  it("inserts mention token cleanly with trailing space", () => {
    expect(applyMentionInsertion("hi @da", 3, 6, "Phan Gia Đạt")).toEqual({
      nextValue: "hi @Phan Gia Đạt ",
      caretIndex: 17,
    });
    expect(applyMentionInsertion("hi @da next", 3, 6, "Phan Gia Đạt")).toEqual({
      nextValue: "hi @Phan Gia Đạt next",
      caretIndex: 17,
    });
  });

  it("serializes tracked mentions (longest-first), expands @all without self or dupes, and ignores code blocks", () => {
    const shortId = "55555555-5555-4555-8555-555555555555";
    const longId = "66666666-6666-4666-8666-666666666666";
    const team: BoardMember[] = [
      ...MEMBERS,
      { id: shortId, name: "An", initials: "AN" },
      { id: longId, name: "An Nguyen", initials: "AN" },
    ];
    const tracked = new Map<string, string>([
      ["An", shortId],
      ["An Nguyen", longId],
      ["Phan Gia Đạt", U_DAT],
    ]);

    const res = serializeCommentMentions(
      "cc @An Nguyen and @An, skip `@An` and ```\n@all\n```",
      team,
      U_ALICE,
      tracked
    );
    expect(res.content).toBe(`cc @${longId} and @${shortId}, skip \`@An\` and \`\`\`\n@all\n\`\`\``);
    expect(res.hasAllMention).toBe(false);
    expect(res.exceededMaxLength).toBe(false);

    const editedOut = serializeCommentMentions(
      "Hey @Phan Gia edited",
      team,
      U_ALICE,
      tracked
    );
    expect(editedOut.content).toBe("Hey @Phan Gia edited");

    const allRes = serializeCommentMentions(
      "@all please review, esp. @Phan Gia Đạt",
      MEMBERS,
      U_ALICE,
      tracked
    );
    expect(allRes.hasAllMention).toBe(true);
    expect(allRes.allRecipientCount).toBe(3);
    expect(allRes.content).toBe(
      `@${U_MINH_1} @${U_MINH_2} please review, esp. @${U_DAT}`
    );
  });

  it("flags exceededMaxLength when expanded @all pushes comment past 10,000 chars", () => {
    const hugeMembers: BoardMember[] = Array.from({ length: 300 }, (_, i) => ({
      id: `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`,
      name: `Member ${i}`,
      initials: "M",
    }));
    const res = serializeCommentMentions("@all", hugeMembers, undefined, new Map());
    expect(res.content.length).toBeGreaterThan(MENTION_MAX_COMMENT_LENGTH);
    expect(res.exceededMaxLength).toBe(true);
  });

  it("hydrates @<uuid> back to displayToken outside code blocks and preserves unknown UUIDs", () => {
    const raw = `Hi @${U_DAT}, **@${U_MINH_1}**, @${U_FORMER}, code \`@${U_DAT}\``;
    const { draft, trackedMentions } = hydrateCommentMentions(raw, MEMBERS);
    expect(draft).toBe(
      `Hi @Phan Gia Đạt, **@Minh Nguyen#aaaa**, @${U_FORMER}, code \`@${U_DAT}\``
    );
    expect(trackedMentions.get("Phan Gia Đạt")).toBe(U_DAT);
    expect(trackedMentions.get("Minh Nguyen#aaaa")).toBe(U_MINH_1);
    expect(trackedMentions.has(U_FORMER)).toBe(false);
  });

  it("handles markdown bold wrappers, backtick info strings, stray backticks, and repeated @all", () => {
    const tracked = new Map<string, string>([["Phan Gia Đạt", U_DAT]]);

    expect(
      serializeCommentMentions("**@Phan Gia Đạt**", MEMBERS, U_ALICE, tracked).content
    ).toBe(`**@${U_DAT}**`);
    expect(
      serializeCommentMentions("```code``` @Phan Gia Đạt", MEMBERS, U_ALICE, tracked).content
    ).toBe(`\`\`\`code\`\`\` @${U_DAT}`);
    expect(
      serializeCommentMentions("Don`t forget @Phan Gia Đạt", MEMBERS, U_ALICE, tracked).content
    ).toBe(`Don\`t forget @${U_DAT}`);
    expect(
      serializeCommentMentions("@all hi, ping again @all", MEMBERS, U_ALICE, tracked).content
    ).toBe(`@${U_DAT} @${U_MINH_1} @${U_MINH_2} hi, ping again @all`);
  });
});

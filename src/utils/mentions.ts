import type { BoardMember } from "@/types";

export const MENTION_MAX_COMMENT_LENGTH = 10_000;
export const ALL_MENTION_TOKEN = "all";

const MENTION_UUID_SOURCE =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const MENTION_UUID_RE = new RegExp(`@(${MENTION_UUID_SOURCE})`, "gi");
const ALL_MENTION_RE = /@all(?=$|[\s.,!?;:)\]*"'~}])/gi;
const LEADING_BOUNDARY_RE = /[\s([\]{>*"'~]/;

export interface MentionCandidate {
  id: string;
  name: string;
  displayToken: string;
  initials: string;
  avatarUrl?: string;
  role?: string;
  functionalRole?: BoardMember["functionalRole"];
  specialty?: string | null;
  githubUsername?: string | null;
}

export interface ActiveMentionQuery {
  start: number;
  end: number;
  query: string;
}

export interface FilteredMentions {
  includeAll: boolean;
  allRecipientCount: number;
  members: MentionCandidate[];
}

export interface SerializedMentionsResult {
  content: string;
  exceededMaxLength: boolean;
  hasAllMention: boolean;
  allRecipientCount: number;
}

interface TextRange {
  start: number;
  end: number;
}

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
  data?: Record<string, unknown>;
}

const SKIP_AST_TYPES = new Set([
  "code",
  "inlineCode",
  "link",
  "linkReference",
  "html",
]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isValidLeadingBoundary(text: string, index: number): boolean {
  if (index <= 0) return true;
  return LEADING_BOUNDARY_RE.test(text[index - 1]);
}

export function normalizeSearchText(value: string): string {
  return normalizeQueryText(value).trim();
}

function normalizeQueryText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

export function computeMemberDisplayTokens(
  members: readonly BoardMember[]
): Map<string, string> {
  const uniqueMembers: BoardMember[] = [];
  const seenIds = new Set<string>();
  const nameCounts = new Map<string, number>();

  for (const member of members) {
    const id = member.id.toLowerCase();
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    uniqueMembers.push(member);
    const normName = normalizeSearchText(member.name);
    nameCounts.set(normName, (nameCounts.get(normName) ?? 0) + 1);
  }

  const tokens = new Map<string, string>();
  const usedTokens = new Set<string>();

  for (const member of uniqueMembers) {
    const cleanName = member.name.trim();
    const normName = normalizeSearchText(cleanName);
    let token = cleanName;
    if ((nameCounts.get(normName) ?? 0) > 1) {
      const short4 = member.id.slice(0, 4).toLowerCase();
      token = `${cleanName}#${short4}`;
      if (usedTokens.has(token.toLowerCase())) {
        token = `${cleanName}#${member.id.slice(0, 8).toLowerCase()}`;
      }
    }
    usedTokens.add(token.toLowerCase());
    tokens.set(member.id.toLowerCase(), token);
  }

  return tokens;
}

export function buildMentionCandidates(
  members: readonly BoardMember[],
  currentUserId?: string
): MentionCandidate[] {
  const selfId = currentUserId?.toLowerCase();
  const displayTokens = computeMemberDisplayTokens(members);
  const seenIds = new Set<string>();
  const candidates: MentionCandidate[] = [];

  for (const member of members) {
    const id = member.id.toLowerCase();
    if (seenIds.has(id) || (selfId && id === selfId)) continue;
    seenIds.add(id);
    candidates.push({
      id: member.id,
      name: member.name.trim(),
      displayToken: displayTokens.get(id) ?? member.name.trim(),
      initials: member.initials || member.name.trim().charAt(0).toUpperCase(),
      avatarUrl: member.avatarUrl,
      role: member.role,
      functionalRole: member.functionalRole,
      specialty: member.specialty,
      githubUsername: member.githubUsername,
    });
  }

  return candidates;
}

export function filterMentionCandidates(
  candidates: readonly MentionCandidate[],
  query: string,
  limit = 6
): FilteredMentions {
  const normalizedQuery = normalizeQueryText(query);
  const includeAll =
    candidates.length > 0 &&
    (normalizedQuery === "" || ALL_MENTION_TOKEN.includes(normalizedQuery));

  const matched = normalizedQuery
    ? candidates.filter((candidate) => {
        const haystacks = [
          candidate.name,
          candidate.displayToken,
          candidate.githubUsername ?? "",
        ];
        return haystacks.some((item) =>
          normalizeSearchText(item).includes(normalizedQuery)
        );
      })
    : [...candidates];

  return {
    includeAll,
    allRecipientCount: candidates.length,
    members: matched.slice(0, limit),
  };
}

/**
 * Computes character ranges covered by fenced code blocks (``` / ~~~)
 * and inline backtick code spans so mention parsing skips code verbatim.
 */
function getCodeRanges(
  text: string,
  options: { suppressUnclosedInline?: boolean } = {}
): TextRange[] {
  const { suppressUnclosedInline = true } = options;
  const ranges: TextRange[] = [];
  let i = 0;
  const len = text.length;

  while (i < len) {
    const isLineStart = i === 0 || text[i - 1] === "\n";
    if (isLineStart) {
      let indentEnd = i;
      while (indentEnd < len && indentEnd - i < 3 && text[indentEnd] === " ") {
        indentEnd++;
      }
      const fenceChar = text[indentEnd];
      if (fenceChar === "`" || fenceChar === "~") {
        let fenceLen = 0;
        while (text[indentEnd + fenceLen] === fenceChar) {
          fenceLen++;
        }
        if (fenceLen >= 3) {
          const lineBreak = text.indexOf("\n", indentEnd + fenceLen);
          const infoString =
            lineBreak === -1
              ? text.slice(indentEnd + fenceLen)
              : text.slice(indentEnd + fenceLen, lineBreak);
          // Per CommonMark §4.5, backtick fence info strings cannot contain backticks.
          if (fenceChar !== "`" || !infoString.includes("`")) {
            let scan = lineBreak === -1 ? len : lineBreak + 1;
            let closeEnd = len;

            while (scan < len) {
              let closeIndent = scan;
              while (
                closeIndent < len &&
                closeIndent - scan < 3 &&
                text[closeIndent] === " "
              ) {
                closeIndent++;
              }
              let closeLen = 0;
              while (text[closeIndent + closeLen] === fenceChar) {
                closeLen++;
              }
              const nextNl = text.indexOf("\n", scan);
              const afterFence = closeIndent + closeLen;
              const restOfLine =
                nextNl === -1
                  ? text.slice(afterFence)
                  : text.slice(afterFence, nextNl);
              if (closeLen >= fenceLen && restOfLine.trim() === "") {
                closeEnd = nextNl === -1 ? len : nextNl + 1;
                break;
              }
              if (nextNl === -1) break;
              scan = nextNl + 1;
            }

            ranges.push({ start: i, end: closeEnd });
            i = closeEnd;
            continue;
          }
        }
      }
    }

    if (text[i] === "`") {
      let tickLen = 0;
      while (text[i + tickLen] === "`") {
        tickLen++;
      }
      let search = i + tickLen;
      let closingStart = -1;
      while (search < len) {
        if (text[search] !== "`") {
          search++;
          continue;
        }
        let runLen = 0;
        while (text[search + runLen] === "`") {
          runLen++;
        }
        if (runLen === tickLen) {
          closingStart = search;
          break;
        }
        search += runLen;
      }
      if (closingStart !== -1) {
        const end = closingStart + tickLen;
        ranges.push({ start: i, end });
        i = end;
        continue;
      }
      if (suppressUnclosedInline) {
        // Typing-time heuristic: suppress dropdown after an unclosed backtick on the current line.
        const lineEnd = text.indexOf("\n", i + tickLen);
        const end = lineEnd === -1 ? len : lineEnd;
        ranges.push({ start: i, end });
        i = end;
        continue;
      }
      i += tickLen;
      continue;
    }

    i++;
  }

  return ranges;
}

function isIndexInRanges(index: number, ranges: readonly TextRange[]): boolean {
  return ranges.some((range) => index >= range.start && index < range.end);
}

function splitByCodeRanges(
  text: string,
  options: { suppressUnclosedInline?: boolean } = {}
): Array<{ text: string; isCode: boolean; offset: number }> {
  const ranges = getCodeRanges(text, options);
  if (ranges.length === 0) {
    return [{ text, isCode: false, offset: 0 }];
  }
  const segments: Array<{ text: string; isCode: boolean; offset: number }> = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start > cursor) {
      segments.push({
        text: text.slice(cursor, range.start),
        isCode: false,
        offset: cursor,
      });
    }
    segments.push({
      text: text.slice(range.start, range.end),
      isCode: true,
      offset: range.start,
    });
    cursor = range.end;
  }
  if (cursor < text.length) {
    segments.push({
      text: text.slice(cursor),
      isCode: false,
      offset: cursor,
    });
  }
  return segments;
}

export function findActiveMentionQuery(
  value: string,
  caretIndex: number
): ActiveMentionQuery | null {
  if (caretIndex <= 0 || caretIndex > value.length) return null;
  const codeRanges = getCodeRanges(value, { suppressUnclosedInline: true });
  if (isIndexInRanges(caretIndex - 1, codeRanges)) return null;

  const minIndex = Math.max(0, caretIndex - 48);
  for (let idx = caretIndex - 1; idx >= minIndex; idx--) {
    const ch = value[idx];
    if (ch === "\n" || ch === "\r" || ch === "`" || ch === "]" || ch === ")") {
      return null;
    }
    if (ch === "@") {
      if (!isValidLeadingBoundary(value, idx)) return null;
      if (isIndexInRanges(idx, codeRanges)) return null;
      const query = value.slice(idx + 1, caretIndex);
      if (query.includes("@") || query.startsWith(" ")) return null;
      return { start: idx, end: caretIndex, query };
    }
  }
  return null;
}

export function applyMentionInsertion(
  value: string,
  start: number,
  end: number,
  token: string
): { nextValue: string; caretIndex: number } {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const suffix = after.startsWith(" ") ? "" : " ";
  const inserted = `@${token}${suffix}`;
  return {
    nextValue: `${before}${inserted}${after}`,
    caretIndex: start + inserted.length + (suffix === "" ? 1 : 0),
  };
}

export function serializeCommentMentions(
  draft: string,
  members: readonly BoardMember[],
  currentUserId: string | undefined,
  trackedMentions: ReadonlyMap<string, string>
): SerializedMentionsResult {
  const candidates = buildMentionCandidates(members, currentUserId);
  const allRecipientIds = candidates.map((candidate) => candidate.id);
  const segments = splitByCodeRanges(draft, { suppressUnclosedInline: false });

  const tokenEntries = [...trackedMentions.entries()]
    .filter(([token]) => token.trim().length > 0)
    .sort((a, b) => b[0].length - a[0].length);

  const tokenRegex =
    tokenEntries.length > 0
      ? new RegExp(
          `@(${tokenEntries
            .map(([token]) => escapeRegExp(token))
            .join("|")})(?=$|[\\s.,!?;:)\\]*"'~}])`,
          "g"
        )
      : null;

  const explicitIds = new Set<string>();
  const afterExplicit = segments.map((segment) => {
    if (segment.isCode || !tokenRegex) return segment;
    tokenRegex.lastIndex = 0;
    const replaced = segment.text.replace(
      tokenRegex,
      (fullMatch, token: string, matchIndex: number) => {
        const absIndex = segment.offset + matchIndex;
        if (!isValidLeadingBoundary(draft, absIndex)) {
          return fullMatch;
        }
        const userId = trackedMentions.get(token);
        if (!userId) return fullMatch;
        explicitIds.add(userId.toLowerCase());
        return `@${userId}`;
      }
    );
    return { ...segment, text: replaced };
  });

  let hasAllMention = false;
  let allExpanded = false;
  const serialized = afterExplicit
    .map((segment) => {
      if (segment.isCode || allRecipientIds.length === 0) return segment.text;
      ALL_MENTION_RE.lastIndex = 0;
      return segment.text.replace(
        ALL_MENTION_RE,
        (fullMatch, matchIndex: number) => {
          if (allExpanded) return fullMatch;
          // Use segment-local boundary check since earlier replacements may shift lengths.
          if (
            matchIndex > 0 &&
            !LEADING_BOUNDARY_RE.test(segment.text[matchIndex - 1])
          ) {
            return fullMatch;
          }
          if (
            matchIndex === 0 &&
            segment.offset > 0 &&
            !LEADING_BOUNDARY_RE.test(draft[segment.offset - 1])
          ) {
            return fullMatch;
          }
          hasAllMention = true;
          allExpanded = true;
          const remaining = allRecipientIds.filter(
            (id) => !explicitIds.has(id.toLowerCase())
          );
          const targets = remaining.length > 0 ? remaining : allRecipientIds;
          return targets.map((id) => `@${id}`).join(" ");
        }
      );
    })
    .join("");

  return {
    content: serialized,
    exceededMaxLength: serialized.trim().length > MENTION_MAX_COMMENT_LENGTH,
    hasAllMention,
    allRecipientCount: allRecipientIds.length,
  };
}

export function hydrateCommentMentions(
  rawContent: string,
  members: readonly BoardMember[]
): { draft: string; trackedMentions: Map<string, string> } {
  const displayTokens = computeMemberDisplayTokens(members);
  const trackedMentions = new Map<string, string>();
  const segments = splitByCodeRanges(rawContent, { suppressUnclosedInline: false });

  const draft = segments
    .map((segment) => {
      if (segment.isCode) return segment.text;
      MENTION_UUID_RE.lastIndex = 0;
      return segment.text.replace(
        MENTION_UUID_RE,
        (fullMatch, uuid: string, matchIndex: number) => {
          if (!isValidLeadingBoundary(rawContent, segment.offset + matchIndex)) {
            return fullMatch;
          }
          const lowerId = uuid.toLowerCase();
          const token = displayTokens.get(lowerId);
          if (!token) return fullMatch;
          trackedMentions.set(token, uuid);
          return `@${token}`;
        }
      );
    })
    .join("");

  return { draft, trackedMentions };
}

function splitTextIntoMentionNodes(
  value: string,
  memberNames: ReadonlyMap<string, string>,
  selfId?: string
): MdastNode[] | null {
  MENTION_UUID_RE.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let nodes: MdastNode[] | null = null;

  while ((match = MENTION_UUID_RE.exec(value)) !== null) {
    const matchIndex = match.index;
    if (!isValidLeadingBoundary(value, matchIndex)) {
      continue;
    }
    const lowerId = match[1].toLowerCase();
    const resolvedName = memberNames.get(lowerId);
    const label = resolvedName ?? "Former member";
    const isSelf = Boolean(selfId && lowerId === selfId);
    const isMissing = !resolvedName;

    if (!nodes) nodes = [];
    if (matchIndex > lastIndex) {
      nodes.push({ type: "text", value: value.slice(lastIndex, matchIndex) });
    }
    nodes.push({
      type: "nexoraMention",
      data: {
        hName: "span",
        hProperties: {
          "data-mention-id": lowerId,
          ...(isSelf ? { "data-mention-self": "true" } : {}),
          ...(isMissing ? { "data-mention-missing": "true" } : {}),
        },
      },
      children: [{ type: "text", value: `@${label}` }],
    });
    lastIndex = matchIndex + match[0].length;
  }

  if (!nodes) return null;
  if (lastIndex < value.length) {
    nodes.push({ type: "text", value: value.slice(lastIndex) });
  }
  return nodes;
}

function transformMentionsTree(
  node: MdastNode,
  memberNames: ReadonlyMap<string, string>,
  selfId?: string
): void {
  if (!node.children || SKIP_AST_TYPES.has(node.type)) return;

  for (let idx = 0; idx < node.children.length; idx++) {
    const child = node.children[idx];
    if (child.type === "text" && typeof child.value === "string") {
      const replacement = splitTextIntoMentionNodes(
        child.value,
        memberNames,
        selfId
      );
      if (replacement) {
        node.children.splice(idx, 1, ...replacement);
        idx += replacement.length - 1;
      }
    } else {
      transformMentionsTree(child, memberNames, selfId);
    }
  }
}

/**
 * Zero-dependency remark AST plugin that converts raw `@<uuid>` tokens
 * outside code/links into safe hast `span[data-mention-id]` nodes.
 */
export function createRemarkMentions(
  members: readonly BoardMember[],
  currentUserId?: string
): () => (tree: MdastNode) => void {
  const memberNames = new Map<string, string>();
  for (const member of members) {
    memberNames.set(member.id.toLowerCase(), member.name.trim());
  }
  const selfId = currentUserId?.toLowerCase();

  return () => (tree: MdastNode) => {
    transformMentionsTree(tree, memberNames, selfId);
  };
}

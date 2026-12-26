// Moves unfinished checkboxes out of one heading's section and into another
// note's copy of the same section. Pure string manipulation so it's testable
// without touching the vault.

// Any list item with a checkbox, once the quote marks of a callout are off.
const CHECKBOX_RE = /^(\s*)(?:[-*+]|\d+[.)])\s+\[([^\]])\]/;
const QUOTE_MARK_RE = /^\s*>\s?/;
const HEADING_RE = /^(#+)\s/;

function indentOf(line: string): number {
  return line.match(/^\s*/)?.[0].length ?? 0;
}

function headingLevel(line: string): number | null {
  const match = line.match(HEADING_RE);
  return match ? match[1].length : null;
}

// To do, in progress and delegated: the open states of obsidian-lhak-task
// (`OPEN_TASK_CHARS`). Anything else stays where it is, such as cancelled `[-]`
// and `[<]`, which marks a timeline note and not a task.
const UNFINISHED_MARKERS = [" ", "/", ">"];

// How many quotes or callouts deep a line is.
function quoteDepth(line: string): number {
  let depth = 0;
  for (let rest = line; QUOTE_MARK_RE.test(rest); rest = rest.replace(QUOTE_MARK_RE, "")) depth++;
  return depth;
}

// The line without its outermost `depth` quote marks, or null if it has fewer.
function unquote(line: string, depth: number): string | null {
  let rest = line;
  for (let i = 0; i < depth; i++) {
    if (!QUOTE_MARK_RE.test(rest)) return null;
    rest = rest.replace(QUOTE_MARK_RE, "");
  }
  return rest;
}

// Finds [headingLineIndex, sectionEndIndex) for the first line that matches
// `heading` exactly. The section ends at the next heading of the same or
// shallower level, or at end of file.
function findSection(
  lines: string[],
  heading: string
): { headingIndex: number; sectionEnd: number } | null {
  const targetLevel = headingLevel(heading);
  if (targetLevel === null) return null;

  const headingIndex = lines.findIndex((line) => line.trim() === heading.trim());
  if (headingIndex === -1) return null;

  let sectionEnd = lines.length;
  for (let i = headingIndex + 1; i < lines.length; i++) {
    const level = headingLevel(lines[i]);
    if (level !== null && level <= targetLevel) {
      sectionEnd = i;
      break;
    }
  }

  return { headingIndex, sectionEnd };
}

interface Block {
  start: number;
  end: number; // exclusive
  unfinished: boolean; // only meaningful for checkbox blocks
}

// Groups section lines into top-level blocks. A checkbox line's block also
// swallows every following line indented deeper than it (nested checkboxes,
// notes, etc.), so the whole subtree travels together. In a callout, only lines
// of that callout can belong to it.
function groupBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const depth = quoteDepth(lines[i]);
    const checkboxMatch = (unquote(lines[i], depth) ?? "").match(CHECKBOX_RE);
    if (!checkboxMatch) {
      blocks.push({ start: i, end: i + 1, unfinished: false });
      i++;
      continue;
    }

    const indent = checkboxMatch[1].length;
    const unfinished = UNFINISHED_MARKERS.includes(checkboxMatch[2]);
    let end = i + 1;
    while (end < lines.length) {
      const line = unquote(lines[end], depth);
      if (line === null || line.trim() === "" || indentOf(line) <= indent) break;
      end++;
    }
    blocks.push({ start: i, end, unfinished });
    i = end;
  }
  return blocks;
}

// The text of every unfinished top-level checkbox block in the heading's
// section, in order. Empty if the heading isn't found.
export function extractUnfinishedBlocks(content: string, heading: string): string[] {
  const lines = content.split("\n");
  const section = findSection(lines, heading);
  if (!section) return [];

  const sectionLines = lines.slice(section.headingIndex + 1, section.sectionEnd);
  return groupBlocks(sectionLines)
    .filter((block) => block.unfinished)
    .map((block) => sectionLines.slice(block.start, block.end).join("\n"));
}

// Removes the given blocks from the heading's section in `content`, one
// occurrence each. A block that has since been edited no longer matches and
// stays, as does everything else.
export function removeBlocks(content: string, heading: string, blocks: string[]): string {
  const lines = content.split("\n");
  const section = findSection(lines, heading);
  if (!section) return content;

  const sectionLines = lines.slice(section.headingIndex + 1, section.sectionEnd);
  const pending = [...blocks];
  const kept = groupBlocks(sectionLines).flatMap((block) => {
    const blockLines = sectionLines.slice(block.start, block.end);
    const match = block.unfinished ? pending.indexOf(blockLines.join("\n")) : -1;
    if (match === -1) return blockLines;
    pending.splice(match, 1);
    return [];
  });

  return [
    ...lines.slice(0, section.headingIndex + 1),
    ...kept,
    ...lines.slice(section.sectionEnd),
  ].join("\n");
}

// A block out of its callout: the quote marks its first line has come off every
// line, and a quote inside the task stays.
function asPlainLines(block: string): string[] {
  const lines = block.split("\n");
  const depth = quoteDepth(lines[0]);
  return lines.map((line) => unquote(line, depth) ?? line);
}

// Inserts the blocks at the bottom of `heading`'s section in `content`, as plain
// tasks even if they came from a callout. If the heading isn't present, appends a
// new "heading + items" block at the end of the file instead, so items are never
// silently dropped.
export function insertRolledOverItems(content: string, heading: string, blocks: string[]): string {
  if (!blocks.length) return content;
  const items = blocks.flatMap(asPlainLines);

  const lines = content.split("\n");
  const section = findSection(lines, heading);

  if (!section) {
    const trimmed = content.replace(/\n+$/, "");
    return `${trimmed}\n\n${heading}\n${items.join("\n")}\n`;
  }

  const newLines = [
    ...lines.slice(0, section.sectionEnd),
    ...items,
    ...lines.slice(section.sectionEnd),
  ];

  return newLines.join("\n");
}

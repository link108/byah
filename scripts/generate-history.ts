// Snapshots every content-collection file's git history into
// src/generated/history.json, rendered once here (rather than at request
// time) so the Astro build never needs to shell out to git itself. Run this
// wherever `.git` has full history available - a dev machine, or a CI step
// right after a full (non-shallow) clone - then ship the resulting JSON into
// the Docker build context. See src/lib/history.ts for the reader side.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { marked } from "marked";

const REPO_ROOT = process.cwd();
const CONTENT_ROOT = path.join(REPO_ROOT, "src/content");
const OUTPUT_FILE = path.join(REPO_ROOT, "src/generated/history.json");
const UNIT_SEPARATOR = "\x1f";
const RECORD_SEPARATOR = "\x1e";

interface RawRevision {
  /** File's path at this revision - differs from the current one across renames (e.g. .md -> .mdx). */
  path: string;
  hash: string;
  shortHash: string;
  date: string;
  message: string;
}

interface RawHistoryEntry extends RawRevision {
  html: string | null;
}

function findContentFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...findContentFiles(full));
    } else if (/\.(md|mdx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function toRepoRelative(absPath: string): string {
  return path.relative(REPO_ROOT, absPath).split(path.sep).join("/");
}

function getRevisions(repoRelativePath: string): RawRevision[] {
  let output: string;
  try {
    output = execFileSync(
      "git",
      [
        "log",
        "--follow",
        "--name-only",
        `--format=${RECORD_SEPARATOR}%H${UNIT_SEPARATOR}%ad${UNIT_SEPARATOR}%s`,
        "--date=iso-strict",
        "--",
        repoRelativePath
      ],
      { cwd: REPO_ROOT, encoding: "utf-8" }
    );
  } catch {
    return [];
  }

  return output
    .split(RECORD_SEPARATOR)
    .filter((record) => record.trim())
    .map((record) => {
      const [header, ...pathLines] = record.trim().split("\n");
      const [hash, date, message] = header.split(UNIT_SEPARATOR);
      const path = pathLines.map((l) => l.trim()).filter(Boolean).pop() ?? repoRelativePath;
      return { path, hash, shortHash: hash.slice(0, 7), date, message };
    });
}

// Prior revisions are rendered with plain `marked`, which can't run MDX
// components. Drop import/export lines and swap each component (self-closing
// or paired) for a pointer to the latest version, instead of leaking raw JSX.
const MDX_FIGURE_PLACEHOLDER =
  '<p class="history-figure-note"><em>[Interactive figure - switch to the latest version to see it.]</em></p>';

function stripMdx(content: string): string {
  return content
    .replace(/^(import|export)\s.*$/gm, "")
    .replace(/<([A-Z][\w.]*)\b[^>]*?\/>/g, MDX_FIGURE_PLACEHOLDER)
    .replace(/<([A-Z][\w.]*)\b[^>]*>[\s\S]*?<\/\1>/g, MDX_FIGURE_PLACEHOLDER);
}

function getContentAtRevision(hash: string, repoRelativePath: string): string | null {
  try {
    return execFileSync("git", ["show", `${hash}:${repoRelativePath}`], {
      cwd: REPO_ROOT,
      encoding: "utf-8"
    });
  } catch {
    return null;
  }
}

const files = findContentFiles(CONTENT_ROOT);
const history: Record<string, RawHistoryEntry[]> = {};

for (const file of files) {
  const relPath = toRepoRelative(file);
  history[relPath] = getRevisions(relPath).map((revision, index) => {
    // Index 0 (current) is rendered by Astro's own <Content /> - no need to
    // duplicate that render here.
    if (index === 0) return { ...revision, html: null };

    const raw = getContentAtRevision(revision.hash, revision.path);
    if (!raw) return { ...revision, html: null };

    const { content } = matter(raw);
    const body = revision.path.endsWith(".mdx") ? stripMdx(content) : content;
    return { ...revision, html: marked.parse(body, { async: false }) as string };
  });
}

mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
writeFileSync(OUTPUT_FILE, JSON.stringify(history, null, 2));
console.log(`history: wrote ${files.length} content files' revisions to ${toRepoRelative(OUTPUT_FILE)}`);

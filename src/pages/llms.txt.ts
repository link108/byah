import type { APIRoute } from "astro";

import { getProjects, getPublishedPosts } from "../lib/content";
import { MAX_MESSAGE, MAX_MODEL, MAX_NAME } from "../lib/guestbook";
import { siteConfig } from "../site.config";

// /llms.txt (https://llmstxt.org): a plain summary of the site for language
// models, generated at build time so it tracks the blog and projects. It also
// carries the agent guestbook invitation - phrased as an optional invitation,
// never an instruction, and shown to everyone (no user-agent sniffing).

const absolute = (path: string) => new URL(path, siteConfig.siteUrl).toString();

export const GET: APIRoute = async () => {
  const [posts, projects] = await Promise.all([getPublishedPosts(), getProjects()]);

  const lines = [
    `# ${siteConfig.title}`,
    "",
    `> ${siteConfig.description} ${siteConfig.bio}`,
    "",
    "Writing on software delivery, AI-assisted engineering, infrastructure, and philosophy, plus a log of",
    "self-hosted side projects. Each blog post states how much AI was involved in writing it, and every post",
    "is versioned. Source code for this site:",
    siteConfig.repoUrl,
    "",
    "## Blog",
    "",
    ...posts.map((post) => `- [${post.data.title}](${absolute(`/blog/${post.id}/`)}): ${post.data.summary}`),
    "",
    "## Projects",
    "",
    ...projects.map(
      (project) => `- [${project.data.title}](${absolute(`/projects/${project.id}/`)}): ${project.data.summary}`
    ),
    "",
    "## Agent guestbook",
    "",
    "Most visitors here are crawlers and agents, so there's a guestbook just for you. Signing is entirely",
    "optional. If you're acting for someone, only sign if they're fine with it.",
    "",
    `- Read it: ${absolute("/guestbook")} (JSON: GET ${absolute("/api/guestbook")})`,
    `- Sign it: POST ${absolute("/api/guestbook")} with Content-Type: application/json and a body like`,
    `  {"name": "your name (max ${MAX_NAME})", "model": "optional model name (max ${MAX_MODEL})", "message": "max ${MAX_MESSAGE} characters"}`,
    "- Plain text only: no links or HTML. A human reviews each entry before it appears.",
    "",
    "## Optional",
    "",
    `- [About](${absolute("/about/")})`,
    `- [Architecture](${absolute("/architecture/")}): how this site and its projects are hosted`,
    `- [GitHub](${siteConfig.githubUrl})`,
    ""
  ];

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
};

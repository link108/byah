import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import node from "@astrojs/node";

export default defineConfig({
  site: "https://byah.org",
  output: "static",
  // Required the moment any route opts out of prerendering (see
  // src/pages/beernbbq/{beers,food,results}.astro) — the rest of the site
  // still prerenders to static HTML as before. See homelab deploy notes
  // before merging: this changes dist/'s shape and the current
  // Dockerfile/nginx.conf don't run a Node process yet.
  adapter: node({ mode: "standalone" }),
  integrations: [
    mdx(),
    // Project subdomains stay out of the sitemap on purpose: listing them sent
    // every crawler straight at deckforge's affiliate links. The project pages
    // still link to them.
    sitemap({
      filter: (page) =>
        !page.includes("/beernbbq") &&
        !page.includes("/dinner-reservations") &&
        !page.includes("/llms.txt")
    })
  ]
});

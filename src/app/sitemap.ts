import { posts } from "@/content/blog";
import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: "https://www.lanecroporra.com/", lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: "https://www.lanecroporra.com/como-jugar", lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: "https://www.lanecroporra.com/blog", lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    ...posts.map((p) => ({
      url: `https://www.lanecroporra.com/blog/${p.slug}`,
      lastModified: new Date(p.updated ?? p.date),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    { url: "https://www.lanecroporra.com/legal", lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];
}

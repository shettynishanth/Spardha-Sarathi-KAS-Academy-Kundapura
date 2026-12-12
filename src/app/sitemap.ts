import type { MetadataRoute } from "next";
import { INSTITUTE_CONFIG } from "@/config/site";
import { COURSES } from "@/data/institute";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = INSTITUTE_CONFIG.websiteUrl;

  const staticRoutes = [
    "",
    "/about",
    "/courses",
    "/faculty",
    "/admissions",
    "/results",
    "/news",
    "/events",
    "/gallery",
    "/contact",
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: route === "" ? 1 : 0.8,
  }));

  const courseRoutes = COURSES.map((course) => ({
    url: `${baseUrl}/courses/${course.slug}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  return [...staticRoutes, ...courseRoutes];
}

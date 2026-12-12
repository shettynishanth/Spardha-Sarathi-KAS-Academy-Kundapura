import type { MetadataRoute } from "next";
import { INSTITUTE_CONFIG } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/"],
    },
    sitemap: `${INSTITUTE_CONFIG.websiteUrl}/sitemap.xml`,
  };
}

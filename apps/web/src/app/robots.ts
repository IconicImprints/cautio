import type { MetadataRoute } from "next";
import { siteServer } from "@/content/site.server";

export default function robots(): MetadataRoute.Robots {
  if (!siteServer.indexable) {
    return {
      rules: { userAgent: "*", disallow: "/" },
    };
  }
  return {
    rules: { userAgent: "*", allow: "/" },
  };
}

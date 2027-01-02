import { formatDate } from "@r5industries/starwind-ui/lib/format";
import { blogPostingStructuredData } from "@r5industries/starwind-ui/lib/structured-data";
import type { CollectionEntry } from "astro:content";

import { SITE_TITLE, SITE_URL } from "~/config";

export function postMetadata(post: CollectionEntry<"blog">, coverImageSrc: string) {
  const siteBaseUrl = SITE_URL.startsWith("http") ? SITE_URL : `https://${SITE_URL}`;
  const canonicalUrl = new URL(`/resources/${post.id}/`, siteBaseUrl).toString();
  const publishDateIso = formatDate(post.data.pubDate, "iso");
  const postTopics = Array.from(new Set(post.data.tags ?? [])).filter(
    (tag): tag is string => typeof tag === "string" && tag.length > 0,
  );
  const articleStructuredData = blogPostingStructuredData({
    headline: post.data.title,
    description: post.data.description,
    datePublished: publishDateIso,
    url: canonicalUrl,
    image: new URL(coverImageSrc, siteBaseUrl),
    author: post.data.author,
    publisher: { "@type": "Person", name: SITE_TITLE },
    keywords: postTopics,
  });
  return { articleStructuredData, publishDateIso, postTopics };
}

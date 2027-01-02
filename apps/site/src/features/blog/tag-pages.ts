import { slugify } from "@r5industries/starwind-ui/lib/string";

export interface TagPage<Post> {
  slug: string;
  /** The spelling shown on the page: the first tag that produced this slug. */
  tag: string;
  posts: Post[];
}

/**
 * One page per tag slug. Tags that slugify alike ("PLA+" and "pla") share a page instead of
 * colliding in `getStaticPaths`, and a tag with nothing left after slugifying is skipped, since it
 * has no URL to live at.
 */
export function tagPages<Post>(
  posts: readonly Post[],
  tagsOf: (post: Post) => readonly unknown[] | undefined,
): TagPage<Post>[] {
  const pages = new Map<string, TagPage<Post>>();
  for (const post of posts) {
    const seen = new Set<string>();
    for (const tag of tagsOf(post) ?? []) {
      if (typeof tag !== "string" || !tag) continue;
      const slug = slugify(tag);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const page = pages.get(slug) ?? { slug, tag, posts: [] };
      page.posts.push(post);
      pages.set(slug, page);
    }
  }
  return [...pages.values()];
}

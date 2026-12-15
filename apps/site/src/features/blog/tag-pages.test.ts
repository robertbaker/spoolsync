import { expect, test } from "bun:test";

import { tagPages } from "./tag-pages";

type Post = { id: string; tags?: unknown[] };
const pages = (posts: Post[]) => tagPages(posts, (post) => post.tags);

test("tags that slugify alike share one page, listing each post once", () => {
  const result = pages([
    { id: "a", tags: ["Drying", "drying "] },
    { id: "b", tags: ["drying"] },
  ]);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({ slug: "drying", tag: "Drying" });
  expect(result[0]!.posts.map((post) => post.id)).toEqual(["a", "b"]);
});

test("a tag with no usable characters is skipped, and non-strings are ignored", () => {
  expect(pages([{ id: "a", tags: ["???", "", 4, null, "PLA"] }]).map((page) => page.slug)).toEqual([
    "pla",
  ]);
  expect(pages([{ id: "a" }])).toEqual([]);
});

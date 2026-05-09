/**
 * Shared helpers for issue document keys / anchors.
 *
 * `slugifyDocumentKey` mirrors the historical IssueDetail/NewIssueDialog
 * implementations so anchors generated from markdown links resolve to the
 * same `id="document-<key>"` rendered by IssueDocumentsSection.
 */
export function slugifyDocumentKey(input: string): string {
  const slug = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "document";
}

/**
 * If `href` looks like a relative link to a markdown file (e.g. `report.md`,
 * `./notes/plan.markdown`), return the slugified document key. Returns null
 * for absolute URLs, root-relative paths, hash-only links, or non-markdown
 * targets.
 */
export function parseRelativeMarkdownDocumentKey(
  href: string | undefined | null,
): string | null {
  if (!href) return null;
  // Reject anything with a protocol, root-relative path, hash-only, or other schemes.
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(href)) return null;
  // Drop query / hash to inspect the path.
  const path = href.split(/[?#]/)[0] ?? "";
  if (!/\.(md|markdown)$/i.test(path)) return null;
  // Take the final path segment as the file name.
  const segments = path.split("/").filter(Boolean);
  const filename = segments[segments.length - 1] ?? path;
  const baseName = filename.replace(/\.(md|markdown)$/i, "");
  if (!baseName) return null;
  return slugifyDocumentKey(baseName);
}

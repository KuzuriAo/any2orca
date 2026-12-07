// SPDX-License-Identifier: AGPL-3.0-or-later

export interface SiteMetadataConfig {
  url: string | null;
  isOfficial: boolean;
}

export const OFFICIAL_SITE_URL = "https://any2orca.com";
export const MAX_SITE_URL_LENGTH = 2048;

/**
 * Escapes characters for safe inclusion within HTML attribute values.
 */
export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Escapes characters for safe inclusion within XML element content.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Strips non-printable ASCII control characters and truncates for error messages.
 */
export function sanitizeRejectedValue(val: string, maxLen = 80): string {
  const clean = val.replace(/[\x00-\x1f\x7f-\x9f]/g, "");
  if (clean.length > maxLen) {
    return clean.slice(0, maxLen) + "...";
  }
  return clean;
}

function failValidation(raw: string, reason: string): never {
  const sanitized = sanitizeRejectedValue(raw);
  throw new Error(
    `Invalid VITE_SITE_URL: "${sanitized}". ${reason} Expected "http:" or "https:" URL with no query, fragment, credentials, or trailing slash (letters, digits, and -._~/ in path), or "none" for an unindexed private copy.`
  );
}

/**
 * Resolves and strictly validates the site URL from the build-time setting (VITE_SITE_URL).
 * - unset: defaults to the official site URL (https://any2orca.com)
 * - "none" / "false" / "null" / "off" / empty: indicates a private, unindexed copy without a public URL
 * - valid http/https URL: validated and normalized (lowercase scheme and host, no default port, no trailing slash)
 *
 * Any malformed or hostile input fails the build with a descriptive error.
 */
export function parseSiteUrl(raw: string | undefined): SiteMetadataConfig {
  if (raw === undefined) {
    return { url: null, isOfficial: false };
  }

  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (!trimmed || lower === "none" || lower === "false" || lower === "null" || lower === "off") {
    return { url: null, isOfficial: false };
  }

  if (trimmed.length > MAX_SITE_URL_LENGTH) {
    failValidation(trimmed, "URL exceeds maximum length of 2,048 characters.");
  }

  // Reject whitespace, newlines, control characters, quotes, angle brackets, or backslashes
  if (/[\s\r\n\t<>"\\]/.test(trimmed) || trimmed.includes("\x27")) {
    failValidation(trimmed, "URL contains disallowed characters.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    failValidation(trimmed, "Value is not a valid URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    failValidation(trimmed, `Protocol "${parsed.protocol}" is not supported.`);
  }

  if (parsed.username || parsed.password) {
    failValidation(trimmed, "User credentials are not allowed.");
  }

  if (parsed.search) {
    failValidation(trimmed, "Query strings are not allowed.");
  }

  if (parsed.hash) {
    failValidation(trimmed, "URL fragments (#) are not allowed.");
  }

  if (!parsed.hostname) {
    failValidation(trimmed, "Hostname is missing.");
  }

  const validHostRegex = /^([a-zA-Z0-9]([a-zA-Z0-9\-]*[a-zA-Z0-9])?\.)*[a-zA-Z0-9]([a-zA-Z0-9\-]*[a-zA-Z0-9])?$|^\[[a-fA-F0-9:]+\]$/;
  if (!validHostRegex.test(parsed.hostname)) {
    failValidation(trimmed, "Hostname contains invalid characters.");
  }

  const rawPath = parsed.pathname;
  if (rawPath && rawPath !== "/") {
    if (!/^\/[a-zA-Z0-9\-._~/]*$/.test(rawPath)) {
      failValidation(trimmed, "Path contains invalid characters.");
    }
  }

  const scheme = parsed.protocol.toLowerCase();
  const host = parsed.hostname.toLowerCase();
  let port = "";
  if (parsed.port) {
    if ((scheme === "http:" && parsed.port !== "80") || (scheme === "https:" && parsed.port !== "443")) {
      port = `:${parsed.port}`;
    }
  }
  const cleanPath = (rawPath === "/" ? "" : rawPath).replace(/\/+$/, "");
  const normalized = `${scheme}//${host}${port}${cleanPath}`;

  if (normalized.length > MAX_SITE_URL_LENGTH) {
    failValidation(trimmed, "Normalized URL exceeds maximum length of 2,048 characters.");
  }

  return {
    url: normalized,
    isOfficial: normalized === OFFICIAL_SITE_URL,
  };
}

/**
 * Updates or cleans metadata tags in index.html to reflect the target site URL.
 */
export function transformHtmlMetadata(html: string, config: SiteMetadataConfig): string {
  if (config.isOfficial) {
    return html;
  }

  let result = html;

  if (config.url) {
    const targetUrl = config.url;
    const escapedUrl = escapeHtmlAttr(targetUrl);
    const jsonLdImage = JSON.stringify(`${targetUrl}/og-image-any2orca-v4.png`);

    result = result.replace(
      /<link rel="canonical" href="https:\/\/any2orca\.com(\/faq\/|\/)?" \/>/,
      (_m, suffix = "/") => `<link rel="canonical" href="${escapedUrl}${suffix || "/"}" />`
    );
    result = result.replace(
      /\n\s*<meta name="google-site-verification" content="[^"]*" \/>/,
      ""
    );
    result = result.replace(
      /<meta property="og:url" content="https:\/\/any2orca\.com(\/faq\/|\/)?" \/>/,
      (_m, suffix = "/") => `<meta property="og:url" content="${escapedUrl}${suffix || "/"}" />`
    );
    result = result.replace(
      /<meta property="og:image" content="https:\/\/any2orca\.com\/og-image-any2orca-v4\.png" \/>/,
      `<meta property="og:image" content="${escapedUrl}/og-image-any2orca-v4.png" />`
    );
    result = result.replace(
      /<meta name="twitter:url" content="https:\/\/any2orca\.com(\/faq\/|\/)?" \/>/,
      (_m, suffix = "/") => `<meta name="twitter:url" content="${escapedUrl}${suffix || "/"}" />`
    );
    result = result.replace(
      /<meta name="twitter:image" content="https:\/\/any2orca\.com\/og-image-any2orca-v4\.png" \/>/,
      `<meta name="twitter:image" content="${escapedUrl}/og-image-any2orca-v4.png" />`
    );
    result = result.replace(
      /"url":\s*"https:\/\/any2orca\.com(\/faq\/|\/)?"/,
      (_m, suffix = "/") => `"url": ${JSON.stringify(`${targetUrl}${suffix || "/"}`)}`
    );
    result = result.replace(
      /"image":\s*"https:\/\/any2orca\.com\/og-image-any2orca-v4\.png"/,
      `"image": ${jsonLdImage}`
    );
  } else {
    // Private / local copy: instruct search crawlers not to index this copy
    result = result.replace(
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/>/,
      "<meta name=\"robots\" content=\"noindex, nofollow\" />"
    );
    // Remove canonical and remote-pointing tags, keep local image path
    result = result.replace(
      /\n\s*<link rel="canonical" href="https:\/\/any2orca\.com(?:\/faq\/|\/)?" \/>/,
      ""
    );
    result = result.replace(
      /\n\s*<meta name="google-site-verification" content="[^"]*" \/>/,
      ""
    );
    result = result.replace(
      /\n\s*<meta property="og:url" content="https:\/\/any2orca\.com(?:\/faq\/|\/)?" \/>/,
      ""
    );
    result = result.replace(
      /<meta property="og:image" content="https:\/\/any2orca\.com\/og-image-any2orca-v4\.png" \/>/,
      "<meta property=\"og:image\" content=\"/og-image-any2orca-v4.png\" />"
    );
    result = result.replace(
      /\n\s*<meta name="twitter:url" content="https:\/\/any2orca\.com(?:\/faq\/|\/)?" \/>/,
      ""
    );
    result = result.replace(
      /<meta name="twitter:image" content="https:\/\/any2orca\.com\/og-image-any2orca-v4\.png" \/>/,
      "<meta name=\"twitter:image\" content=\"/og-image-any2orca-v4.png\" />"
    );
    result = result.replace(
      /\n\s*"url":\s*"https:\/\/any2orca\.com(?:\/faq\/|\/)?",?/,
      ""
    );
    result = result.replace(
      /"image":\s*"https:\/\/any2orca\.com\/og-image-any2orca-v4\.png"/,
      "\"image\": \"/og-image-any2orca-v4.png\""
    );
  }

  return result;
}

export function generateRobotsTxt(config: SiteMetadataConfig): string {
  if (config.url) {
    if (/[\r\n]/.test(config.url)) {
      throw new Error("Invalid URL: site URL cannot contain line breaks");
    }
    const cleanUrl = config.url.replace(/[\x00-\x1f\x7f-\x9f]/g, "");
    const signal = config.isOfficial ? "Content-Signal: search=yes, ai-input=yes, ai-train=no\n" : "";
    return `User-agent: *\n${signal}Allow: /\n\nSitemap: ${cleanUrl}/sitemap.xml\n`;
  }
  return "User-agent: *\nDisallow: /\n";
}

export function generateSitemapXml(config: SiteMetadataConfig): string | null {
  if (!config.url) {
    return null;
  }
  const escapedUrl = escapeXml(config.url);
  const lastmod = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${escapedUrl}/</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n  <url>\n    <loc>${escapedUrl}/faq/</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n</urlset>\n`;
}

/**
 * Generates /llms.txt for AI retrieval when a public site URL is configured.
 * Returns null for private/self-hosted builds with no VITE_SITE_URL.
 */
export function generateLlmsTxt(config: SiteMetadataConfig): string | null {
  if (!config.url) {
    return null;
  }
  const baseUrl = config.url;
  return `# any2orca

> Convert Bambu Studio, OrcaSlicer, Creality Print, Anycubic Slicer Next, ElegooSlicer, Flash Studio, QIDI Studio and PrusaSlicer \`.3mf\` projects for the Snapmaker U1 (Snapmaker Orca), entirely in the browser or on the command line. Your file is never uploaded.

## Supported slicers and model platforms

- Tested slicers: Bambu Studio, OrcaSlicer, Creality Print, Anycubic Slicer Next, ElegooSlicer, Flash Studio, QIDI Studio and PrusaSlicer.
- Projects downloaded from MakerWorld, Creality Cloud, Makeronline, Nexprint and QIDI Maker convert too.
- Projects that other slicers save in Bambu Studio's format, such as the slicers built on OrcaSlicer, are read the same way, but they aren't tested.

## What a conversion does

- Keeps painted multi-color meshes intact, every filament slot in its order, and the creator's print tuning.
- Recenters objects on the U1's bed and matches the right Snapmaker profile for the nozzle size and layer height.
- Offers Original, Snapmaker, Polymaker and Generic filament options, and an option to keep print settings from re-saved projects whose marks were dropped.
- Runs entirely on the user's device: your file is never uploaded. The web app and profile data are AGPL-3.0-or-later; the library and command line are MIT.

## Command line

- \`npx any2orca convert <file.3mf>\`

## Links

- [Web app](${baseUrl}/)
- [FAQ](${baseUrl}/faq/)
- [API & CLI documentation](https://docs.any2orca.com)
- [GitHub repository](https://github.com/KuzuriAo/any2orca)
- [npm package](https://www.npmjs.com/package/any2orca)
- [Privacy guide](https://github.com/KuzuriAo/any2orca/blob/main/docs/privacy.md)
`;
}

/**
 * Generates Cloudflare Pages _redirects for the official site build only.
 * Links placed elsewhere use /from-<label> so the visits they send can be counted.
 */
export function generateRedirects(config: SiteMetadataConfig): string | null {
  if (!config.isOfficial) {
    return null;
  }
  return "/from-* / 302\n";
}

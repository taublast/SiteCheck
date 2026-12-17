# DrawnUI SiteCheck

Check social previews, inspect crawler text and generate XML sitemaps in your browser. Open SiteCheck.html directly for offline import and export. New scan clears both inputs and keeps crawl settings. For direct crawling, copy dist contents to any static folder on your website. Serve .wasm as application/wasm. No accounts, proxy, database or application server required.

## Browser limits

- Crawl only sites you control or have permission to scan. Requests run sequentially, without credentials or referrers. Default delay is two seconds after each response. Keep tab open.
- Browser must be able to read robots.txt and HTML. Cross-origin sites must allow CORS, including on missing robots.txt responses. Local files often have opaque origins. Use final HTTPS URLs. Redirects are refused to keep requests on origin.
- Follows same-origin HTML links, skips common binary extensions and respects wildcard robots.txt groups, crawl-delay, nofollow, noindex and canonical hints. Stops on 429 or 503. Scripts never run. JavaScript-only links, other subdomains, redirects and orphan pages can be missed.
- Defaults to 500 requests for pages, ten link levels and query removal. Maximum 10,000 pages, 5 MB per response, 20 seconds per request. Results include only successful indexable HTML candidates. Review before publishing.
- Import UTF-8 plain text (one absolute URL per line) or sitemap XML (urlset). Use one origin per file. Import does not fetch or verify pages. Export retains locations and available modification dates only. Preview and download use selected URLs across all filters.
- Up to five recent results, including URLs and query strings, persist in localStorage when available. Clear from History. Avoid sensitive URLs. When hosting on same origin, other scripts on that origin can read history.
- Publish downloaded sitemap.xml at site root.

## Build

Requires recent Rust (tested with 1.100.1), Node 22 and Emscripten 6 on PATH. Install wasm32-unknown-emscripten with rustup. From project root in PowerShell with emsdk_env.ps1 loaded, run ./build.ps1. First build downloads crates and prebuilt Skia. package.cjs copies matching DrawnUI host script and assembles dist and standalone SiteCheck.html.

## Search engines and link previews

build.ps1 also builds the desktop app and runs it once headless (DRAWNUI_PRERENDER): it writes the page's text, including How it works, into dist/index.html under the canvas, plus robots.txt (crawlers skip the .wasm) and sitemap.xml. The text is replaced by the live app on first frame. Site address defaults to https://sitecheck.drawnui.net/; set SITECHECK_URL to build for another one. Title, description and link preview tags live in web/index.html, preview picture in web/og.png (1200 x 630). After publishing, check with Search Console URL Inspection (Test live URL), Rich Results Test and a share preview checker such as opengraph.xyz.

## Shared DrawnUI interface

Rust owns all visible application controls and layouts in src/screens.rs. Web host supplies canvas, native file picker, accessibility bridge, HTTP, HTML/XML parsing, storage and downloads. WebKit uses CPU presentation for reliable resize. Other browsers and native hosts request accelerated rendering.

Run cargo test for native headless layout checks. Cargo run opens desktop layout preview with sample data and clipboard export. Networking, import and history still require web host. Mobile platform projects and native service adapters are outside this build.

Layout changes at 370, 620 and 980 logical pixels. Short windows omit artwork. Wide results place tools beside pages. Smaller windows stack tools above pages. SkiaScroll owns page scrolling. Text fields stay live. Labels and cards cache drawing operations, while fixed-size illustration uses image cache. Only 16 results mount at once. Social checks replace individual preview content by handle.

Select page text by dragging, double-clicking or long pressing. Use standard copy shortcut or context menu. Buttons and checkboxes expose named actions. Focus, status and selected counts are available through DrawnUI accessibility tree.

Run browser checks from project root with Node, Playwright and Chrome installed using node test.cjs. When changing homepage copy, update metadata and expected copy in test.cjs together. Tests check prerendered HTML with JavaScript disabled, Open Graph and X cards, canonical URL, robots.txt and sitemap.xml. Tests start ephemeral loopback fixture and isolated browser profile.

## Social previews

Starting URL appears above crawl progress. Cards use OG fields first, then Twitter Card fields and HTML title or description. Use Inspect preview for full text. Preview images may load directly from external hosts, including when restoring local history. These are estimates from initial HTML. Social platforms may use different crops or cached tags.

Imported lists stay offline until Check pages is selected. This checks every imported URL in order, respecting wildcard robots rules and request delay. CORS or redirects can prevent inspection. Checks leave selection and sitemap output unchanged.

## Crawler text

Choose Crawler text beside any checked URL. Excluded pages lets you inspect HTML omitted from sitemap because of robots directives or canonical hints. Text comes from initial HTML, including prerendered content. Extraction skips scripts, styles, hidden attributes and inline display:none or visibility:hidden. External CSS, JavaScript, canvas pixels, image recognition and search engine indexing decisions are outside this preview. Cross-origin servers must expose X-Robots-Tag for browsers to read it.

Reports stay in memory for current scan only, with up to 64,000 source text characters per page and four million body characters across pages. Copy text includes all retained text across preview sections. For restored or evicted reports, Fetch page repeats robots and page requests. For Google-rendered HTML, use [URL Inspection](https://support.google.com/webmasters/answer/9012289).

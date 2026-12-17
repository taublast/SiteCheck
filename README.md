# Maplet

Free browser sitemap generator. Open Maplet.html directly for offline import, demo and export. For direct crawling, copy dist contents to any static folder on your website. Serve .wasm as application/wasm. No accounts, proxy, database or application server required.

## Browser limits

- Crawl only sites you control or have permission to scan. Requests run sequentially, without credentials or referrers. Default delay is two seconds after each response. Keep tab open.
- Browser must be able to read robots.txt and HTML. Cross-origin sites must allow CORS, including on missing robots.txt responses. Local files often have opaque origins. Use final HTTPS URLs. Redirects are refused to keep requests on origin.
- Follows same-origin HTML links, skips common binary extensions and respects wildcard robots.txt groups, crawl-delay, nofollow, noindex and canonical hints. Stops on 429 or 503. Scripts never run. JavaScript-only links, other subdomains, redirects and orphan pages can be missed.
- Defaults to 500 requests for pages, ten link levels and query removal. Maximum 10,000 pages, 5 MB per response, 20 seconds per request. Results include only successful indexable HTML candidates. Review before publishing.
- Import UTF-8 plain text (one absolute URL per line) or sitemap XML (urlset). Use one origin per file. Import does not fetch or verify pages. Export retains locations and available modification dates only. Preview and download use selected URLs across all filters.
- Up to five recent results, including URLs and query strings, persist in localStorage when available. Clear from History. Avoid sensitive URLs. When hosting on same origin, other scripts on that origin can read history.
- Publish downloaded sitemap.xml at site root.

## Build

Requires recent Rust (tested with 1.100.1), Node 22 and Emscripten 6 on PATH. Install wasm32-unknown-emscripten with rustup. From project root in PowerShell with emsdk_env.ps1 loaded, run ./build.ps1. First build downloads crates and prebuilt Skia. package.cjs copies matching DrawnUI host script and assembles dist and standalone Maplet.html.

Rust implements DrawnUI illustration and interaction states, breadth-first queue, deduplication, selection and serialization. Browser shell handles accessible forms, networking, parsing, filtering, history and downloads.

Run browser checks from project root with Node, Playwright and Chrome installed using node test.cjs. Tests start ephemeral loopback fixture and isolated browser profile.

## Social previews

Starting URL appears above crawl progress. Cards use OG fields first, then Twitter Card fields and HTML title or description. Click cards to inspect full text. Preview images may load directly from external hosts, including when restoring local history. These are estimates from initial HTML. Social platforms may use different crops or cached tags.

Imported lists stay offline until Check social previews is selected. This checks every imported URL in order, respecting wildcard robots rules and request delay. CORS or redirects can prevent inspection. Checks leave selection and sitemap output unchanged.

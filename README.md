<p align="center">
  <img src="web/og.png" alt="DrawnUI SiteCheck: sitemap and link preview checker" width="800">
</p>

<h1 align="center">DrawnUI SiteCheck</h1>

<p align="center">
  Free sitemap generator, link preview checker and crawler text viewer that runs in your browser.<br>
  <a href="https://sitecheck.drawnui.net"><b>Open SiteCheck</b></a>
</p>

---

## What it does

- **Sitemap generator.** Crawls your website, follows its links and gives you `sitemap.xml` (or a plain URL list) to download.
- **Link previews.** Shows how each page looks when shared: Open Graph and X / Twitter cards, with title, description and picture.
- **Crawler text.** Shows the text a search robot reads from each page, before any JavaScript runs. Useful for checking that web apps and single-page sites are visible to search engines.
- **Import.** Paste URLs or load an existing sitemap to check pages without crawling.
- **History.** Your last five scans stay on your device, ready to reopen.

No sign-up, no server, nothing leaves your browser except requests to the site you scan.

## How to use

1. Open [sitecheck.drawnui.net](https://sitecheck.drawnui.net) and enter your website address.
2. Choose **Crawl website**. SiteCheck reads `robots.txt` and follows your site's links.
3. Look through the pages it found. **Inspect preview** opens a page's share card, **Crawler text** shows what robots read.
4. Pick the pages to include and choose **Download XML**.
5. Put `sitemap.xml` at the root of your site.

Scan only sites you own or have permission to check.

## Good to know

- **Same site only.** Browsers let a page read another website only when that site allows it (CORS). For sites that don't, host SiteCheck on your own site (see below) or import a URL list.
- **Polite by default.** One request at a time, two seconds apart, without cookies. Up to 500 pages and ten link levels by default, 10,000 at most. Stops if the server answers 429 or 503.
- **Robots rules respected.** `robots.txt`, crawl-delay, `noindex`, `nofollow` and canonical links.
- **First HTML only.** Scripts never run, so links that only JavaScript creates are not followed. This is also what Crawler text shows: the page as robots first see it.
- **Estimates.** Social networks may crop pictures differently or show older cached cards.

## Host it on your own site

Copy the contents of `dist` into any folder of your website and serve `.wasm` files as `application/wasm`. SiteCheck can then crawl that site directly. `SiteCheck.html` is a single-file version that also works opened from disk, for importing and exporting lists.

## Build

Needs Rust, Node 22 and Emscripten 6 (`wasm32-unknown-emscripten` target added with rustup).

```powershell
. C:\path\to\emsdk\emsdk_env.ps1
./build.ps1
```

The first build downloads crates and prebuilt Skia. The result goes to `dist` and `SiteCheck.html`.

The build also runs the app once without a window to write the page's text, `robots.txt` and `sitemap.xml` into `dist`, so search engines can read the site. Set `SITECHECK_URL` to build for another address.

- `cargo test`: layout checks.
- `cargo run`: desktop preview with sample data.
- `node test.cjs`: browser checks (needs Playwright and Chrome).

## Built with

[DrawnUI for Rust](https://drawnui.net/articles/rust/): the whole interface is drawn with Skia, from one Rust codebase for the browser and the desktop.

## Hire Me

Need an app like this? Building cross-platform apps for desktop, mobile and web. **[Contact](https://taublast.github.io/about/)**

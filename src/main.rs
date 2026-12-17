use drawnui::{
    prelude::*,
    skia::{Canvas, Color, Paint, PaintStyle, Picture, PictureRecorder, Rect, paint::Cap},
};
use serde_json::{Value, json};
use std::{
    cell::RefCell,
    collections::{HashSet, VecDeque},
    ffi::CString,
};
#[derive(Default)]
struct Map {
    seen: HashSet<String>,
    queue: VecDeque<(String, u32)>,
    pages: Vec<(String, String)>,
    selected: HashSet<usize>,

    output: CString,
}
thread_local! {static DATA:RefCell<Map>=RefCell::new(Map::default());}
fn escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}
impl Map {
    fn export(&self, xml: bool) -> String {
        let mut out = String::new();
        if xml {
            out.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
        }
        for (i, (url, date)) in self.pages.iter().enumerate() {
            if !self.selected.contains(&i) {
                continue;
            }
            if xml {
                out += &format!("  <url><loc>{}</loc>", escape(url));
                if !date.is_empty() {
                    out += &format!("<lastmod>{}</lastmod>", escape(date));
                }
                out += "</url>\n";
            } else {
                out += url;
                out += "\n";
            }
        }
        if xml {
            out += "</urlset>\n";
        }
        out
    }
    fn call(&mut self, mut v: Value) -> Value {
        match v[0].as_str().unwrap_or_default() {
            "reset" => *self = Self::default(),
            "queue" => {
                for url in v[1]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                {
                    if self.seen.len() >= v[3].as_u64().unwrap_or(500) as usize {
                        break;
                    }
                    if self.seen.insert(url.into()) {
                        self.queue
                            .push_back((url.into(), v[2].as_u64().unwrap_or(0) as u32));
                    }
                }
            }
            "next" => return json!(self.queue.pop_front()),
            "pages" => {
                for p in v[1].as_array().into_iter().flatten() {
                    let url = p[0].as_str().unwrap_or_default();
                    if url.len() < 2048
                        && self.pages.len() < 10000
                        && self.seen.insert(url.to_owned())
                    {
                        self.selected.insert(self.pages.len());
                        self.pages
                            .push((url.into(), p[1].as_str().unwrap_or_default().into()));
                    }
                }
                self.seen.clear();
            }
            "event" => screens::receive(v[1].take()),
            "commands" => return screens::commands(),
            _ => {}
        }
        json!(self.queue.len())
    }
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sitecheck_call(ptr: *const u8, n: usize) -> *const i8 {
    let input = unsafe { std::slice::from_raw_parts(ptr, n) };
    DATA.with_borrow_mut(|m| {
        let result = m.call(serde_json::from_slice(input).unwrap_or_default());
        m.output = CString::new(result.to_string()).unwrap();
        m.output.as_ptr()
    })
}
const INK: u32 = 0x172748;
const BLUE: u32 = 0x3766ff;
const WHITE: u32 = 0xffffff;
fn paint(col: u32, stroke: f32) -> Paint {
    let mut p = Paint::default();
    p.set_color(Color::new(0xff000000 | col))
        .set_anti_alias(true);
    if stroke > 0. {
        p.set_style(PaintStyle::Stroke)
            .set_stroke_width(stroke)
            .set_stroke_cap(Cap::Round);
    }
    p
}
fn block(c: &Canvas, x: f32, y: f32, w: f32, h: f32, r: f32, col: u32, s: f32) {
    c.draw_round_rect(Rect::from_xywh(x, y, w, h), r, r, &paint(col, s));
}
fn line(c: &Canvas, a: (f32, f32), b: (f32, f32), col: u32, s: f32) {
    c.draw_line(a, b, &paint(col, s));
}
fn dot(c: &Canvas, x: f32, y: f32, r: f32, col: u32) {
    c.draw_circle((x, y), r, &paint(col, 0.));
}
fn star(c: &Canvas, x: f32, y: f32, r: f32, col: u32) {
    c.save();
    c.translate((x, y));
    for _ in 0..4 {
        line(c, (0., 0.), (0., r), col, 2.6);
        c.rotate(90., None);
    }
    c.restore();
}
// Vector parts are recorded once at design scale, independent of device density.
#[derive(Clone)]
struct SitemapArt {
    branches: Picture,
    tiles: [Picture; 4],
}
fn record(bounds: Rect, paint: impl FnOnce(&Canvas)) -> Picture {
    let mut recorder = PictureRecorder::new();
    paint(recorder.begin_recording(bounds, false));
    recorder
        .finish_recording_as_picture(None)
        .expect("picture recording started")
}
impl SitemapArt {
    fn new() -> Self {
        thread_local! {static PARTS:SitemapArt=SitemapArt::record_parts();}
        PARTS.with(Clone::clone)
    }
    fn record_parts() -> Self {
        let branches = record(Rect::from_xywh(-230., -95., 460., 190.), |c| {
            for x in [-126., 0., 126.] {
                let p = paint(INK, 2.3);
                let mut path = drawnui::skia::PathBuilder::new();
                path.move_to((0., -28.))
                    .line_to((0., -16.))
                    .cubic_to((0., 9.), (x, -22.), (x, 15.))
                    .line_to((x, 26.));
                c.draw_path(&path.detach(), &p);
            }
            for (x, y, r, col) in [
                (-158., -43., 7., BLUE),
                (166., -20., 5., INK),
                (90., -64., 6., BLUE),
                (-64., 55., 4., INK),
                (196., 45., 3., BLUE),
            ] {
                star(c, x, y, r, col);
            }
            for (x, y) in [
                (-187., -14.),
                (132., -52.),
                (-92., -59.),
                (64., 38.),
                (-183., 60.),
            ] {
                dot(c, x, y, 2.3, INK);
            }
        });
        let bounds = Rect::from_xywh(-52., -42., 104., 84.);
        let tiles = std::array::from_fn(|i| {
            record(bounds, |c| {
                let col = [BLUE, 0xb49aff, 0x64dfb1, 0xffb94d][i];
                block(c, -38., -26., 82., 61., 10., INK, 0.);
                block(
                    c,
                    -41.,
                    -30.,
                    82.,
                    61.,
                    10.,
                    if i == 0 { BLUE } else { WHITE },
                    0.,
                );
                block(c, -41., -30., 82., 61., 10., INK, 2.5);
                if i == 0 {
                    let p = paint(WHITE, 2.2);
                    c.draw_circle((0., 0.), 19., &p);
                    c.draw_oval(Rect::from_xywh(-8., -19., 16., 38.), &p);
                    for y in [-6., 6.] {
                        line(c, (-17., y), (17., y), WHITE, 2.);
                    }
                } else {
                    line(c, (-40., -16.), (40., -16.), INK, 2.);
                    for j in 0..3 {
                        dot(c, -32. + j as f32 * 6., -23., 1.6, INK);
                    }
                    if i == 1 {
                        for j in 0..3 {
                            block(
                                c,
                                -27.,
                                -6. + j as f32 * 10.,
                                [30., 53., 40.][j],
                                5.,
                                2.,
                                if j == 0 { col } else { INK },
                                0.,
                            );
                        }
                    } else if i == 2 {
                        block(c, -27., -7., 54., 29., 4., col, 0.);
                        block(c, -27., -7., 54., 29., 4., INK, 2.);
                        dot(c, 14., 1., 3.5, WHITE);
                        for (a, b) in [
                            ((-24., 19.), (-9., 4.)),
                            ((-9., 4.), (1., 14.)),
                            ((1., 14.), (8., 9.)),
                            ((8., 9.), (21., 21.)),
                        ] {
                            line(c, a, b, INK, 2.);
                        }
                    } else {
                        block(c, -21., -8., 18., 12., 3., col, 0.);
                        block(c, -21., -8., 18., 12., 3., INK, 2.);
                        block(c, -21., -3., 42., 25., 4., col, 0.);
                        block(c, -21., -3., 42., 25., 4., INK, 2.);
                        line(c, (-16., 4.), (16., 4.), WHITE, 2.);
                    }
                }
            })
        });
        Self { branches, tiles }
    }
}
mod screens;
impl Control for SitemapArt {
    fn paint(&self, cx: &mut PaintCx<'_>) {
        let c = cx.canvas;
        let z = (cx.rect.width() / 460.).min(cx.rect.height() / 190.);
        c.save();
        c.translate((cx.rect.center_x(), cx.rect.center_y()));
        c.scale((z, z));
        // Fade dots toward illustration edges on both narrow and wide canvases.
        let mut dots = paint(0x9cb5ef, 0.);
        for i in -19..=19 {
            for j in -5..=5 {
                let weight = 1. - (i as f32 / 19.).powi(2) - (j as f32 / 5.5).powi(2);
                if weight > 0. {
                    dots.set_alpha_f(weight * 0.6);
                    c.draw_circle((i as f32 * 18., j as f32 * 18.), 1.18, &dots);
                }
            }
        }
        c.draw_picture(&self.branches, None, None);
        for i in 0..4 {
            c.save();
            c.translate(([0., -126., 0., 126.][i], [-53., 48., 48., 48.][i]));
            c.rotate([-4., -7., 3., 7.][i], None);
            c.draw_picture(&self.tiles[i], None, None);
            c.restore();
        }
        c.restore();
    }
}
fn main() {
    drawnui::run("DrawnUI SiteCheck", || Box::new(screens::ui()));
}

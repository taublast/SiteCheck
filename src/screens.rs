use super::*;
use drawnui::{Detached, PopupId, PopupWindowOptions};
use std::collections::{HashMap, HashSet};
const BG: Color = Color::new(0xfff8faff);
const PAPER: Color = Color::WHITE;
const NAVY: Color = Color::new(0xff14213d);
const MUTED: Color = Color::new(0xff52627c);
const EDGE: Color = Color::new(0xffd3deef);
const LIGHT: Color = Color::new(0xffe9efff);
const ACCENT: Color = Color::new(0xff284ede);
const PAGE: usize = 16;
thread_local! {
 static INBOX:RefCell<Vec<Value>>=const{RefCell::new(Vec::new())};
 static OUTBOX:RefCell<Vec<Value>>=const{RefCell::new(Vec::new())};
}
pub fn receive(v: Value) {
    INBOX.with_borrow_mut(|q| q.push(v))
}
pub fn commands() -> Value {
    Value::Array(OUTBOX.with_borrow_mut(std::mem::take))
}
#[cfg(target_os = "emscripten")]
fn send(v: Value) {
    OUTBOX.with_borrow_mut(|q| q.push(v));
    unsafe extern "C" {
        fn emscripten_run_script(code: *const std::ffi::c_char);
    }
    // Defer JS until DrawnUI has returned, never reenter a borrowed state.
    unsafe { emscripten_run_script(c"queueMicrotask(window.sitecheckDispatch)".as_ptr()) }
}
#[cfg(not(target_os = "emscripten"))]
fn send(_: Value) {
    receive(json!([
        "error",
        "This action needs a platform service. Use web build."
    ]))
}

#[derive(Default)]
pub struct State {
    root: Handle<SkiaLayout>,
    list: Handle<SkiaLayout>,
    slots: HashMap<String, (usize, Handle<SkiaLayout>)>,
    bulk: Handle<SkiaButton>,
    shown: Vec<usize>,
    hero: Handle<SkiaLayout>,
    menu: Option<PopupId>,
    narrow: bool,
    tiny: bool,
    short: bool,
    tall: bool,
    wide: bool,
    importing: bool,
    settings: bool,
    url: String,
    paste: String,
    limit: String,
    depth: String,
    delay: usize,
    query: bool,
    modified: bool,
    screen: String,
    overlay: String,
    message: String,
    progress: String,
    note: String,
    checks: String,
    data: Map,
    cards: HashMap<String, Value>,
    main: String,
    filter: String,
    offset: usize,
    plain: bool,
    txt: bool,
    scanning: bool,
    history: Vec<Value>,
    detail: String,
    report: Value,
    excluded: Vec<String>,
    text_page: usize,
    crawling: bool,
    // A newer build is on the server: the banner offers a reload.
    update: bool,
    // Pictures already shown once: drawn at once on later rebuilds, never faded again.
    seen_images: HashSet<String>,
}
fn ink(s: impl Into<String>) -> Build<SkiaLabel> {
    SkiaLabel::new(s)
        .font_size(15)
        .text_color(NAVY)
        .line_break_mode(LineBreakMode::WordWrap)
        .accessibility_role(Aria::TEXT)
        .accessibility_text_selectable(true)
        .use_cache(CacheType::Operations)
        .on_context_menu(|me, a: &mut State, cx, menu| {
            let mut text = cx.selected_text();
            if text.is_empty() {
                text = me.selected_text()
            }
            if text.is_empty() {
                return false;
            }
            context_menu(a, cx, menu.location, vec![(
                "Copy",
                "copy",
                Box::new(move |cx: &mut Cx| cx.set_clipboard(text.clone())),
            )]);
            true
        })
}
fn strong(s: impl Into<String>) -> Build<SkiaLabel> {
    ink(s).font_family("Bold")
}
fn heading(s: impl Into<String>) -> Build<SkiaLabel> {
    strong(s).font_size(22).accessibility_role(Aria::HEADING)
}
fn centered(s: Build<SkiaLabel>) -> Build<SkiaLabel> {
    s.fill_x().horizontal_text_alignment(TextAlignment::Center)
}
fn live() -> Build<SkiaLabel> {
    ink("")
        .fill_x()
        .text_color(MUTED)
        .accessibility_live(Aria::LIVE_POLITE)
}
fn stack() -> Build<SkiaLayout> {
    SkiaStack::new().fill_x().spacing(12)
}
// Buttons act on the left button only; the engine taps every button (games use them),
// a right-click on a web page is expected to open a menu, not press the button.
fn left_click(cx: &Cx) -> bool {
    cx.gesture().is_none_or(|g| g.button == drawnui::MouseButton::Left)
}
fn button(s: impl Into<String>, f: impl FnMut(&mut State, &mut Cx) + 'static) -> Build<SkiaButton> {
    let mut run = f;
    SkiaButton::new(s)
        .font_size(14)
        .font_family("Bold")
        .height_request(44)
        .corner_radius(10)
        .padding((12, 6))
        .background_color(LIGHT)
        .text_color(ACCENT)
        .accessibility_role(Aria::BUTTON)
        .on_hovered(|me, _: &mut State, _, on| {
            me.set_background_color(if on { Color::new(0xffdbe5ff) } else { LIGHT })
        })
        .on_tapped(move |_, a: &mut State, cx| {
            if left_click(cx) {
                run(a, cx)
            }
        })
}
fn main_button(s: &str, mut run: impl FnMut(&mut State, &mut Cx) + 'static) -> Build<SkiaButton> {
    SkiaButton::new(s)
        .font_size(16)
        .font_family("Bold")
        .padding((16, 8))
        .height_request(52)
        .corner_radius(11)
        .text_color(PAPER)
        .background_color(ACCENT)
        .accessibility_role(Aria::BUTTON)
        .on_hovered(|me, _: &mut State, _, on| {
            me.set_background_color(if on { Color::new(0xff193cb5) } else { ACCENT })
        })
        .on_tapped(move |_, a: &mut State, cx| {
            if left_click(cx) {
                run(a, cx)
            }
        })
}
fn field(label: &str, hint: &str, text: &str) -> Build<SkiaEditor> {
    SkiaEditor::new()
        .fill_x()
        .height_request(52)
        .corner_radius(10)
        .stroke_color(EDGE)
        .stroke_width(1)
        .padding((12, 14))
        .vertical_text_alignment(TextAlignment::Center)
        .font_size(16)
        .background_color(PAPER)
        .text_color(NAVY)
        .placeholder_color(MUTED)
        .placeholder_text(hint)
        .text(text)
        .accessibility_label(label)
        .on_focus_changed(|me, _: &mut State, _, on| {
            me.set_stroke_color(if on { ACCENT } else { EDGE })
        })
}
fn checked(
    label: &str,
    on: bool,
    mut run: impl FnMut(&mut State, &mut Cx, bool) + 'static,
) -> Build<SkiaLayout> {
    let mut handle = Handle::default();
    // The checkbox exposes no getter: its state is kept here for the row's click.
    let state = std::rc::Rc::new(std::cell::Cell::new(on));
    let seen = state.clone();
    let cb = SkiaCheckbox::new()
        .assign(&mut handle)
        // Pointer clicks go to the row below; keyboard and screen readers still reach the box.
        .input_transparent(true)
        .default_value(on)
        .width_request(26)
        .height_request(26)
        .vertical_options(LayoutOptions::Center)
        .control_style(PrebuiltControlStyle::Material)
        .accessibility_role(Aria::CHECKBOX)
        .accessibility_label(label)
        .accessibility_is_pressed(Some(on))
        .on_toggled(move |me, a: &mut State, cx, on| {
            me.set_accessibility_is_pressed(Some(on));
            seen.set(on);
            run(a, cx, on)
        });
    SkiaGrid::new()
        .fill_x()
        .column_definitions("40,*")
        .minimum_height_request(40)
        .children((
            cb,
            ink(label)
                .font_size(14)
                .column(1)
                .vertical_options(LayoutOptions::Center)
                .fill_x()
                .accessibility_role(Aria::PRESENTATION),
            // Takes every click on the row so a right-click never ticks the box; left toggles it.
            // Keyboard and screen readers still reach the checkbox itself.
            SkiaLayer::new()
                .fill()
                .column_span(2)
                .background_color(Color::TRANSPARENT)
                .on_tapped(move |_, _: &mut State, cx| {
                    if left_click(cx) {
                        if let Some(mut c) = cx.get_mut(handle) {
                            c.set_is_toggled(!state.get())
                        }
                    }
                }),
        ))
}
fn panel(content: Build<SkiaLayout>, pad: i32) -> Build<SkiaShape> {
    SkiaShape::new()
        .fill_x()
        .background_color(PAPER)
        .stroke_color(EDGE)
        .stroke_width(1)
        .corner_radius(18)
        .padding(pad)
        .children(content)
}
// One look for every context menu: icon + caption rows in a bordered card.
fn context_menu(a: &mut State, cx: &mut Cx, at: Point, items: Vec<(&'static str, &'static str, Box<dyn Fn(&mut Cx)>)>) {
    if let Some(id) = a.menu.take() {
        cx.close_popup_window(id)
    }
    let mut first = Handle::default();
    let rows: Vec<Detached> = items
        .into_iter()
        .enumerate()
        .map(|(i, (title, symbol, run))| {
            let b = SkiaButton::new(title)
                .background_color(PAPER)
                .accessibility_role(Aria::MENU_ITEM)
                .on_hovered(|me, _: &mut State, _, on| {
                    me.set_background_color(if on { LIGHT } else { PAPER })
                })
                .on_tapped(move |_, a: &mut State, cx| {
                    if !left_click(cx) {
                        return;
                    }
                    run(cx);
                    if let Some(id) = a.menu.take() {
                        cx.close_popup_window(id)
                    }
                });
            let b = if i == 0 { b.assign(&mut first) } else { b };
            SkiaLayer::new()
                .width_request(210)
                .height_request(40)
                .children((
                    b.fill_x().height_request(40).corner_radius(8).text_color(Color::TRANSPARENT),
                    SkiaRow::new()
                        .spacing(10)
                        .padding((12, 0))
                        .vertical_options(LayoutOptions::Center)
                        .input_transparent(true)
                        .children((
                            icon(symbol, NAVY, 17),
                            SkiaLabel::new(title)
                                .font_size(14)
                                .text_color(NAVY)
                                .vertical_options(LayoutOptions::Center)
                                .accessibility_role(Aria::PRESENTATION),
                        )),
                ))
                .into()
        })
        .collect();
    let list = SkiaShape::new()
        .background_color(PAPER)
        .stroke_color(EDGE)
        .stroke_width(1)
        .corner_radius(12)
        .padding(5)
        .accessibility_role(Aria::MENU)
        .children(SkiaStack::new().spacing(0).children(rows));
    a.menu = Some(cx.open_popup_window(list, at, PopupWindowOptions::default()));
    cx.postpone_before_draw(move |_: &mut State, cx| cx.focus(Some(first)));
}
// Right-click on a share picture: copy its address, copy the picture, or save it.
fn image_menu(a: &mut State, cx: &mut Cx, src: String, at: Point) {
    let (u1, u2) = (src.clone(), src.clone());
    context_menu(a, cx, at, vec![
        ("Copy image URL", "link", Box::new(move |cx: &mut Cx| cx.set_clipboard(u1.clone()))),
        ("Copy image", "copy", Box::new(move |_: &mut Cx| send(json!(["copyImage", u2])))),
        ("Download image", "download", Box::new(move |_: &mut Cx| send(json!(["downloadImage", src])))),
    ]);
}
// A button with an icon beside its caption; the button keeps focus, activation and its accessible name.
fn iconed(b: Build<SkiaButton>, title: &str, symbol: &str, trailing: bool, color: Color) -> Build<SkiaLayout> {
    let caption = SkiaLabel::new(title)
        .font_family("Bold")
        .font_size(14)
        .text_color(color)
        .vertical_options(LayoutOptions::Center)
        .accessibility_role(Aria::PRESENTATION);
    let mark = icon(symbol, color, 17);
    let parts: Vec<Detached> = if trailing {
        vec![caption.into(), mark.into()]
    } else {
        vec![mark.into(), caption.into()]
    };
    SkiaLayer::new().fill_x().height_request(44).children((
        b.fill_x().text_color(Color::TRANSPARENT),
        SkiaRow::new().spacing(7).center().input_transparent(true).children(parts),
    ))
}
fn step_pair(previous: Build<SkiaButton>, next: Build<SkiaButton>) -> Build<SkiaLayout> {
    SkiaGrid::new()
        .fill_x()
        .column_definitions("*,*")
        .column_spacing(8)
        .children((
            iconed(previous, "Previous", "left", false, ACCENT),
            iconed(next, "Next", "right", true, ACCENT).column(1),
        ))
}
fn pair(x: Build<SkiaButton>, y: Build<SkiaButton>) -> Build<SkiaLayout> {
    SkiaGrid::new()
        .fill_x()
        .column_definitions("*,*")
        .column_spacing(8)
        .children((x.fill_x(), y.column(1).fill_x()))
}
fn nav(a: &State) -> Build<SkiaLayout> {
    let size = if a.narrow { 34 } else { 40 };
    let logo = SkiaSvg::from_string(include_str!("../web/mark.svg"))
        .width_request(size)
        .height_request(size)
        .vertical_options(LayoutOptions::Center)
        .accessibility_role(Aria::PRESENTATION);
    let brand = SkiaRow::new()
        .spacing(10)
        .vertical_options(LayoutOptions::Center)
        .children((
            logo,
            strong(if a.narrow {
                "DrawnUI\nSiteCheck"
            } else {
                "DrawnUI SiteCheck"
            })
            .accessibility_label("DrawnUI SiteCheck")
            .font_size(if a.narrow { 16 } else { 23 })
            .vertical_options(LayoutOptions::Center),
        ));
    let mut children: Vec<Detached> = vec![brand.into()];
    if !a.overlay.is_empty() {
        children.push(button("Back", back).width_request(72).column(2).into());
    } else if a.screen == "result" {
    } else {
        if a.screen != "progress" && !a.scanning {
            children.push(
                action(
                    button("History", |_, _| send(json!(["history"]))),
                    "History",
                    "history",
                    MUTED,
                    a.narrow,
                )
                .width_request(if a.tiny { 84 } else { 100 })
                .column(1)
                .into(),
            )
        }
        children.push(
            action(
                button(if a.narrow { "Help" } else { "How it works" }, |a, cx| {
                    a.open("help", cx)
                }),
                if a.narrow { "Help" } else { "How it works" },
                "help",
                MUTED,
                a.narrow,
            )
            .width_request(if a.narrow { 72 } else { 138 })
            .column(2)
            .into(),
        );
    }
    SkiaGrid::new()
        .column_definitions(if a.screen == "result" {
            "*,0,Auto"
        } else if a.tiny {
            "*,86,74"
        } else {
            "*,Auto,Auto"
        })
        .fill_x()
        .column_spacing(6)
        .use_cache(CacheType::Image)
        .children(children)
}
// Original Maplet line art. Keep icons decorative so controls retain their names.
fn icon(name: &str, color: Color, size: i32) -> Build<SkiaSvg> {
    let path = match name {
        "history" => "M3 5v5h5 M3 10a9 9 0 1 1 1 7 M12 7v5l3 2",
        "help" => {
            "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3q-1 .4-1 2 M12 17h.01"
        }
        "globe" => "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20 M12 2q-8 10 0 20 8-10 0-20",
        "upload" => "M4 15v5h16v-5 M12 15V3m-5 5 5-5 5 5",
        "download" => "M4 15v5h16v-5 M12 3v12m-5-5 5 5 5-5",
        "link" => {
            "M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"
        }
        "arrow" => "M3 12h17m-7-7 7 7-7 7",
        "down" => "M6 9l6 6 6-6",
        "sliders" => {
            "M3 7h4m4 0h10M3 17h10m4 0h4 M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0"
        }
        "lock" => "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2",
        "user" => "M5 21v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2M16 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
        "check" => "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M8 12l3 3 5-6",
        "up" => "M6 15l6-6 6 6",
        "left" => "M15 18l-6-6 6-6",
        "right" => "M9 18l6-6-6-6",
        "copy" => "M9 9h11v11H9z M5 15H4V4h11v1",
        "plus" => "M12 5v14 M5 12h14",
        "refresh" => "M20 11a8 8 0 1 0-2.3 5.7 M20 4v7h-7",
        "image" => "M3 5h18v14H3z M3 16l5-5 5 5 3-3 5 5 M15.5 8.5h.01",
        _ => unreachable!(),
    };
    let svg = format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="{path}" stroke="#{:02x}{:02x}{:02x}" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/></svg>"##,
        color.r(),
        color.g(),
        color.b()
    );
    SkiaSvg::from_string(svg)
        .width_request(size)
        .height_request(size)
        .vertical_options(LayoutOptions::Center)
        .input_transparent(true)
        .accessibility_role(Aria::PRESENTATION)
}
// Keep native DrawnUI button responsible for focus, activation and accessible label.
fn action(
    base: Build<SkiaButton>,
    title: &str,
    symbol: &str,
    color: Color,
    small: bool,
) -> Build<SkiaLayout> {
    let primary = matches!(symbol, "arrow" | "download");
    let size = if primary {
        16
    } else if small {
        13
    } else {
        14
    };
    let caption = SkiaLabel::new(title)
        .font_family("Bold")
        .font_size(size)
        .text_color(color)
        .vertical_options(LayoutOptions::Center)
        .accessibility_role(Aria::PRESENTATION);
    let mut parts: Vec<Detached> = vec![];
    if symbol != "arrow" {
        parts.push(icon(symbol, color, if small { 16 } else { 18 }).into());
    }
    parts.push(caption.into());
    if symbol == "arrow" {
        parts.push(icon("arrow", color, 19).into())
    }
    if symbol == "sliders" && !small {
        parts.push(
            icon(
                if title == "Hide settings" {
                    "up"
                } else {
                    "down"
                },
                color,
                16,
            )
            .into(),
        );
    }
    let content = SkiaRow::new()
        .spacing(if small { 5 } else { 8 })
        .center()
        .input_transparent(true)
        .children(parts);
    let bg = if primary {
        Color::new(0xff315bf4)
    } else {
        Color::TRANSPARENT
    };
    let hover = if primary {
        ACCENT
    } else {
        Color::new(0xffedf2ff)
    };
    let height = if primary { 56 } else { 44 };
    let hit = base
        .fill_x()
        .height_request(height)
        .text_color(Color::TRANSPARENT)
        .background_color(bg)
        .padding(0)
        .on_hovered(move |me, _: &mut State, _, on| {
            me.set_background_color(if on { hover } else { bg })
        });
    SkiaLayer::new()
        .height_request(height)
        .children((hit, content))
}
fn benefit(name: &str, title: &str) -> Build<SkiaLayout> {
    SkiaRow::new()
        .spacing(7)
        .vertical_options(LayoutOptions::Center)
        .children((
            icon(name, MUTED, 17),
            ink(title)
                .font_size(13)
                .text_color(MUTED)
                .vertical_options(LayoutOptions::Center),
        ))
}
fn benefits(narrow: bool) -> Build<SkiaLayout> {
    let browser = benefit("lock", "Runs in your browser");
    let signup = benefit("user", "No sign-up");
    let free = benefit("check", "Free forever");
    let row = || {
        SkiaRow::new()
            .spacing(if narrow { 14 } else { 25 })
            .horizontal_options(LayoutOptions::Center)
    };
    if narrow {
        stack().spacing(9).children((
            browser.horizontal_options(LayoutOptions::Center),
            row().children((signup, free)),
        ))
    } else {
        row().children((browser, signup, free))
    }
}
fn tab(
    name: &str,
    symbol: &str,
    selected: bool,
    tiny: bool,
    run: impl FnMut(&mut State, &mut Cx) + 'static,
) -> Build<SkiaLayout> {
    let hit = button(name, run).accessibility_is_pressed(Some(selected));
    stack().spacing(0).children((
        action(
            hit,
            name,
            symbol,
            if selected { ACCENT } else { MUTED },
            tiny,
        )
        .fill_x(),
        SkiaLayer::new()
            .fill_x()
            .height_request(3)
            .background_color(if selected { ACCENT } else { Color::TRANSPARENT }),
    ))
}

fn start(a: &State) -> Build<SkiaLayout> {
    let compact = a.narrow || a.short;
    let tabs = SkiaGrid::new()
        .column_definitions(if a.narrow { "*,*" } else { "146,144,*" })
        .column_spacing(6)
        .fill_x()
        .children((
            tab("Crawl website", "globe", !a.importing, a.tiny, |a, cx| {
                a.importing = false;
                a.message.clear();
                a.refresh(cx)
            }),
            tab("Import URLs", "upload", a.importing, a.tiny, |a, cx| {
                a.importing = true;
                a.message.clear();
                a.refresh(cx)
            })
            .column(1),
        ));
    let mut form: Vec<Detached> = vec![
        stack()
            .spacing(0)
            .children((
                tabs,
                SkiaLayer::new()
                    .height_request(1)
                    .fill_x()
                    .background_color(EDGE),
            ))
            .into(),
    ];
    let label = if a.importing {
        "Generate sitemap"
    } else {
        "Scan website"
    };
    let go = action(main_button(label, generate), label, "arrow", PAPER, false);
    if a.importing {
        form.push(
            field(
                "URLs or sitemap XML",
                "Paste URLs, one per line, or sitemap XML",
                &a.paste,
            )
            .max_lines(-1)
            .padding((12, 9))
            .vertical_text_alignment(TextAlignment::Start)
            .height_request(138)
            .on_text_changed(|_, a: &mut State, _, s| a.paste = s.into())
            .into(),
        );
        form.push(
            action(
                button("Choose XML or TXT file", |_, _| send(json!(["file"]))),
                "Choose XML or TXT file",
                "upload",
                ACCENT,
                a.tiny,
            )
            .fill_x()
            .into(),
        );
        form.push(go.fill_x().into());
    } else {
        let url = field("Website URL", "https://example.com", &a.url)
            .on_text_changed(|_, a: &mut State, _, s| a.url = s.into())
            .on_text_submitted(|_, a: &mut State, cx, _| generate(a, cx));
        let url = SkiaLayer::new().height_request(56).fill_x().children((
            url.height_request(56).padding((46, 14, 12, 14)),
            icon("link", MUTED, 21).margin((15, 0, 0, 0)),
        ));
        if a.narrow {
            form.push(url.into());
            form.push(go.fill_x().into())
        } else {
            form.push(
                SkiaGrid::new()
                    .column_definitions("*,205")
                    .column_spacing(12)
                    .fill_x()
                    .children((url, go.column(1).fill_x()))
                    .into(),
            )
        }
    }
    if !a.message.is_empty() {
        form.push(
            ink(&a.message)
                .text_color(Color::new(0xffa53629))
                .fill_x()
                .accessibility_live(Aria::LIVE_POLITE)
                .into(),
        )
    }
    if !a.importing {
        let name = if a.settings {
            "Hide settings"
        } else {
            "Crawl settings"
        };
        let settings = button(name, |a, cx| {
            a.settings = !a.settings;
            a.refresh(cx)
        })
        .accessibility_is_pressed(Some(a.settings));
        form.push(
            action(settings, name, "sliders", MUTED, a.tiny)
                .width_request(if a.tiny { 140 } else { 164 })
                .horizontal_options(LayoutOptions::Start)
                .into(),
        );
        if a.settings {
            let limit = stack().spacing(4).children((
                ink("Page limit"),
                field("Page limit", "1–10000", &a.limit)
                    .on_text_changed(|_, a: &mut State, _, s| a.limit = s.into()),
            ));
            let depth = stack().spacing(4).children((
                ink("Link depth"),
                field("Link depth", "0–50", &a.depth)
                    .on_text_changed(|_, a: &mut State, _, s| a.depth = s.into()),
            ));
            form.push(
                SkiaGrid::new()
                    .column_definitions("*,*")
                    .fill_x()
                    .column_spacing(10)
                    .children((limit, depth.column(1)))
                    .into(),
            );
            form.push(
                button(format!("Request delay: {} s", a.delay), |a, cx| {
                    a.delay = match a.delay {
                        1 => 2,
                        2 => 5,
                        5 => 10,
                        _ => 1,
                    };
                    a.refresh(cx)
                })
                .fill_x()
                .accessibility_hint("Cycle through 1, 2, 5 and 10 seconds")
                .into(),
            );
            form.push(checked("Keep query strings", a.query, |a, _, on| a.query = on).into());
            form.push(
                checked("Include last modified dates", a.modified, |a, _, on| {
                    a.modified = on
                })
                .into(),
            );
        }
    }
    let mut items: Vec<Detached> = vec![];
    if !a.short && !a.importing && !a.settings {
        items.push(
            Build::new(SitemapArt::new())
                .width_request(if a.tiny {
                    282
                } else if a.narrow {
                    335
                } else if a.wide {
                    760
                } else {
                    540
                })
                .height_request(if a.tiny {
                    106
                } else if a.narrow {
                    138
                } else {
                    194
                })
                .horizontal_options(LayoutOptions::Center)
                .use_cache(CacheType::Image)
                .on_hovered(|me, _: &mut State, _, over| {
                    let scale = if over { 1.035 } else { 1. };
                    me.set_scale_x(scale);
                    me.set_scale_y(scale)
                })
                .accessibility_role(Aria::PRESENTATION)
                .into(),
        );
    }
    let mut intro: Vec<Detached> = vec![];
    intro.push(
        centered(
            heading("Sitemaps & Social Previews")
                .character_spacing(if compact { 0.6 } else { 0.05 })
                .font_size(if a.tiny {
                    22
                } else if compact {
                    27
                } else {
                    50
                }),
        )
        .into(),
    );
    if !a.settings {
        intro.push(
            centered(
                ink("Check Open Graph and X cards, see page text before JavaScript runs, and download XML sitemaps.")
                    .text_color(MUTED)
                    .font_size(if compact { 15 } else { 17 }),
            )
            .into(),
        )
    }
    let gap = if a.tiny {
        10
    } else if compact {
        13
    } else {
        21
    };
    items.push(
        stack()
            .spacing(gap)
            .children(intro)
            .use_cache(CacheType::Image)
            .into(),
    );
    let pad = if a.narrow { 14 } else { 28 };
    items.push(
        panel(
            stack()
                .spacing(if a.narrow { 12 } else { 18 })
                .children(form),
            pad,
        )
        // Keep shadow and inactive controls when only editor or cursor changes.
        .use_cache(CacheType::ImageComposite)
        .padding((pad, 12, pad, 12))
        .corner_radius(21)
        .shadows(vec![
            SkiaShadow::new(Color::new(0xff213d79))
                .y(9.)
                .blur(22.)
                .opacity(0.09),
        ])
        .into(),
    );
    if cfg!(target_os = "emscripten") || prerender() {
        items.push(benefits(a.narrow).use_cache(CacheType::Image).into());
    } else {
        items.push(
            centered(
                ink("Local preview  ·  Platform services available in web build")
                    .font_size(13)
                    .text_color(MUTED),
            )
            .into(),
        );
    }
    if prerender() {
        append_guide(&mut items);
    }
    stack().spacing(gap).children(items)
}
fn generate(a: &mut State, cx: &mut Cx) {
    if a.importing {
        send(json!(["import", a.paste]));
        return;
    }
    let max = a.limit.parse::<usize>().unwrap_or(0);
    let depth = a.depth.parse::<usize>().unwrap_or(51);
    if a.url.trim().is_empty() || !(1..=10000).contains(&max) || depth > 50 {
        a.message = "Enter website URL, page limit 1–10000 and depth 0–50.".into();
        a.refresh(cx);
        return;
    }
    a.message.clear();
    a.main = a.url.clone();
    a.cards.clear();
    a.progress = "Checking robots.txt…".into();
    a.data = Map::default();
    a.excluded.clear();
    a.note.clear();
    a.offset = 0;
    a.filter.clear();
    a.crawling = true;
    a.screen = "progress".into();
    a.refresh(cx);
    send(json!([
        "crawl",
        a.url,
        max,
        depth,
        a.delay * 1000,
        a.query,
        a.modified
    ]))
}

fn new_scan(a: &mut State, cx: &mut Cx) {
    send(json!(["reset"]));
    a.scanning = false;
    a.data = Map::default();
    a.cards.clear();
    a.excluded.clear();
    a.report = Value::Null;
    a.detail.clear();
    a.screen.clear();
    a.main.clear();
    a.message.clear();
    a.url.clear();
    a.paste.clear();
    a.filter.clear();
    a.importing = false;
    a.settings = false;
    a.refresh(cx)
}
fn show_text(a: &mut State, cx: &mut Cx, url: String) {
    a.detail = url;
    a.report = Value::Null;
    a.text_page = 0;
    a.open("text", cx);
    send(json!(["text", a.detail]))
}
fn back(a: &mut State, cx: &mut Cx) {
    a.overlay.clear();
    a.refresh(cx)
}

impl State {
    fn open(&mut self, name: &str, cx: &mut Cx) {
        self.overlay = name.into();
        self.refresh(cx)
    }
    fn refresh(&mut self, cx: &mut Cx) {
        let root = self.root;
        cx.clear_children(root);
        cx.add_child(root, page(self));
    }
}
fn page(a: &mut State) -> Build<SkiaLayout> {
    let body = page_body(a);
    if !a.update {
        return SkiaLayer::new().fill().children(body);
    }
    let banner = SkiaShape::new()
        .background_color(NAVY)
        .corner_radius(14)
        .padding((18, 10, 10, 10))
        .horizontal_options(LayoutOptions::Center)
        .vertical_options(LayoutOptions::End)
        .margin((16, 0, 16, 20))
        .accessibility_role(Aria::ALERT)
        .children(
            SkiaRow::new().spacing(12).children((
                SkiaLabel::new("New version available")
                    .font_family("Bold")
                    .font_size(15)
                    .text_color(PAPER)
                    .vertical_options(LayoutOptions::Center),
                iconed(main_button("Reload", |_, _| send(json!(["reload"]))).height_request(40), "Reload", "refresh", false, PAPER)
                    .width_request(116)
                    .height_request(40),
                SkiaButton::new("×")
                    .width_request(40)
                    .height_request(40)
                    .font_size(20)
                    .corner_radius(10)
                    .text_color(PAPER)
                    .background_color(NAVY)
                    .accessibility_label("Dismiss")
                    .on_hovered(|me, _: &mut State, _, on| {
                        me.set_background_color(if on { Color::new(0xff2a3550) } else { NAVY })
                    })
                    .on_tapped(|_, a: &mut State, cx| {
                    if !left_click(cx) {
                        return;
                    }
                        a.update = false;
                        a.refresh(cx)
                    }),
            )),
        );
    SkiaLayer::new().fill().children((body, banner))
}
fn page_body(a: &mut State) -> Build<SkiaLayout> {
    let pinned = a.screen == "result";
    let content = if !a.overlay.is_empty() {
        overlay(a)
    } else if a.screen == "result" {
        results(a)
    } else if a.screen == "progress" {
        progress(a)
    } else {
        start(a)
    };
    let gutter = if a.narrow { 12 } else { 26 };
    let home = a.screen.is_empty() && a.overlay.is_empty();
    let content = if home && a.wide {
        content
            .width_request(784)
            .horizontal_options(LayoutOptions::Center)
    } else {
        content
    };
    let body = stack()
        .width_request(if home && a.wide {
            1132
        } else if a.wide && a.screen == "result" {
            1080
        } else {
            836
        })
        .horizontal_options(LayoutOptions::Center)
        .padding((
            gutter,
            if a.short {
                6
            } else if a.wide {
                24
            } else {
                16
            },
            gutter,
            32,
        ))
        .spacing(if a.short {
            10
        } else if a.tall
            && a.screen.is_empty()
            && a.overlay.is_empty()
            && !a.importing
            && !a.settings
        {
            54
        } else {
            22
        });
    if pinned {
        let top = nav(a).padding((gutter, 8));
        let scroll = SkiaScroll::new()
            .fill()
            .content(body.children(content))
            .row(1);
        SkiaGrid::new()
            .fill()
            .row_definitions("Auto,*")
            .children((top, scroll))
    } else {
        SkiaLayer::new().fill().children(
            SkiaScroll::new()
                .fill()
                .content(body.children((nav(a), content))),
        )
    }
}
fn rendering() -> drawnui::RenderingModeType {
    drawnui::RenderingModeType::Accelerated
}

pub fn ui() -> Ui<State> {
    let initial = State {
        limit: "500".into(),
        depth: "10".into(),
        modified: true,
        delay: 2,
        ..Default::default()
    };
    let mut ui = Ui::new(initial, |a| {
        SkiaLayer::new()
            .fill()
            .assign(&mut a.root)
            .children(page(a))
    })
    .font_bytes("Default", include_bytes!("../assets/OpenSans-Regular.ttf"))
    .font_bytes("Bold", include_bytes!("../assets/OpenSans-Semibold.ttf"))
    .background(BG)
    .rendering_mode(rendering())
    .gestures(GesturesMode::Lock)
    .default_accessibility_role::<SkiaLabel>(Aria::TEXT)
    .default_accessibility_role::<SkiaButton>(Aria::BUTTON)
    // A right-click that no control took: nothing. The browser's own menu has no use over a drawn
    // app (its "Save image" / "Copy" would act on the whole canvas).
    .on_context_menu(|_: &mut State, _, _| true)
    .on_canvas_resized(|a, size, cx| {
        let modes = (
            size.width < 620.,
            size.width < 370.,
            size.height < 560.,
            size.height >= 780.,
            size.width >= 980.,
        );
        if modes != (a.narrow, a.tiny, a.short, a.tall, a.wide) {
            (a.narrow, a.tiny, a.short, a.tall, a.wide) = modes;
            a.refresh(cx)
        }
    })
    .on_key_down(|a, e, cx| {
        if e.key == "Escape" && !a.overlay.is_empty() {
            back(a, cx);
            true
        } else {
            false
        }
    })
    .on_after_frame(|ui, _| {
        let events = INBOX.with_borrow_mut(std::mem::take);
        if events.is_empty() {
            return;
        }
        for event in events {
            ui.state.event(event, &mut ui.tree.cx());
        }
        ui.state_changed()
    });
    ui.set_accessibility_enabled(true);
    ui
}

fn social(a: &State, url: &str, large: bool, detail: bool) -> Build<SkiaLayout> {
    let mut parts: Vec<Detached> = vec![];
    let card = a.cards.get(url).unwrap_or(&Value::Null);
    let image = card["image"]
        .as_str()
        .filter(|s| s.starts_with("https://") || s.starts_with("http://"));
    let height = if large {
        if a.narrow { 140 } else { 180 }
    } else {
        94
    };
    let mut visuals: Vec<Detached> = vec![];
    if let Some(src) = image {
        visuals.push(
            SkiaImage::new(src.to_string())
                .fill_x()
                .height_request(height)
                .aspect(if detail {
                    TransformAspect::AspectFit
                } else {
                    TransformAspect::AspectCover
                })
                .background_color(LIGHT)
                // Fades in once its picture has loaded.
                .opacity(if a.seen_images.contains(src) { 1.0 } else { 0.0 })
                .on_success({
                    let src = src.to_string();
                    move |me, a: &mut State, cx, _| {
                        if a.seen_images.insert(src.clone()) {
                            cx.fade_to(me, 1.0, 250.0, drawnui::easing::cubic_out);
                        }
                    }
                })
                .on_context_menu({
                    let src = src.to_string();
                    move |_, a: &mut State, cx, menu| {
                        image_menu(a, cx, src.clone(), menu.location);
                        true
                    }
                })
                .accessibility_label(
                    card["alt"]
                        .as_str()
                        .filter(|v| !v.is_empty())
                        .unwrap_or("Social image"),
                )
                .into(),
        )
    }
    let source = card["source"].as_str().unwrap_or("");
    let site = card["site"]
        .as_str()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| url.split('/').nth(2).unwrap_or(url));
    if !source.is_empty() {
        parts.push(
            ink(format!("{site}  ·  {source}"))
                .font_size(13)
                .text_color(ACCENT)
                .fill_x()
                .into(),
        )
    }
    if let Some(error) = card["error"].as_str() {
        parts.push(ink(error).fill_x().into())
    } else if card.is_null() {
        parts.push(ink("Checking social metadata…").into())
    } else {
        let lines = if detail { -1 } else { 2 };
        parts.push(
            strong(
                card["title"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .unwrap_or("Missing title"),
            )
            .font_size(if large { 21 } else { 16 })
            .max_lines(lines)
            .fill_x()
            .into(),
        );
        parts.push(
            ink(card["description"]
                .as_str()
                .filter(|s| !s.is_empty())
                .unwrap_or("Missing description"))
            .text_color(MUTED)
            .font_size(14)
            .max_lines(lines)
            .fill_x()
            .into(),
        );
        if image.is_none() {
            parts.push(
                ink("No social image")
                    .font_size(13)
                    .text_color(MUTED)
                    .into(),
            )
        }
    }
    if large {
        parts.push(
            ink(url)
                .text_color(ACCENT)
                .font_size(14)
                .line_break_mode(LineBreakMode::CharacterWrap)
                .fill_x()
                .into(),
        )
    }
    if detail {
        if let Some(src) = image {
            parts.push(
                ink(src)
                    .fill_x()
                    .line_break_mode(LineBreakMode::CharacterWrap)
                    .into(),
            )
        }
    }
    let text = stack().spacing(5).children(parts);
    if visuals.is_empty() {
        return text;
    }
    let visual = stack().children(visuals);
    if a.narrow || detail {
        stack().children((visual, text))
    } else {
        SkiaGrid::new()
            .fill_x()
            .column_definitions(if large { "2*,3*" } else { "138,*" })
            .column_spacing(16)
            .children((
                visual,
                text.column(1).vertical_options(LayoutOptions::Center),
            ))
    }
}
fn hero_card(a: &State, url: &str) -> Build<SkiaShape> {
    panel(social(a, url, true, false), 12).use_cache(CacheType::Image)
}
fn hero(a: &mut State) -> Build<SkiaLayout> {
    let mut view = stack().assign(&mut a.hero);
    // Imported URL lists have no main page: the row still carries New scan.
    if !a.main.is_empty() || a.screen == "result" {
        let host = if a.main.is_empty() {
            "Imported URLs".to_string()
        } else {
            a.main.split('/').nth(2).unwrap_or(&a.main).trim_start_matches("www.").to_string()
        };
        let mut head: Vec<Detached> = vec![SkiaLabel::new(host.clone())
            .font_family("Bold")
            .font_size(if a.narrow { 22 } else { 30 })
            .text_color(NAVY)
            .max_lines(1)
            .vertical_options(LayoutOptions::Center)
            .accessibility_role(Aria::HEADING)
            .accessibility_label(format!("Results for {host}"))
            .into()];
        if a.screen == "result" {
            head.push(
                iconed(main_button("New scan", new_scan).height_request(44), "New scan", "plus", false, PAPER)
                    .width_request(136)
                    .column(1)
                    .into(),
            )
        }
        let row = SkiaGrid::new().fill_x().column_definitions("*,Auto").column_spacing(12).children(head);
        view = if a.main.is_empty() {
            view.children(row)
        } else {
            view.children((row, hero_card(a, &a.main)))
        }
    }
    view
}
fn progress(a: &mut State) -> Build<SkiaLayout> {
    stack().children((
        hero(a),
        heading("Crawling website"),
        live().observe(|me, a: &State| me.set_text(a.progress.clone())),
        button("Stop crawl", |_, _| send(json!(["stop"]))).fill_x(),
    ))
}
fn visible(a: &State) -> Vec<usize> {
    let q = a.filter.to_lowercase();
    a.data
        .pages
        .iter()
        .enumerate()
        .filter_map(|(i, (url, _))| (q.is_empty() || url.to_lowercase().contains(&q)).then_some(i))
        .collect()
}
fn update_list(a: &mut State, cx: &mut Cx) {
    replace_rows(a, cx, visible(a))
}

fn replace_rows(a: &mut State, cx: &mut Cx, matches: Vec<usize>) {
    let id = a.list;
    cx.clear_children(id);
    cx.add_child(id, rows(a, matches));
}
fn card_body(a: &State, i: usize) -> Build<SkiaLayout> {
    let url = &a.data.pages[i].0;

    let inspect = button("Inspect preview", move |a, cx| {
        a.detail = a.data.pages[i].0.clone();
        a.open("detail", cx)
    })
    .accessibility_label(format!("Inspect preview for {url}"));
    let text = button("Crawler text", move |a, cx| {
        show_text(a, cx, a.data.pages[i].0.clone())
    })
    .accessibility_label(format!("Crawler text for {url}"));
    if a.plain {
        return stack().children(text.fill_x());
    }
    let actions = if a.narrow {
        stack()
            .spacing(6)
            .children((inspect.fill_x(), text.fill_x()))
    } else {
        pair(inspect, text)
    };
    stack()
        .spacing(7)
        .children((social(a, url, false, false), actions))
}
fn rows(a: &mut State, matches: Vec<usize>) -> Build<SkiaLayout> {
    a.shown = matches;
    let matches = &a.shown;
    a.slots.clear();
    let mut entries: Vec<Detached> = vec![];
    if matches.is_empty() {
        entries.push(ink("No matching URLs").into())
    } else {
        let all = matches.iter().all(|i| a.data.selected.contains(i));
        let toggle = if all {
            "Deselect shown"
        } else {
            "Select shown"
        };
        entries.push(
            button(toggle, |a, cx| {
                let all = a.shown.iter().all(|i| a.data.selected.contains(i));
                for &i in &a.shown {
                    if all {
                        a.data.selected.remove(&i);
                    } else {
                        a.data.selected.insert(i);
                    }
                }
                update_list(a, cx)
            })
            .assign(&mut a.bulk)
            .fill_x()
            .into(),
        );
    }
    for &i in matches.iter().skip(a.offset).take(PAGE) {
        let url = &a.data.pages[i].0;
        let mut controls: Vec<Detached> = vec![
            checked(url, a.data.selected.contains(&i), move |a, cx, on| {
                if on {
                    a.data.selected.insert(i);
                } else {
                    a.data.selected.remove(&i);
                }
                if let Some(mut btn) = cx.get_mut(a.bulk) {
                    btn.set_text(if a.shown.iter().all(|k| a.data.selected.contains(k)) {
                        "Deselect shown"
                    } else {
                        "Select shown"
                    });
                }
            })
            .into(),
        ];

        {
            let mut slot = stack();
            if a.cards.contains_key(url) {
                slot = slot.children(card_body(a, i));
            }
            let mut handle = Handle::default();
            slot = slot.assign(&mut handle);
            a.slots.insert(url.clone(), (i, handle));
            controls.push(slot.into());
        }
        entries.push(
            // Cache visible cards individually. Keep long scroll content uncached.
            panel(stack().spacing(7).children(controls), 12)
                .use_cache(CacheType::Image)
                .into(),
        );
    }
    if matches.len() > PAGE {
        entries.push(
            centered(ink(format!(
                "{}–{} of {}",
                a.offset + 1,
                (a.offset + PAGE).min(matches.len()),
                matches.len()
            )))
            .into(),
        );
        entries.push(
            step_pair(
                button("Previous", |a, cx| {
                    a.offset = a.offset.saturating_sub(PAGE);
                    a.refresh(cx)
                })
                .responds_to_gestures(a.offset > 0),
                button("Next", |a, cx| {
                    a.offset += PAGE;
                    a.refresh(cx)
                })
                .responds_to_gestures(a.offset + PAGE < matches.len()),
            )
            .into(),
        )
    }
    stack().children(entries)
}
fn results(a: &mut State) -> Build<SkiaLayout> {
    let mut controls: Vec<Detached> = vec![];
    let title = heading("")
        .fill_x()
        .accessibility_live(Aria::LIVE_POLITE)
        .observe(|me, a: &State| {
            me.set_text(format!(
                "{} of {} URLs selected",
                a.data.selected.len(),
                a.data.pages.len()
            ))
        });
    controls.push(title.into());
    if !a.note.is_empty() {
        controls.push(ink(&a.note).fill_x().font_size(14).text_color(MUTED).into())
    }

    if !a.excluded.is_empty() {
        controls.push(
            button(format!("Excluded pages ({})", a.excluded.len()), |a, cx| {
                show_text(a, cx, a.excluded[0].clone())
            })
            .fill_x()
            .into(),
        )
    }
    if a.data.pages.is_empty() {
        if a.crawling {
            controls.push(
                live()
                    .observe(|me, a: &State| me.set_text(a.checks.clone()))
                    .into(),
            );
            controls.push(button("Stop crawl", |_, _| send(json!(["stop"]))).fill_x().into());
        }
        return stack().children((hero(a), panel(stack().children(controls), 14)));
    }
    controls.push(
        button(
            if a.txt { "Format: TXT" } else { "Format: XML" },
            |a, cx| {
                a.txt = !a.txt;
                a.refresh(cx)
            },
        )
        .accessibility_hint("Switch XML and plain text")
        .fill_x()
        .into(),
    );
    let preview = button("Preview", |a, cx| a.open("preview", cx))
        .observe(|me, a: &State| me.set_responds_to_gestures(!a.data.selected.is_empty()));
    let download_title = if !cfg!(target_os = "emscripten") {
        "Copy export"
    } else if a.txt {
        "Download TXT"
    } else {
        "Download XML"
    };
    let download = main_button(download_title, |a, cx| {
        let text = a.data.export(!a.txt);
        if cfg!(target_os = "emscripten") {
            send(json!(["download", text, if a.txt { "txt" } else { "xml" }]))
        } else {
            cx.set_clipboard(text);
            a.checks = "Copied to clipboard".into()
        }
    })
    .observe(|me, a: &State| me.set_responds_to_gestures(!a.data.selected.is_empty()));
    let download = action(download, download_title, "download", PAPER, false);
    if a.tiny {
        controls.push(preview.fill_x().into());
        controls.push(download.fill_x().into())
    } else {
        controls.push(
            SkiaGrid::new()
                .fill_x()
                .column_definitions("110,*")
                .column_spacing(8)
                .children((
                    preview.fill_x().vertical_options(LayoutOptions::Center),
                    download.fill_x().column(1),
                ))
                .into(),
        )
    }
    controls.push(
        checked("Social previews", !a.plain, |a, cx, on| {
            a.plain = !on;
            update_list(a, cx)
        })
        .into(),
    );
    if a.scanning
        || a.data
            .pages
            .iter()
            .any(|(u, _)| a.cards.get(u).is_none_or(|c| c["error"].is_string()))
    {
        controls.push(
            button(
                if a.crawling {
                    "Stop crawl"
                } else if a.scanning {
                    "Stop checks"
                } else {
                    "Check pages"
                },
                |a, cx| {
                    if a.scanning {
                        send(json!(["stop"]));
                        return;
                    }
                    let urls: Vec<_> = a
                        .data
                        .pages
                        .iter()
                        .filter(|(u, _)| a.cards.get(u).is_none_or(|c| c["error"].is_string()))
                        .map(|(u, _)| u)
                        .collect();
                    send(json!(["inspect", urls, a.delay * 1000]));
                    a.scanning = true;
                    a.plain = false;
                    a.checks = "Checking robots.txt…".into();
                    a.refresh(cx)
                },
            )
            .fill_x()
            .into(),
        )
    }
    controls.push(
        live()
            .observe(|me, a: &State| {
                me.set_text(a.checks.clone());
                me.set_is_visible(!a.checks.is_empty())
            })
            .into(),
    );
    let tools =
        panel(stack().spacing(9).children(controls), 14).use_cache(CacheType::ImageComposite);
    let listing = rows(a, visible(a));
    let list = stack().assign(&mut a.list).children(listing);
    let filter = field("Filter URLs", "Filter URLs", &a.filter).on_text_changed(
        |_, a: &mut State, cx, s| {
            if a.filter != s {
                a.filter = s.into();
                let previous_offset = std::mem::take(&mut a.offset);
                let matches = visible(a);
                // Preserve mounted controls and image caches while filter still matches same URLs.
                if matches != a.shown || previous_offset != 0 {
                    replace_rows(a, cx, matches)
                }
            }
        },
    );
    let column = stack().children((filter, list));
    let content = if a.wide {
        SkiaGrid::new()
            .fill_x()
            .column_definitions("350,*")
            .column_spacing(18)
            .children((tools, column.column(1)))
    } else {
        stack().children((tools, column))
    };
    stack().children((hero(a), content))
}
const GUIDE_TITLE: &str = "How to use SiteCheck";
const GUIDE: [&str; 5] = [
    "1. Enter your website URL and choose Scan website. Only scan sites you own or have permission to inspect.",
    "2. To start from saved URLs, choose Import URLs, paste links or select XML or TXT, then choose Generate sitemap. Choose Check pages to fetch previews and text.",
    "3. Choose Inspect preview to review Open Graph and X cards. Choose Crawler text to read page text before JavaScript runs. Check Excluded pages for noindex or canonical hints.",
    "4. Select URLs to include, choose Preview, then Download XML. Publish sitemap.xml at site root. Switch format to TXT for plain URLs.",
    "5. Choose New scan to check another site. Choose History on home screen to reopen saved results.",
];
const HELP: [&str; 4] = [
    "SiteCheck checks robots.txt, follows same-origin HTML links and follows redirects. JavaScript-generated links are skipped.",
    "Social previews use Open Graph, X and HTML fallback fields. External image hosts may receive requests, including on history restore.",
    "Search engines may render JavaScript and decide what to index. Crawler text only shows initial HTML.",
    "Recent results stay on this device until cleared or evicted. Page text stays in memory during current scan.",
];
fn append_guide(items: &mut Vec<Detached>) {
    items.push(heading(GUIDE_TITLE).into());
    for line in GUIDE {
        items.push(ink(line).fill_x().into())
    }
    items.push(heading("How it works").into());
    for line in HELP {
        items.push(ink(line).fill_x().into())
    }
}
/// The desktop build writing the web page's text for search engines (DRAWNUI_PRERENDER): it shows
/// what the web build shows, plus the "How it works" text that the web page opens on request.
fn prerender() -> bool {
    std::env::var_os("DRAWNUI_PRERENDER").is_some()
}
fn overlay(a: &State) -> Build<SkiaLayout> {
    let mut pieces: Vec<Detached> = vec![];
    match a.overlay.as_str() {
        "help" => {
            append_guide(&mut pieces);
            pieces.push(
                SkiaLabel::new("Built with DrawnUI")
                    .font_size(15)
                    .font_family("Bold")
                    .text_color(ACCENT)
                    .padding((8, 10))
                    .horizontal_options(LayoutOptions::Center)
                    .accessibility_role(Aria::LINK)
                    .accessibility_hint("Opens DrawnUI for Rust")
                    .on_hovered(|me, _: &mut State, _, on| {
                        me.set_text_color(if on { Color::new(0xff193cb5) } else { ACCENT })
                    })
                    .on_tapped(|_, _: &mut State, cx| {
                    if !left_click(cx) {
                        return;
                    }
                        cx.open_url("https://drawnui.net/articles/rust/")
                    })
                    .into(),
            );
        }
        "preview" => {
            pieces.push(heading(if a.txt { "sitemap.txt" } else { "sitemap.xml" }).into());
            pieces.push(
                button("Copy full export", |a, cx| {
                    cx.set_clipboard(a.data.export(!a.txt))
                })
                .into(),
            );
            let mut text = a.data.export(!a.txt);
            if text.len() > 32000 {
                pieces.push(
                    ink("Showing first 32 KB. Copy and download include full export.")
                        .fill_x()
                        .into(),
                );
                text.truncate(text.floor_char_boundary(32000))
            }
            pieces.push(
                ink(text)
                    .line_break_mode(LineBreakMode::CharacterWrap)
                    .fill_x()
                    .into(),
            )
        }

        "text" => {
            pieces.push(heading("Crawler text").into());
            pieces.push(
                ink(&a.detail)
                    .line_break_mode(LineBreakMode::CharacterWrap)
                    .fill_x()
                    .text_color(ACCENT)
                    .into(),
            );
            if let Some(i) = a.excluded.iter().position(|x| x == &a.detail) {
                pieces.push(
                    strong(format!(
                        "Excluded from sitemap · {} of {}",
                        i + 1,
                        a.excluded.len()
                    ))
                    .into(),
                );
                if a.excluded.len() > 1 {
                    pieces.push(
                        step_pair(
                            button("Previous", move |a, cx| {
                                show_text(
                                    a,
                                    cx,
                                    a.excluded[(i + a.excluded.len() - 1) % a.excluded.len()]
                                        .clone(),
                                )
                            }),
                            button("Next", move |a, cx| {
                                show_text(a, cx, a.excluded[(i + 1) % a.excluded.len()].clone())
                            }),
                        )
                        .into(),
                    );
                }
            }
            pieces.push(ink("Initial HTML before JavaScript runs. Search engines may render more content. Index status is unknown.").text_color(MUTED).fill_x().into());
            if let Some(text) = a.report["text"].as_str() {
                pieces.push(
                    strong(a.report["summary"].as_str().unwrap_or(""))
                        .fill_x()
                        .into(),
                );
                for line in a.report["notes"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                {
                    pieces.push(
                        ink(line)
                            .fill_x()
                            .line_break_mode(LineBreakMode::CharacterWrap)
                            .into(),
                    )
                }
                if !text.is_empty() {
                    pieces.push(
                        iconed(
                            button("Copy text", |a, cx| {
                                cx.set_clipboard(a.report["text"].as_str().unwrap_or("").to_string())
                            }),
                            "Copy text",
                            "copy",
                            false,
                            ACCENT,
                        )
                        .into(),
                    );
                    let start = a.text_page * 3000;
                    let part: String = text.chars().skip(start).take(3000).collect();
                    let count = text.chars().count().div_ceil(3000);
                    if count > 1 {
                        pieces.push(
                            strong(format!("Text · {} of {}", a.text_page + 1, count)).into(),
                        );
                        pieces.push(
                            step_pair(
                                button("Previous", |a, cx| {
                                    a.text_page = a.text_page.saturating_sub(1);
                                    a.refresh(cx)
                                })
                                .responds_to_gestures(start > 0),
                                button("Next", |a, cx| {
                                    a.text_page += 1;
                                    a.refresh(cx)
                                })
                                .responds_to_gestures(a.text_page + 1 < count),
                            )
                            .into(),
                        );
                    }
                    pieces.push(ink(part).fill_x().into());
                }
            } else if a.report.is_null() {
                pieces.push(ink("Reading page…").into())
            } else {
                pieces.push(ink(a.report["error"].as_str().unwrap_or("Page text is only kept during current scan. Fetch page to inspect it again.")).fill_x().into());
                if !a.scanning {
                    pieces.push(
                        button("Fetch page", |a, cx| {
                            a.report = Value::Null;
                            send(json!(["fetchText", a.detail, a.delay * 1000]));
                            a.refresh(cx)
                        })
                        .fill_x()
                        .into(),
                    );
                }
            }
        }
        "detail" => {
            pieces.push(heading("Social preview").into());
            pieces.push(social(a, &a.detail, true, true).into())
        }
        _ => {
            pieces.push(heading("Recent sitemaps").into());
            if a.history.is_empty() {
                pieces.push(ink("No saved sitemaps on this device yet.").fill_x().into())
            } else {
                for (i, r) in a.history.iter().enumerate() {
                    pieces.push(strong(r[0].as_str().unwrap_or("")).fill_x().into());
                    pieces.push(
                        ink(format!("{} URLs · {}", r[1], r[2].as_str().unwrap_or("")))
                            .fill_x()
                            .into(),
                    );
                    pieces.push(
                        button("Open sitemap", move |_, _| send(json!(["restore", i]))).into(),
                    );
                }
                pieces.push(button("Clear history", |_, _| send(json!(["clear"]))).into())
            }
        }
    }
    stack().children(panel(stack().children(pieces), 18))
}
impl State {
    fn event(&mut self, v: Value, cx: &mut Cx) {
        let arg = || v[1].as_str().unwrap_or("").to_string();
        match v[0].as_str().unwrap_or("") {
            "text" => {
                if self.overlay != "text" || self.detail != arg() {
                    return;
                }
                self.report = v[2].clone()
            }
            "progress" => {
                self.progress = format!("{}\n{}", arg(), v[2].as_str().unwrap_or(""));
                if self.crawling && self.screen == "result" {
                    self.checks = arg()
                }
                return;
            }
            // A crawled page, sent as soon as it is read: the results screen fills while the crawl runs.
            "found" => {
                if !self.crawling {
                    return;
                }
                let url = arg();
                self.cards.insert(url.clone(), v[2].clone());
                let opening = self.screen != "result";
                if opening {
                    self.screen = "result".into();
                    self.scanning = true;
                    self.checks = self.progress.lines().next().unwrap_or("").into();
                }
                if v[2]["excluded"] == true {
                    self.excluded.push(url);
                    // The button with the count appears with the first excluded page.
                    if !opening && self.excluded.len() > 1 {
                        return;
                    }
                } else {
                    let first = self.data.pages.is_empty();
                    self.data.call(json!(["pages", [[url, v[3].as_str().unwrap_or("")]]]));
                    if !opening && !first {
                        if self.overlay.is_empty() && self.filter.is_empty() && self.shown.len() < PAGE {
                            update_list(self, cx)
                        }
                        return;
                    }
                }
            }
            "card" | "checked" if !self.scanning => return,
            "main" | "card" => {
                let url = arg();
                if v[0] == "main" || self.main.is_empty() {
                    self.main = url.clone()
                }
                if !v[2].is_null() {
                    self.cards.insert(url.clone(), v[2].clone());
                }
                if v[0] == "card" {
                    self.checks = v[3].as_str().unwrap_or("").into()
                }
                if !self.overlay.is_empty() {
                    return;
                }
                if self.main == url {
                    cx.clear_children(self.hero);
                    cx.add_child(self.hero, hero_card(self, &url));
                }
                if v[0] == "card" {
                    // Preserve other cards, scroll position, filter focus and selection.
                    if let Some(&(i, slot)) = self.slots.get(&url) {
                        cx.clear_children(slot);
                        cx.add_child(slot, card_body(self, i));
                    }
                }
                return;
            }
            "results" => {
                let live = self.crawling && self.screen == "result";
                let unselected: HashSet<String> = (0..self.data.pages.len())
                    .filter(|i| !self.data.selected.contains(i))
                    .map(|i| self.data.pages[i].0.clone())
                    .collect();
                self.crawling = false;
                self.scanning = false;
                self.data = Map::default();
                self.data.call(json!(["pages", v[1]["pages"]]));
                for (i, (url, _)) in self.data.pages.iter().enumerate() {
                    if unselected.contains(url) {
                        self.data.selected.remove(&i);
                    }
                }
                self.cards.clear();
                self.excluded.clear();
                for pair in v[1]["cards"].as_array().into_iter().flatten() {
                    if let Some(url) = pair[0].as_str() {
                        if pair[1]["excluded"] == true {
                            self.excluded.push(url.into())
                        }
                        self.cards.insert(url.into(), pair[1].clone());
                    }
                }
                self.main = v[1]["mainURL"].as_str().unwrap_or("").into();
                self.note = v[1]["issues"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join(" · ");
                self.screen = "result".into();
                self.overlay.clear();
                if !live {
                    self.offset = 0;
                    self.filter.clear();
                }
                self.plain = false;
                self.checks.clear()
            }
            "checked" => {
                self.scanning = false;
                self.checks = arg()
            }
            "update" => {
                self.update = true;
                // the page rebuilds below and shows the banner
            }
            "storage" => {
                self.checks = arg();
                return;
            }
            "history" => {
                self.history = v[1].as_array().cloned().unwrap_or_default();
                self.overlay = "history".into()
            }
            "file" => {
                self.paste = arg();
                self.message.clear()
            }
            "error" => {
                self.crawling = false;
                self.scanning = false;
                self.message = arg();
                self.screen.clear();
                self.overlay.clear()
            }
            _ => return,
        }
        self.refresh(cx)
    }
}
#[cfg(all(test, not(target_os = "emscripten")))]
mod tests {
    use super::*;
    use drawnui::testing::Headless;
    #[test]
    fn adaptive_controls_and_accessibility() {
        let mut h = Headless::new(ui(), 1280, 820, 1.);
        h.frame();
        h.ui.state.url = "https://example.com/".into();
        for (w, height) in [(320, 640), (390, 844), (844, 390), (768, 1024), (1280, 820)] {
            h.resize(w, height);
            h.frame_after(1100.);
            assert_eq!(h.ui.state.url, "https://example.com/");
            let nodes = h.ui.accessibility_nodes();
            for name in [
                "Website URL",
                "Scan website",
                "Crawl website",
                "Import URLs",
            ] {
                let n = nodes.iter().find(|n| n.label == name).unwrap_or_else(|| {
                    panic!(
                        "Missing {name} at {w}: {:?}",
                        nodes.iter().map(|n| &n.label).collect::<Vec<_>>()
                    )
                });
                assert!(
                    n.rect.left >= 0. && n.rect.right <= w as f32 + 1.,
                    "{name}: {:?}",
                    n.rect
                );
            }
            let heading = nodes
                .iter()
                .find(|n| n.label == "Sitemaps & Social Previews")
                .unwrap();
            assert!(
                h.ui.tree
                    .base(heading.control)
                    .unwrap()
                    .p
                    .accessibility_text_selectable
            );
        }
        h.ui.state.event(
            json!(["results",{"pages":[["https://example.com/",""]]}]),
            &mut h.ui.tree.cx(),
        );
        h.ui.state_changed();
        h.frame_after(1100.);
        assert_eq!(h.ui.state.data.selected.len(), 1);
        assert!(
            h.ui.accessibility_nodes()
                .iter()
                .any(|n| n.label == "1 of 1 URLs selected")
        );
    }
}

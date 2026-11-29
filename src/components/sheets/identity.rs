use std::time::Duration;

use leptos::leptos_dom::helpers::set_interval_with_handle;
use leptos::prelude::*;

use super::SheetHead;
use crate::libs::browser::{now_ms, reduced_motion};
use crate::libs::content::CTAS;
use crate::libs::locale;
use crate::structs::{PortfolioContent, Project};

#[derive(Clone, Copy)]
struct Slide {
    project_id: &'static str,
    project_title: &'static str,
    label: &'static str,
    src: &'static str,
}

fn featured_item(p: Project) -> impl IntoView {
    view! {
        <li class="sel-item">
            <a
                class="sel-link"
                href=format!("#{}", p.id)
                aria-haspopup="dialog"
                aria-label=format!(
                    "{} \u{2014} {}",
                    locale::t(p.title),
                    locale::t("sheets.work.open_record"),
                )
            >
                <span class="sel-top">
                    <span class="sel-no num" aria-hidden="true">{p.no}</span>
                    <span class="sel-title t-card">{move || locale::t(p.title)}</span>
                    <svg class="ico" aria-hidden="true">
                        <use href="#dim-arrow"/>
                    </svg>
                </span>
                <span class="sel-brief">{move || locale::t(p.brief)}</span>
            </a>
        </li>
    }
}

#[component]
pub fn Identity(content: PortfolioContent) -> impl IntoView {
    let p = content.personal.clone();
    let featured: Vec<Project> = content.featured().copied().collect();
    let f_len = featured.len();

    let slides: Vec<Slide> = featured
        .iter()
        .flat_map(|proj| {
            proj.plates.iter().filter_map(move |plate| {
                plate.image.map(|src| Slide {
                    project_id: proj.id,
                    project_title: proj.title,
                    label: plate.label,
                    src,
                })
            })
        })
        .collect();
    let slide_count = slides.len();
    let slides_sv = StoredValue::new(slides);
    let idx = RwSignal::new(0usize);
    let paused = RwSignal::new(false);
    let tuning = RwSignal::new(false);
    let rng = StoredValue::new(0x9e37_79b9_7f4a_7c15u64);
    let deck = StoredValue::new(Vec::<usize>::new());

    let next_rand = move || -> usize {
        let mut x = rng.get_value() ^ now_ms().to_bits();
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        rng.set_value(x);
        x as usize
    };

    let draw_next = move |avoid: Option<usize>| -> usize {
        let mut q = deck.get_value();
        if q.is_empty() {
            q = (0..slide_count).collect();
            for i in (1..q.len()).rev() {
                let j = next_rand() % (i + 1);
                q.swap(i, j);
            }
            if let Some(prev) = avoid {
                if q.len() > 1 && q.last().copied() == Some(prev) {
                    let last = q.len() - 1;
                    q.swap(0, last);
                }
            }
        }
        let next = q.pop().unwrap_or(0);
        deck.set_value(q);
        next
    };

    if slide_count > 1 {
        Effect::new(move |ran: Option<bool>| {
            if ran == Some(true) {
                return true;
            }
            idx.set(draw_next(None));
            if reduced_motion() {
                return true;
            }
            if let Ok(handle) = set_interval_with_handle(
                move || {
                    if !paused.get_untracked() {
                        tuning.set(true);
                        let cur = idx.get_untracked();
                        idx.set(draw_next(Some(cur)));
                    }
                },
                Duration::from_millis(3600),
            ) {
                on_cleanup(move || handle.clear());
            }
            true
        });
    }

    let step_slide = move |delta: isize| {
        if slide_count == 0 {
            return;
        }
        tuning.set(true);
        idx.update(|i| {
            let n = slide_count as isize;
            *i = ((*i as isize + delta).rem_euclid(n)) as usize;
        });
    };

    view! {
        <>
            <SheetHead index=0 view_key="sheets.identity.view" show_meta=false/>
            <div class="p-body id-body">
                <div class="id-main">
                    <h1 class="macro t-display">{p.name}</h1>
                    <p class="id-sub">
                        <span class="id-role">{move || locale::t(p.title)}</span>
                        <span class="id-dot" aria-hidden="true">"/"</span>
                        <span>{move || locale::t(p.location)}</span>
                        <span class="id-dot" aria-hidden="true">"/"</span>
                        <span class="id-avail-inline">{move || locale::t(p.availability)}</span>
                    </p>
                    <div class="id-bio">
                        {move || p.brief
                            .iter()
                            .map(|key| locale::t(key))
                            .map(|para| view! { <p class="t-body">{para}</p> })
                            .collect_view()}
                    </div>
                    <div class="cta-row">
                        <a class="cta cta-go" href=CTAS[0].href>
                            {move || locale::t(CTAS[0].label)}
                        </a>
                        <a class="cta-link" href=p.resume target="_blank" rel="noopener">
                            {move || locale::t("sheets.identity.download_cv")}
                            <svg class="ico" aria-hidden="true">
                                <use href="#dim-arrow"/>
                            </svg>
                        </a>
                        <a class="cta-link" href=format!("mailto:{}", p.email)>
                            {p.email}
                        </a>
                    </div>
                </div>

                <div class="id-right">
                    {(slide_count > 0).then(|| {
                        view! {
                            <section
                                class="reel"
                                aria-label="Featured projects commercial reel"
                                on:mouseenter=move |_| paused.set(true)
                                on:mouseleave=move |_| paused.set(false)
                                on:focusin=move |_| paused.set(true)
                                on:focusout=move |_| paused.set(false)
                            >
                                <div class="reel-screen" class:is-tuning=move || tuning.get()
                                    on:animationend=move |_| tuning.set(false)
                                >
                                    {move || {
                                        let list = slides_sv.get_value();
                                        let cur = idx.get() % list.len();
                                        let s = list[cur];
                                        view! {
                                            <a
                                                class="reel-link"
                                                href=format!("#{}", s.project_id)
                                                aria-haspopup="dialog"
                                            >
                                                <img
                                                    class="reel-img"
                                                    src=s.src
                                                    alt=move || format!("{} — {}", locale::t(s.project_title), locale::t(s.label))
                                                    loading="eager"
                                                    decoding="async"
                                                />
                                                <span class="reel-crt" aria-hidden="true"></span>
                                                <span class="reel-osd" aria-hidden="true">
                                                    <span class="reel-rec">"REC"</span>
                                                    <span class="num">{format!("CH-{:02} / {:02}", cur + 1, list.len())}</span>
                                                </span>
                                                <span class="reel-cap">
                                                    <span class="reel-proj">{move || locale::t(s.project_title)}</span>
                                                    <span class="reel-lbl">{move || locale::t(s.label)}</span>
                                                </span>
                                            </a>
                                        }
                                    }}
                                    <div class="reel-nav">
                                        <button
                                            type="button"
                                            class="reel-btn"
                                            aria-label="Previous slide"
                                            on:click=move |_| step_slide(-1)
                                        >"\u{2039}"</button>
                                        <button
                                            type="button"
                                            class="reel-btn"
                                            aria-label="Next slide"
                                            on:click=move |_| step_slide(1)
                                        >"\u{203a}"</button>
                                    </div>
                                </div>
                            </section>
                        }
                    })}

                    <section class="id-selected" aria-labelledby="sel-h">
                        <div class="sel-head">
                            <h2 class="t-label" id="sel-h">
                                {move || locale::t("sheets.work.featured")}
                            </h2>
                            <span class="t-label num">{format!("{:02}", f_len)}</span>
                        </div>
                        <ul class="sel-list">
                            {featured.into_iter().map(featured_item).collect_view()}
                        </ul>
                        <a class="sel-all" href="#p-work">
                            {move || locale::t(CTAS[0].label)} " "
                            {move || format!("({:02})", content.projects.len())}
                            <svg class="ico" aria-hidden="true">
                                <use href="#dim-arrow"/>
                            </svg>
                        </a>
                    </section>
                </div>
            </div>
        </>
    }
}

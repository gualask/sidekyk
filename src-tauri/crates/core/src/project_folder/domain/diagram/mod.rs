//! Mermaid diagrams for the preview, drawn by merman as an SVG the webview shows as an image: in
//! the app's colors and font, sized, running nothing. Pure: the source comes from the caller.

mod colors;
mod contracts;
mod css_color;
mod fonts;

use std::time::{Duration, Instant};

use merman::svg::SvgOutputProfile;
use merman::{MermaidConfig, OperationControl, RenderError, Renderer};

pub use contracts::{Diagram, DiagramColors, DiagramRequest};

/// Mermaid's own limit on a diagram's text (`maxTextSize`, 50,000 characters) at 4 bytes a
/// character at most: a longer source is refused before merman reads it.
const MAX_SOURCE_BYTES: usize = 200_000;

/// A diagram that takes longer is given up (merman checks between its steps).
const DEADLINE: Duration = Duration::from_secs(5);

/// The diagram a source draws, in `colors`. A source Mermaid does not read is `Invalid`; a color
/// that does not read, or a source past the limit, fails.
pub fn render_diagram(request: &DiagramRequest) -> anyhow::Result<Diagram> {
    anyhow::ensure!(
        request.source.len() <= MAX_SOURCE_BYTES,
        "a diagram of {} bytes is past the limit",
        request.source.len()
    );
    let started = Instant::now();
    let diagram = draw(request)?;
    let ms = started.elapsed().as_millis() as u64;
    let drawn = matches!(diagram, Diagram::Drawn { .. });
    tracing::debug!(ms, bytes = request.source.len(), drawn, "diagram");
    Ok(diagram)
}

/// merman's drawing of the source, in the app's colors and measured with its font.
fn draw(request: &DiagramRequest) -> anyhow::Result<Diagram> {
    let config = MermaidConfig::from_value(colors::theme_config(&request.colors)?);
    let renderer = Renderer::builder()
        .with_site_config(config)
        .with_native_font_context(fonts::measured()?.clone())
        .map_err(|error| anyhow::anyhow!("the diagrams' font: {error}"))?
        // Mermaid's own look, not merman's
        .with_output_profile(SvgOutputProfile::MermaidV12Parity)
        .build()?;
    let rendered = renderer.render_svg_with(
        &request.source,
        renderer.default_svg_request(),
        OperationControl::new().with_deadline(DEADLINE),
    );
    Ok(match rendered {
        Ok(svg) => finished(svg.svg())?,
        Err(RenderError::NoDiagram) => Diagram::Invalid { detail: None },
        Err(error) => Diagram::Invalid {
            detail: Some(error.to_string()),
        },
    })
}

/// merman's SVG as an image shows it: its size from its view box (as an image an SVG sized
/// `100%` has none of its own), and the font it was measured with, cut to its characters.
fn finished(svg: &str) -> anyhow::Result<Diagram> {
    let root_end = svg
        .find('>')
        .filter(|_| svg.starts_with("<svg"))
        .ok_or_else(|| anyhow::anyhow!("merman's output is not an SVG"))?;
    let root = &svg[..root_end];
    let (width, height) = view_box_size(root)?;

    // the root's own size and style (`max-width`) leave; its size is the view box's
    let root = ["width", "height", "style"]
        .iter()
        .fold(root.to_string(), |root, name| {
            without_attribute(&root, name)
        });
    let font = fonts::style(svg)?;
    let mut out = String::with_capacity(svg.len() + font.len() + 64);
    out.push_str(&root);
    out.push_str(&format!(" width=\"{width}\" height=\"{height}\">"));
    push_body_with_font(&mut out, &svg[root_end + 1..], &font);
    Ok(Diagram::Drawn {
        svg: out,
        width,
        height,
    })
}

/// The size of the SVG whose root tag is `root`, from its view box: whole pixels, 1 at least.
fn view_box_size(root: &str) -> anyhow::Result<(u32, u32)> {
    let view_box = attribute(root, "viewBox")
        .ok_or_else(|| anyhow::anyhow!("merman's SVG has no view box"))?;
    let numbers: Vec<f64> = view_box
        .split([' ', ','])
        .filter(|part| !part.is_empty())
        .filter_map(|part| part.parse().ok())
        .collect();
    let [_, _, width, height] = numbers[..] else {
        anyhow::bail!("merman's view box {view_box:?} does not read");
    };
    Ok((width.ceil().max(1.0) as u32, height.ceil().max(1.0) as u32))
}

/// The SVG's `body`, after its root, with `font` first in its style: in the `<style>` it opens
/// with, else in one of its own.
fn push_body_with_font(out: &mut String, body: &str, font: &str) {
    match body.strip_prefix("<style>") {
        Some(styles) => {
            out.push_str("<style>");
            out.push_str(font);
            out.push_str(styles);
        }
        None => {
            out.push_str("<style>");
            out.push_str(font);
            out.push_str("</style>");
            out.push_str(body);
        }
    }
}

/// Where an attribute of a tag, written `name="value"`, is: the space before it, and its value's
/// start and end.
fn attribute_at(tag: &str, name: &str) -> Option<(usize, usize, usize)> {
    let start = tag.find(&format!(" {name}=\""))?;
    let value_start = start + name.len() + 3;
    let value_end = value_start + tag[value_start..].find('"')?;
    Some((start, value_start, value_end))
}

/// The value of an attribute of a tag, written `name="value"`.
fn attribute<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let (_, start, end) = attribute_at(tag, name)?;
    Some(&tag[start..end])
}

/// A tag without one of its attributes, written `name="value"`; as it is without it.
fn without_attribute(tag: &str, name: &str) -> String {
    match attribute_at(tag, name) {
        Some((start, _, end)) => format!("{}{}", &tag[..start], &tag[end + 1..]),
        None => tag.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::colors::tests::light;
    use super::*;

    fn draw(source: &str) -> Diagram {
        render_diagram(&DiagramRequest {
            source: source.into(),
            colors: light(),
        })
        .unwrap()
    }

    #[test]
    fn a_flowchart_is_drawn_sized_with_its_font() {
        let Diagram::Drawn { svg, width, height } =
            draw("flowchart TD\n  A[Agent edits] --> B{Ignored?}")
        else {
            panic!("not drawn");
        };
        assert!(width > 50 && height > 100, "{width}x{height}");
        let root = &svg[..svg.find('>').unwrap()];
        assert!(
            root.contains(&format!(" width=\"{width}\" height=\"{height}\"")),
            "{root}"
        );
        assert!(
            !root.contains("100%") && !root.contains("max-width"),
            "{root}"
        );
        assert!(svg.contains("@font-face{font-family:'Plus Jakarta Sans'"));
        assert!(svg.contains("Agent edits"));
        // the theme's node color
        assert!(svg.contains("#ffffff"));
        assert!(!svg.contains("<script"));
    }

    #[test]
    fn a_source_that_does_not_read_is_invalid() {
        let Diagram::Invalid { detail } = draw("flowchart TD\n  A --> ") else {
            panic!("drawn");
        };
        assert!(
            detail
                .as_deref()
                .is_some_and(|text| text.contains("unexpected end of input")),
            "{detail:?}"
        );
        assert!(matches!(
            draw("not a diagram"),
            Diagram::Invalid { detail: None }
        ));
    }

    #[test]
    fn a_layout_not_built_in_is_drawn_with_ours() {
        for layout in ["elk", "dagre"] {
            let source = format!("---\nconfig:\n  layout: {layout}\n---\nflowchart TD\n  A --> B");
            assert!(matches!(draw(&source), Diagram::Drawn { .. }), "{layout}");
        }
    }

    #[test]
    fn a_source_past_the_limit_fails() {
        let source = format!("flowchart TD\n{}", "  A --> B\n".repeat(30_000));
        assert!(render_diagram(&DiagramRequest {
            source,
            colors: light(),
        })
        .is_err());
    }

    #[test]
    fn the_root_keeps_its_other_attributes() {
        let Diagram::Drawn { svg, .. } =
            finished(r#"<svg id="merman" width="100%" height="25" style="max-width: 10px;" viewBox="0 0 10.2 20"><style>a{}</style><g/></svg>"#)
                .unwrap()
        else {
            panic!("not drawn");
        };
        assert!(
            svg.starts_with(
                r#"<svg id="merman" viewBox="0 0 10.2 20" width="11" height="20"><style>@font-face"#
            ),
            "{}",
            &svg[..120]
        );
        assert!(svg.ends_with("foreignObject{overflow:visible}a{}</style><g/></svg>"));
    }
}

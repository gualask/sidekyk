//! The commands on a note's images and its sub-tasks': added from files or pasted, marked, taken
//! out and back, given as PNG.
//! Every command names a book: the Inbox, or a project of the list.

use crate::notes::interfaces::access::{notes, ports, with_notes, with_store};
use crate::shared::interfaces::raw::json_line;
use sidekyk_core::notes::domain::{
    as_png, given_images, prepare, ImageTarget, Mark, Note, NoteImage, NotePart,
};
use sidekyk_core::shared::error::AppError;

#[tauri::command]
/// Adds the image files dropped on a note, or on the field that writes a new one: all of them, or
/// none when one is refused.
pub(crate) async fn add_note_image_files(
    app: tauri::AppHandle,
    book: String,
    target: ImageTarget,
    paths: Vec<String>,
) -> Result<Note, AppError> {
    with_store("add_note_image_files", app, move |app, store, files| {
        let book = notes(app).book(&book)?;
        let images = given_images(&*ports(app).given, &paths)?;
        store.add_images(files, &book, target, images)
    })
    .await
}

#[tauri::command]
/// Adds an image pasted: its bytes are the request's body, so they cross as they are; the book and
/// the target are its headers.
pub(crate) async fn add_note_image(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<Note, AppError> {
    let (book, target, bytes) = pasted(&request).map_err(AppError::from)?;
    with_notes("add_note_image", app, book, move |store, files, book| {
        store.add_images(files, book, target, vec![prepare(bytes)?])
    })
    .await
}

/// A pasted image's book, target and bytes, from its request.
fn pasted(request: &tauri::ipc::Request<'_>) -> anyhow::Result<(String, ImageTarget, Vec<u8>)> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        anyhow::bail!("an image's bytes come raw");
    };
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
            .ok_or_else(|| anyhow::anyhow!("no {name} header"))
    };
    let book = header("x-book")?.to_string();
    let target = serde_json::from_str(header("x-target")?)?;
    Ok((book, target, bytes.clone()))
}

/// What marks an image, before the PNG drawn with them: the body's first line.
#[derive(Debug, serde::Deserialize)]
struct Marking {
    book: String,
    part: NotePart,
    image: String,
    marks: Vec<Mark>,
}

#[tauri::command]
/// Marks an image anew, or gives the image under its marks back when there are none. The
/// body is the marking as JSON, a line of its own (JSON escapes every line end in it), then the
/// PNG drawn with the marks, raw: none without marks.
pub(crate) async fn mark_note_image(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<Note, AppError> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else {
        return Err(anyhow::anyhow!("a marking comes raw").into());
    };
    let (marking, png) = json_line::<Marking>(body).map_err(AppError::from)?;
    let png = png.to_vec();
    let Marking {
        book,
        part,
        image,
        marks,
    } = marking;
    with_notes("mark_note_image", app, book, move |store, files, book| {
        let drawn = (!png.is_empty()).then(|| prepare(png)).transpose()?;
        store.mark_image(files, book, &part, &image, marks, drawn)
    })
    .await
}

#[tauri::command]
/// Takes an image out; its files stay for an undo (`restore_note_image`).
pub(crate) async fn remove_note_image(
    app: tauri::AppHandle,
    book: String,
    part: NotePart,
    image: String,
) -> Result<Note, AppError> {
    with_notes("remove_note_image", app, book, move |store, files, book| {
        store.remove_image(files, book, &part, &image)
    })
    .await
}

#[tauri::command]
/// Puts an image taken out back at `index` among those there by then (undo).
pub(crate) async fn restore_note_image(
    app: tauri::AppHandle,
    book: String,
    part: NotePart,
    image: NoteImage,
    index: usize,
) -> Result<Note, AppError> {
    with_notes(
        "restore_note_image",
        app,
        book,
        move |store, files, book| store.restore_image(files, book, &part, image, index),
    )
    .await
}

#[tauri::command]
/// An image of a note as PNG, by its file's name: what "Copy image" puts on the clipboard, which
/// takes PNG everywhere. Raw bytes, not a JSON array.
pub(crate) async fn note_image_png(
    app: tauri::AppHandle,
    book: String,
    file: String,
) -> Result<tauri::ipc::Response, AppError> {
    with_notes("note_image_png", app, book, move |store, files, book| {
        let (kind, bytes) = store
            .image(files, book, &file)?
            .ok_or_else(|| anyhow::anyhow!("no image {file} in this book"))?;
        Ok(tauri::ipc::Response::new(as_png(kind, bytes)?))
    })
    .await
}

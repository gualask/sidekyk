//! What the entry points share, none an entry point: `blocking` (work off the async runtime,
//! failures logged once) and `raw` (what crosses without being JSON: the URI schemes' images, a
//! body of a line of JSON then raw bytes).

pub(crate) mod blocking;
pub(crate) mod raw;

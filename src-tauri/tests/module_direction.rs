//! The modules' direction (`docs/architecture.md`, Backend): each module of the core and of the app
//! uses only the modules below it. A module spans both crates, so an app module's uses of the core
//! (`sidekyk_core::<module>`) meet the same rule as its own (`crate::<module>`). Product code only:
//! a file's tests (`#[cfg(test)]` on), `tests.rs` and `fake.rs` may compose modules.

use std::fs;
use std::path::{Path, PathBuf};

/// Each module, and the modules it may use besides itself and `shared`.
const CORE: &[(&str, &[&str])] = &[
    ("shared", &[]),
    ("project_folder", &[]),
    ("projects", &["project_folder"]),
    ("notes", &["project_folder", "projects"]),
    ("search", &["project_folder", "projects", "notes"]),
    ("settings", &[]),
];

const APP: &[(&str, &[&str])] = &[
    ("shared", &[]),
    ("project_folder", &[]),
    ("projects", &["project_folder"]),
    ("notes", &["project_folder", "projects"]),
    ("search", &["project_folder", "projects", "notes"]),
    ("settings", &[]),
    (
        "desktop",
        &["project_folder", "projects", "notes", "settings"],
    ),
    (
        "bootstrap",
        &[
            "project_folder",
            "projects",
            "notes",
            "search",
            "settings",
            "desktop",
        ],
    ),
];

#[test]
fn the_core_modules_use_only_those_below_them() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("crates/core/src");
    assert_eq!(
        uses_against(&root, CORE, &["crate::"]),
        Vec::<String>::new()
    );
}

#[test]
fn the_app_modules_use_only_those_below_them() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    assert_eq!(
        uses_against(&root, APP, &["crate::", "sidekyk_core::"]),
        Vec::<String>::new()
    );
}

/// Every use of a module against `rules`, as `file:line: module -> used`.
fn uses_against(root: &Path, rules: &[(&str, &[&str])], prefixes: &[&str]) -> Vec<String> {
    let mut found = Vec::new();
    for (module, allowed) in rules {
        for file in rust_files(&root.join(module)) {
            let text = fs::read_to_string(&file).unwrap();
            for (index, line) in product_lines(&file, &text) {
                for used in modules_named(line, prefixes) {
                    let ok = used == *module || used == "shared" || allowed.contains(&used);
                    let known = rules.iter().any(|(name, _)| *name == used);
                    if known && !ok {
                        let place = file.strip_prefix(root).unwrap().display();
                        found.push(format!("{place}:{}: {module} -> {used}", index + 1));
                    }
                }
            }
        }
    }
    found
}

/// The lines of a file's product code, numbered: none in a test or fake file, none from the line
/// a file's tests start at, none in a comment.
fn product_lines<'a>(file: &Path, text: &'a str) -> Vec<(usize, &'a str)> {
    let name = file.file_name().unwrap().to_str().unwrap();
    if name == "tests.rs" || name == "fake.rs" {
        return Vec::new();
    }
    text.lines()
        .enumerate()
        .take_while(|(_, line)| line.trim() != "#[cfg(test)]")
        .filter(|(_, line)| !line.trim_start().starts_with("//"))
        .collect()
}

/// The modules `line` names after one of `prefixes`.
fn modules_named<'a>(line: &'a str, prefixes: &[&str]) -> Vec<&'a str> {
    let mut modules = Vec::new();
    for prefix in prefixes {
        for (at, _) in line.match_indices(prefix) {
            let before = line[..at].chars().next_back();
            if before.is_some_and(|c| c.is_alphanumeric() || c == '_') {
                continue;
            }
            let rest = &line[at + prefix.len()..];
            let end = rest
                .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
                .unwrap_or(rest.len());
            modules.push(&rest[..end]);
        }
    }
    modules
}

fn rust_files(dir: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else {
        // a module that is one file
        let file = dir.with_extension("rs");
        if file.is_file() {
            files.push(file);
        }
        return files;
    };
    for entry in entries {
        let path = entry.unwrap().path();
        if path.is_dir() {
            files.extend(rust_files(&path));
        } else if path.extension().is_some_and(|ext| ext == "rs") {
            files.push(path);
        }
    }
    files
}

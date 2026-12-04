#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { filesUnder, relativePath, SOURCE_DIR } from './source-files.mjs';

const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts']);
const IGNORED_DIRS = new Set(['.git', 'dist', 'node_modules', 'target']);
const IMPORT_PATTERN = /\b(?:from\s*|import\s*\(?\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;
const LAYERS = /^(app|modules|infrastructure|shared)(?:\/|$)/;
/** The fixture runtime: loaded by dev mode alone, in a chunk only dev builds have. */
const FIXTURES = '@/infrastructure/fixtures';
const DEV_MODE_PAGE = 'src/app/DevModePage.tsx';
/** A read of a location's variant: only `shared/projects/` and the fixtures, which stand in for the backend. */
const LOCATION_VARIANT = /\.kind\s*[!=]==\s*'(?:local|wsl)'|\.distro\b/g;
const LOCATION_READERS = ['src/shared/projects/', 'src/infrastructure/fixtures/'];

/** Every source file under `src`. */
function collectSourceFiles(directory) {
    return filesUnder(directory, {
        enter: (relative) => !IGNORED_DIRS.has(path.basename(relative)),
        keep: (relative) => SOURCE_EXTENSIONS.has(path.extname(relative)),
    });
}

function sourceLayer(file) {
    const relative = relativePath(file);
    return relative.startsWith('src/') ? (relative.slice(4).match(LAYERS)?.[1] ?? null) : null;
}

/** A relative specifier as the `@/` one naming the same file, so both meet the same rules. */
function aliased(fromFile, specifier) {
    if (!specifier.startsWith('.')) return specifier;
    const target = path.relative(SOURCE_DIR, path.resolve(path.dirname(fromFile), specifier));
    if (target.startsWith('..') || path.isAbsolute(target)) return specifier;
    return `@/${target.split(path.sep).join('/')}`;
}

function importedLayer(specifier) {
    if (!specifier.startsWith('@/')) return null;
    return specifier.slice(2).match(LAYERS)?.[1] ?? null;
}

function moduleOwner(specifier) {
    if (!specifier.startsWith('@/modules/')) return null;
    return specifier.slice('@/modules/'.length).split('/')[0] ?? null;
}

/** A module's layers, inward first: one imports only those before it. */
const MODULE_LAYERS = ['domain', 'application', 'interfaces'];

/** The layer of a module's file, by its index in `MODULE_LAYERS`; -1 for a file beside them. */
function moduleLayer(specifier) {
    return MODULE_LAYERS.indexOf(specifier.slice('@/modules/'.length).split('/')[1]);
}

/** Outside a module, only its public API (`@/modules/<name>`, its `index.ts`) may be imported. */
function reachesIntoModule(fromFile, specifier) {
    const owner = moduleOwner(specifier);
    if (!owner || specifier === `@/modules/${owner}`) return false;
    return moduleOwner(`@/${relativePath(fromFile).slice('src/'.length)}`) !== owner;
}

function isFixtureImport(specifier) {
    return specifier === FIXTURES || specifier.startsWith(`${FIXTURES}/`);
}

function isFixtureImporter(file) {
    const relative = relativePath(file);
    return relative === DEV_MODE_PAGE || relative.startsWith('src/infrastructure/fixtures/');
}

/** Tests build locations of every variant; the readers are named in `LOCATION_READERS`. */
function readsLocations(relative) {
    return /\.test\.tsx?$/.test(relative) || LOCATION_READERS.some((reader) => relative.startsWith(reader));
}

function isAllowedImport(fromLayer, fromFile, specifier) {
    const targetLayer = importedLayer(specifier);
    if (!targetLayer) return true;
    if (reachesIntoModule(fromFile, specifier)) return false;
    if (isFixtureImport(specifier) && !isFixtureImporter(fromFile)) return false;

    if (fromLayer === 'shared') {
        return targetLayer === 'shared';
    }

    if (fromLayer === 'modules') {
        if (targetLayer === 'app' || targetLayer === 'infrastructure') return false;
        if (targetLayer !== 'modules') return true;

        const source = `@/${relativePath(fromFile).slice('src/'.length)}`;
        if (moduleOwner(source) !== moduleOwner(specifier)) return false;
        // within a module, layers point inward
        const from = moduleLayer(source);
        return from < 0 || moduleLayer(specifier) <= from;
    }

    if (fromLayer === 'infrastructure') {
        return targetLayer !== 'app';
    }

    return true;
}

/** The boundaries one source file crosses. */
async function violationsOf(file) {
    const violations = [];
    const relative = relativePath(file);
    const fromLayer = sourceLayer(file);
    const source = await fs.readFile(file, 'utf8');

    for (const match of source.matchAll(IMPORT_PATTERN)) {
        const specifier = match[1];
        const line = source.slice(0, match.index).split('\n').length;

        if (specifier.startsWith('@tauri-apps/') && !relative.startsWith('src/infrastructure/tauri/')) {
            violations.push(`${relative}:${line}: direct Tauri import outside infrastructure/tauri`);
        }

        if (!isAllowedImport(fromLayer, file, aliased(file, specifier))) {
            violations.push(`${relative}:${line}: ${fromLayer} cannot import ${specifier}`);
        }
    }

    if (readsLocations(relative)) return violations;
    for (const match of source.matchAll(LOCATION_VARIANT)) {
        const line = source.slice(0, match.index).split('\n').length;
        violations.push(`${relative}:${line}: a location's variant read outside shared/projects`);
    }
    return violations;
}

async function main() {
    const violations = [];

    const files = await collectSourceFiles(SOURCE_DIR);
    for (const file of files) {
        violations.push(...(await violationsOf(file)));
    }

    if (violations.length > 0) {
        console.error('Dependency boundary violations:');
        for (const violation of violations.sort()) console.error(`- ${violation}`);
        process.exitCode = 1;
        return;
    }

    console.log(`Dependency boundaries ok: ${files.length} source files checked.`);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});

import { notesPanel } from '@/modules/notes';
import { type FolderKind, filesPanel, startPanel } from '@/modules/project-folder';
import type { PanelDefinition } from '@/shared/panels/panel';

/**
 * Every panel, in the order of their shortcuts (`1`, `2`, …), which is also their order as tiles
 * at a project's panels (level 1), left to right.
 */
const PANELS: readonly PanelDefinition[] = [filesPanel, notesPanel];

/**
 * A project's panels, from what it has: those whose needs it meets, in their order. With several,
 * level 1 lays them out as tiles: the main one on the left (Files for a repository, Notes for a
 * folder without git), filling what the side column leaves; the others in that column, top to
 * bottom, each can be minimized to the top bar; the column is as wide as Files' sidebar, wider
 * while Notes is in it, and gives way first. With one (Notes, without folder), level 1 shows it
 * as full screen does and there is no level 2.
 */
export interface ProjectTiles {
    /** In the order of their shortcuts, as the palette and the row list them. */
    panels: readonly PanelDefinition[];
    main: PanelDefinition;
    /** Empty when the project has one panel. */
    side: readonly PanelDefinition[];
    /** The panels saying something on the project's row at all projects. */
    summaries: readonly PanelSummary[];
    /** The panels that open full screen (level 2), by key or from the palette: none without tiles. */
    fullScreen: readonly PanelDefinition[];
}

/** A panel's summary, by the panel's id. */
interface PanelSummary {
    id: string;
    summary: NonNullable<PanelDefinition['summary']>;
}

function summariesOf(panels: readonly PanelDefinition[]): PanelSummary[] {
    return panels.flatMap(({ id, summary }) => (summary ? [{ id, summary }] : []));
}

/** The project's tiles: `main` on the left (the first panel unless named), the others beside. */
function tilesOf(panels: readonly PanelDefinition[], main = panels[0]): ProjectTiles {
    const side = panels.filter((panel) => panel !== main);
    return {
        panels,
        main,
        side,
        summaries: summariesOf(panels),
        fullScreen: side.length > 0 ? panels : [],
    };
}

/** The panels of a project with a folder or without one (`needs`), `main` on the left. */
function tilesWith(folder: boolean, main?: PanelDefinition): ProjectTiles {
    return tilesOf(
        PANELS.filter((panel) => !panel.needs || folder),
        main,
    );
}

/** One value per kind of project, so the panels of a project keep their identity across renders. */
const TILES = {
    repository: tilesWith(true),
    // notes first, the files a tree beside, which opens a file full screen
    plain: tilesWith(true, notesPanel),
    // a folder in a stopped WSL distro: its Start panel in place of the folder's, Notes beside
    stopped: tilesOf([startPanel, notesPanel]),
    none: tilesWith(false),
};

/**
 * A project's panels, from what its folder is (`useFolderKind`): `null` without folder, `stopped`
 * while the WSL distro that holds it is.
 */
export function projectTiles(kind: FolderKind | 'stopped' | null): ProjectTiles {
    return TILES[kind ?? 'none'];
}

/** The deepest level a project zooms to: 2 when its panels are tiles, else 1. */
export function deepestLevel(tiles: ProjectTiles): 1 | 2 {
    return tiles.side.length > 0 ? 2 : 1;
}

/** The panel selected at startup. */
export const INITIAL_PANEL = PANELS[0];

/** Starts loading every panel's chunk: as the app starts, not after a render. */
export function preloadPanels() {
    for (const panel of PANELS) void panel.view.preload();
}

/**
 * The tile shown next to a panel's, before (-1) or after (1) it, if any, among a project's tiles
 * not minimized.
 */
export function tileBeside(
    tiles: ProjectTiles,
    panel: PanelDefinition,
    step: -1 | 1,
    minimized: readonly string[],
): PanelDefinition | undefined {
    const shown = [tiles.main, ...tiles.side.filter((tile) => !minimized.includes(tile.id))];
    const index = shown.indexOf(panel);
    return index < 0 ? undefined : shown[index + step];
}

/** Every panel's summary: their chunks load while the app is idle, before all projects shows. */
export const SUMMARIES = summariesOf(PANELS);

/** The panels as the shortcuts list them, with the keys that open them full screen. */
export const PANEL_KEYS = PANELS.map((panel, index) => ({
    title: panel.title,
    shortcut: String(index + 1),
}));

export function panelById(id: string): PanelDefinition | undefined {
    return PANELS.find((panel) => panel.id === id);
}

/** The panel a key opens full screen (`1`, `2`, …), if any. */
export function panelForKey(key: string): PanelDefinition | undefined {
    return /^[1-9]$/.test(key) ? PANELS[Number(key) - 1] : undefined;
}

/** The key that opens a panel, named in its tooltips; none for one that stands in (Start). */
export function panelShortcut(panel: PanelDefinition): string | null {
    const index = PANELS.indexOf(panel);
    return index < 0 ? null : String(index + 1);
}

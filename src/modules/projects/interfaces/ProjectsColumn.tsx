import { IconChevronRight, IconInbox, IconPlus } from '@tabler/icons-react';
import {
    type FocusEvent,
    type KeyboardEvent,
    lazy,
    type ReactNode,
    Suspense,
    useEffect,
    useEffectEvent,
    useRef,
    useState,
} from 'react';
import { useTranslation } from '@/shared/i18n';
import type { SummaryPart } from '@/shared/panels/panel';
import { withKeys } from '@/shared/platform/keys';
import { hasModifier } from '@/shared/platform/shortcut';
import { ProjectAvatar } from '@/shared/projects/ProjectAvatar';
import { type ProjectInfo, projectFolder } from '@/shared/projects/project-info';
import { placeName } from '@/shared/projects/project-place';
import { RemoteTag } from '@/shared/projects/RemoteTag';
import { SidebarSplitter } from '@/shared/ui/SidebarSplitter';
import { fittedWidth, useSidebarWidth } from '@/shared/ui/sidebar-width';
import { ZOOM_ATTRIBUTE, ZOOM_IN_ATTRIBUTE, ZOOM_NAMES } from '@/shared/ui/zoom-transition';
import type { FolderChoice, ProjectList } from '../domain/project.types';
import { neighbourRow } from '../domain/project-list';

/** Loaded when first asked for: the first paint does not show it. */
const NewProjectDialog = lazy(() =>
    import('./NewProjectDialog').then((module) => ({ default: module.NewProjectDialog })),
);

/** The column's width until first dragged, and the least it takes. */
const PROJECTS_WIDTH = { initial: 340, min: 320 };

/** The row selected: the accent's soft background and a bar on its left edge. */
const SELECTED =
    'bg-ui-accent-soft before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-ui-accent';

/** The keys that move the selection among the rows, with the focus on one. */
const ROW_STEPS: Record<string, 1 | -1> = { ArrowDown: 1, ArrowUp: -1, j: 1, k: -1 };

/** The row an element is in, as its `data-row` says: a project's id, '' the Inbox's. */
function rowOf(target: EventTarget | null): string | null | undefined {
    if (!(target instanceof Element)) return undefined;
    const row = target.closest('[data-row]')?.getAttribute('data-row');
    if (row === undefined || row === null) return undefined;
    return row === '' ? null : row;
}

/** The element of a row, to focus or bring into view. */
function rowElement(box: HTMLElement | null, row: string | null): HTMLElement | null {
    return box?.querySelector<HTMLElement>(`[data-row="${CSS.escape(row ?? '')}"]`) ?? null;
}

/**
 * Level 0's left column, a sidebar of its own width: the Inbox's row, fixed, then the header with
 * New project and a row per project, scrolling. A click selects a row, whose notes show beside;
 * `↑`/`↓` (`j`/`k`) move the selection with the focus on a row; `↵`, a double click or a row's `›`
 * enter it. It opens with the focus on the row selected, so `↵` goes back into it and the arrows
 * start from it. The zoom turns it into Files' sidebar.
 */
export function ProjectsColumn({
    list,
    selected,
    onSelect,
    onOpen,
    inbox,
    summary,
    asked,
    onAskedTaken,
    focusRequest,
}: {
    list: ProjectList;
    /** The row selected: a project's id, or null for the Inbox's. */
    selected: string | null;
    onSelect: (row: string | null) => void;
    /**
     * A row entered, or a project made or picked: the app shows its panel, or for a row without
     * (the Inbox, a project without folder) where a note is written in it.
     */
    onOpen: (row: string | null) => void;
    /** What the Inbox's row says of its notes. */
    inbox: ReactNode;
    /** What the project's summaries tell on its row, part by part. */
    summary: (project: ProjectInfo, part: SummaryPart) => ReactNode;
    /** A folder given on the command line to ask about: the New project dialog opens on it. */
    asked: FolderChoice | null;
    /** The dialog took `asked`. */
    onAskedTaken: () => void;
    /** Changed, the row selected takes the focus (the notes' field left with `Esc`). */
    focusRequest: number;
}) {
    const { t } = useTranslation();
    const [creating, setCreating] = useCreating(asked, onAskedTaken);
    const box = useRef<HTMLElement>(null);
    const width = useSidebarWidth('projects', PROJECTS_WIDTH);

    // the row selected takes the focus as the column shows, and when asked
    const focusSelected = useEffectEvent((_request: number) =>
        rowElement(box.current, selected)?.focus({ preventScroll: true }),
    );
    useEffect(() => focusSelected(focusRequest), [focusRequest]);
    // a row selected from elsewhere (`[`/`]`, the palette) comes into view, and takes the focus
    // from the row that had it
    useEffect(() => {
        const row = rowElement(box.current, selected);
        row?.scrollIntoView({ block: 'nearest' });
        if (rowOf(document.activeElement) !== undefined) row?.focus({ preventScroll: true });
    }, [selected]);
    // the focus coming into the column onto a row (back from the palette, `Tab`) goes to the row
    // selected: the focus on a row is always the selection's
    const onFocus = (event: FocusEvent<HTMLElement>) => {
        const row = rowOf(event.target);
        if (row === undefined || row === selected) return;
        if (event.relatedTarget instanceof Node && box.current?.contains(event.relatedTarget))
            return;
        rowElement(box.current, selected)?.focus({ preventScroll: true });
    };

    const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        const row = rowOf(event.target);
        if (row === undefined || hasModifier(event)) return;
        if (event.key === 'Enter') {
            event.preventDefault();
            onOpen(row);
            return;
        }
        const step = ROW_STEPS[event.key];
        if (!step) return;
        event.preventDefault();
        const next = neighbourRow(list, row, step, false);
        if (next === undefined) return;
        onSelect(next);
        rowElement(box.current, next)?.focus();
    };

    return (
        <>
            <section
                ref={box}
                aria-label={t('common.allProjects')}
                className="flex min-w-80 shrink flex-col bg-ui-surface"
                style={{ ...width.style, viewTransitionName: ZOOM_NAMES.side }}
                onKeyDown={onKeyDown}
                onFocus={onFocus}
            >
                <InboxRow selected={selected === null} onSelect={onSelect} onOpen={onOpen}>
                    {inbox}
                </InboxRow>
                <header className="flex h-[38px] shrink-0 items-center gap-1.5 pr-2 pl-4">
                    <h2 className="mr-auto truncate text-[11.5px] font-semibold tracking-wide text-ui-text-muted uppercase">
                        {t('projects.title')}
                    </h2>
                    <button
                        type="button"
                        className="btn-ghost-sm"
                        title={t('projects.newHint')}
                        onClick={() => setCreating({ picked: null })}
                    >
                        <IconPlus size={14} />
                        {t('projects.new')}
                    </button>
                </header>
                <div className="min-h-0 flex-1 overflow-auto pb-2">
                    {list.projects.length === 0 ? (
                        <p className="px-4 text-xs text-ui-text-muted">{t('projects.newHint')}</p>
                    ) : null}
                    {list.projects.map((project) => (
                        <ProjectRow
                            key={project.id}
                            project={project}
                            selected={project.id === selected}
                            onSelect={() => onSelect(project.id)}
                            onOpen={() => onOpen(project.id)}
                            summary={(part) => summary(project, part)}
                        />
                    ))}
                </div>
            </section>
            <SidebarSplitter width={width} box={box} fitting={fittingRows} what="projects" />
            {creating ? (
                <Suspense fallback={null}>
                    <NewProjectDialog
                        picked={creating.picked}
                        onCreated={onOpen}
                        onOpenProject={onOpen}
                        onClose={() => setCreating(null)}
                    />
                </Suspense>
            ) : null}
        </>
    );
}

/**
 * The width that shows whole what the rows cut (`data-fit`: a name, the line under it, cut there or
 * in what it holds), measured in the column; null when nothing is cut: the double click goes back
 * to the default width.
 */
function fittingRows(box: HTMLElement): number | null {
    const cut = [...box.querySelectorAll<HTMLElement>('[data-fit], [data-fit] *')].map(
        (element) => element.scrollWidth - element.clientWidth,
    );
    const missing = Math.max(0, ...cut);
    if (missing === 0) return null;
    const room = box.clientWidth;
    return fittedWidth(box, room, room + missing);
}

/**
 * The New project dialog open, on a folder already picked or none: opened on `asked` as soon as
 * one comes.
 */
function useCreating(asked: FolderChoice | null, onAskedTaken: () => void) {
    const [creating, setCreating] = useState<{ picked: FolderChoice | null } | null>(null);
    useEffect(() => {
        if (!asked) return;
        setCreating({ picked: asked });
        onAskedTaken();
    }, [asked, onAskedTaken]);
    return [creating, setCreating] as const;
}

/**
 * A row's frame: tinted under the pointer, marked when selected; a click selects it, a double
 * click enters it. Its name's button takes the focus for the row (`data-row`), its ring only from
 * the keyboard.
 */
function Row({
    selected,
    enters,
    onSelect,
    onOpen,
    children,
}: {
    selected: boolean;
    /** The row enters a project's panel: `⌘`+scroll over it presses its `›` (`zoomControlAt`). */
    enters: boolean;
    onSelect: () => void;
    onOpen: () => void;
    children: ReactNode;
}) {
    return (
        <article
            {...(enters ? { [ZOOM_ATTRIBUTE]: '' } : null)}
            className={`group relative flex items-center gap-3 py-[9px] pr-2 pl-4 ${
                selected ? SELECTED : 'hover:bg-ui-surface-hover'
            }`}
            onClick={onSelect}
            onDoubleClick={onOpen}
        >
            {children}
        </article>
    );
}

/**
 * The row's button that takes the focus for it: its name, the row's text for a screen reader. Its
 * ring waits for a key (`keys:`): the row selected takes the focus as the app opens.
 */
const ROW_BUTTON =
    'min-w-0 truncate text-left text-sm font-semibold outline-none after:absolute after:inset-0 keys:focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ui-accent';

/** The Inbox's row, fixed above the projects': its count, and what it is for. */
function InboxRow({
    selected,
    onSelect,
    onOpen,
    children,
}: {
    selected: boolean;
    onSelect: (row: null) => void;
    onOpen: (row: null) => void;
    /** Its notes' count. */
    children: ReactNode;
}) {
    const { t } = useTranslation();
    return (
        <Row
            selected={selected}
            enters={false}
            onSelect={() => onSelect(null)}
            onOpen={() => onOpen(null)}
        >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-ui-surface-raised text-ui-text-secondary">
                <IconInbox size={17} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex min-w-0 items-center gap-2">
                    <button
                        type="button"
                        data-row=""
                        aria-current={selected ? 'true' : undefined}
                        className={ROW_BUTTON}
                    >
                        {t('common.inbox')}
                    </button>
                    <span className="ml-auto shrink-0">{children}</span>
                </div>
                <p className="truncate text-xs text-ui-text-muted">{t('inbox.toSort')}</p>
            </div>
            {/* the room of a project's `›`, so the rows' ends line up */}
            <span className="w-7 shrink-0" />
        </Row>
    );
}

/**
 * A project: its avatar; its name, the machine it is on and at the line's end the week of commits
 * or its open notes; under it the branch or the folder; under that what is not committed. A
 * project with a folder has a `›` that enters it, shown under the pointer and on the row selected.
 */
function ProjectRow({
    project,
    selected,
    onSelect,
    onOpen,
    summary,
}: {
    project: ProjectInfo;
    selected: boolean;
    onSelect: () => void;
    onOpen: () => void;
    summary: (part: SummaryPart) => ReactNode;
}) {
    const i18n = useTranslation();
    const folder = projectFolder(project);
    const enters = project.folders.length > 0;
    return (
        <Row selected={selected} enters={enters} onSelect={onSelect} onOpen={onOpen}>
            <ProjectAvatar project={project} className="h-8 w-8 text-sm" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                {/* the name, cut before the machine it is on, which tells two `shop`s apart */}
                <div className="flex min-w-0 items-center gap-2">
                    <button
                        type="button"
                        data-row={project.id}
                        data-fit
                        aria-current={selected ? 'true' : undefined}
                        className={ROW_BUTTON}
                        // its overlay covers the row: the folder shows wherever the pointer rests
                        title={folder ? placeName(folder, i18n) : undefined}
                    >
                        {project.name}
                    </button>
                    <RemoteTag folder={folder} className="relative h-4 px-1.5 text-[11px]" />
                    {/* one width, so that the rows' ends line up */}
                    <div className="relative ml-auto w-24 shrink-0">{summary('end')}</div>
                </div>
                {/* empty while the summaries load, and for a project without folder */}
                <div data-fit className="flex min-w-0 empty:hidden">
                    {summary('lead')}
                </div>
                <div className="flex min-w-0 empty:hidden">{summary('uncommitted')}</div>
            </div>
            {enters ? (
                <button
                    type="button"
                    {...{ [ZOOM_IN_ATTRIBUTE]: '' }}
                    className={`btn-icon relative h-7 w-7 shrink-0 ${
                        selected
                            ? ''
                            : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                    }`}
                    title={withKeys(i18n.t('common.open'), 'Enter')}
                    aria-label={i18n.t('projects.openNamed', { name: project.name })}
                    onClick={(event) => {
                        event.stopPropagation();
                        onOpen();
                    }}
                >
                    <IconChevronRight size={16} />
                </button>
            ) : (
                <span className="w-7 shrink-0" />
            )}
        </Row>
    );
}

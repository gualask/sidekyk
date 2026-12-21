import { IconPlus } from '@tabler/icons-react';
import { useEffect, useEffectEvent, useRef, useState, type WheelEvent } from 'react';
import { useTranslation } from '@/shared/i18n';
import type { NoteActions } from '../../application/note-actions/note-actions';
import { openCounts } from '../../domain/notes';
import type { NoteList, ProjectNotes } from '../../domain/notes.types';
import { AllLists } from './AllLists';
import { CHIP, CHIP_LOOK } from './chip-style';
import { ListChip } from './ListChip';
import { NameField } from './NameField';
import { useHiddenEnds } from './use-hidden-ends';

/**
 * A project's lists as chips under the notes' header, each with its open notes counted, on one
 * row: a click opens one, a double click renames it in place, the open one's ⋯ also moves it to
 * another project or deletes it with its notes (the last list only renames). Lists past the row's
 * width scroll sideways (the wheel too), an end hiding some fades, and ⌄ lists them all; the list
 * opened comes into view. `+` last names a new list in place, which opens for its first note.
 */
export function ListChips({
    notes,
    actions,
    onOpen,
    onMove,
}: {
    notes: ProjectNotes;
    actions: NoteActions;
    /** A list was opened, or made (`write`: its field takes the focus, for its first note). */
    onOpen: (list: string, write: boolean) => void;
    /** Opens the Move dialog for a list. */
    onMove: (list: NoteList) => void;
}) {
    // 'new', or the id of the list being renamed
    const [naming, setNaming] = useState<string | null>(null);
    const counts = openCounts(notes.notes);
    const { t } = useTranslation();
    const strip = useRef<HTMLDivElement>(null);
    const row = useRef<HTMLDivElement>(null);
    const hidden = useHiddenEnds(strip, row);
    // the list opened, here or elsewhere, comes into view, clear of the fade
    const reveal = useEffectEvent((_list: string) => {
        strip.current
            ?.querySelector('[data-open]')
            ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    useEffect(() => reveal(notes.openList), [notes.openList]);
    const open = (list: string) => {
        if (list !== notes.openList) actions.openList(list);
        onOpen(list, false);
    };
    /** A list named: made, then opened for its first note. */
    const add = (name: string | null) => {
        setNaming(null);
        if (!name) return;
        void actions.addList(name).then((list) => {
            if (list) onOpen(list.id, true);
        });
    };

    return (
        <nav className="flex items-center gap-1.5 px-4 pb-1" aria-label={t('notes.lists')}>
            <div className="relative flex min-w-0">
                {/* room for a chip's focus ring, which the scrolling would cut */}
                <div
                    ref={strip}
                    className="-m-0.5 flex min-w-0 scroll-px-6 overflow-x-auto p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    onScroll={hidden.measure}
                    onWheel={scrollSideways}
                >
                    <div ref={row} className="flex w-max gap-1.5">
                        {notes.lists.map((list) =>
                            naming === list.id ? (
                                <NameField
                                    key={list.id}
                                    initial={list.name}
                                    onEnd={(name) => {
                                        setNaming(null);
                                        if (name && name !== list.name) {
                                            void actions.renameList(list.id, name);
                                        }
                                    }}
                                />
                            ) : (
                                <ListChip
                                    key={list.id}
                                    list={list}
                                    open={list.id === notes.openList}
                                    count={counts.get(list.id) ?? 0}
                                    onOpen={() => open(list.id)}
                                    onRename={() => setNaming(list.id)}
                                    onMove={() => onMove(list)}
                                    onDelete={
                                        notes.lists.length > 1
                                            ? () => void actions.deleteList(list.id)
                                            : null
                                    }
                                />
                            ),
                        )}
                    </div>
                </div>
                {hidden.before ? <Fade end="start" /> : null}
                {hidden.after ? <Fade end="end" /> : null}
            </div>
            {hidden.before || hidden.after ? (
                <AllLists notes={notes} counts={counts} onOpen={open} />
            ) : null}
            {naming === 'new' ? (
                <NameField initial="" onEnd={add} />
            ) : (
                <button
                    type="button"
                    className={`${CHIP} ${CHIP_LOOK} w-7 justify-center`}
                    title={t('notes.newList')}
                    aria-label={t('notes.newList')}
                    onClick={() => setNaming('new')}
                >
                    <IconPlus size={14} />
                </button>
            )}
        </nav>
    );
}

/** A wheel turned over the row scrolls it sideways. */
function scrollSideways(event: WheelEvent<HTMLDivElement>) {
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.currentTarget.scrollLeft += event.deltaY;
    }
}

/** An end of the row that hides chips fades into the pane, from the strip's own edge. */
function Fade({ end }: { end: 'start' | 'end' }) {
    return (
        <div
            aria-hidden
            className={`pointer-events-none absolute inset-y-0 w-6 ${
                end === 'start'
                    ? '-left-0.5 bg-[linear-gradient(to_right,var(--ui-surface),transparent)]'
                    : '-right-0.5 bg-[linear-gradient(to_left,var(--ui-surface),transparent)]'
            }`}
        />
    );
}

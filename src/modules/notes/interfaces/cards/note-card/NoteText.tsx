import { type ComponentProps, useMemo } from 'react';
import { useTranslation } from '@/shared/i18n';
import { useNoteEntities, useOpenEntity } from '../../../application/note-references';
import { entityParts, type NoteEntity, type TextRange } from '../../../domain/entities';
import { textParts } from '../../../domain/notes';
import { Tag } from './Tag';
import { CUT_ATTRIBUTE } from './use-whole-card';

/** The attribute that names an entity of the text shown, by its index. */
const ENTITY_ATTRIBUTE = 'data-entity';

/**
 * A note's text on its card: its title, after the note's `number`, and its description, two lines
 * each at most, or `whole`, where what the window cannot hold scrolls. A click opens the note, but on
 * a file or address in it, which it opens. Those are in the accent's color, underlined under the
 * pointer, each saying where it leads (`docs/features/note-references.md`).
 */
export function NoteText({
    book,
    text,
    number,
    done,
    whole,
    dragged,
    onOpen,
    ...box
}: {
    book: string;
    text: string;
    /** Null for a note without one. */
    number: number | null;
    done: boolean;
    whole: boolean;
    /** Whether its card is dragged from it too, as the pointer over it then says. */
    dragged: boolean;
    onOpen: () => void;
} & ComponentProps<'div'>) {
    const { t } = useTranslation();
    const entities = useNoteEntities(book, text);
    const open = useOpenEntity(book);
    const { title, description } = useMemo(() => textParts(text), [text]);
    const cut = whole ? 'block' : 'line-clamp-2';
    const numbered = number === null ? null : <NoteNumber number={number} />;
    return (
        <div className={whole ? 'min-h-0 overflow-y-auto overscroll-contain' : ''} {...box}>
            <button
                type="button"
                className={`block w-full text-left text-[13px]/[1.5] break-words focus-visible:outline-none ${
                    dragged ? 'cursor-grab' : ''
                }`}
                onClick={(event) => {
                    const entity = entityAt(event.target, entities);
                    if (entity) open(entity);
                    else onOpen();
                }}
            >
                {title ? (
                    <span
                        {...{ [CUT_ATTRIBUTE]: '' }}
                        className={`${cut} font-medium ${done ? 'text-ui-text-muted' : 'text-ui-text'}`}
                    >
                        {numbered}
                        <TextParts text={text} entities={entities} within={title} />
                    </span>
                ) : (
                    <span className="text-ui-text-muted">
                        {numbered}
                        {t('notes.addTitle')}
                    </span>
                )}
                {description ? (
                    <span
                        {...{ [CUT_ATTRIBUTE]: '' }}
                        className={`${cut} whitespace-pre-wrap ${done ? 'text-ui-text-muted' : 'text-ui-text-dim'}`}
                    >
                        <TextParts text={text} entities={entities} within={description} />
                    </span>
                ) : null}
            </button>
        </div>
    );
}

/** A note's number, on the first line of its title. */
function NoteNumber({ number }: { number: number }) {
    return (
        <>
            <Tag className="mr-[3px] inline-block bg-ui-text-muted/18 align-[1px] text-ui-text-dim tabular-nums">
                {number}
            </Tag>{' '}
        </>
    );
}

/** A part of the text in its own parts: plain, or an entity in the accent's color saying where it leads. */
function TextParts({
    text,
    entities,
    within,
}: {
    text: string;
    entities: readonly NoteEntity[];
    within: TextRange;
}) {
    const { t } = useTranslation();
    return (
        <>
            {entityParts(text, entities, { within }).map((part) => {
                if (part.kind === 'text') return <span key={part.start}>{part.text}</span>;
                if (part.kind !== 'entity') return null;
                return (
                    <span
                        key={part.start}
                        {...{ [ENTITY_ATTRIBUTE]: part.index }}
                        className="cursor-pointer text-ui-accent underline-offset-2 hover:underline"
                        title={
                            part.entity.kind === 'link'
                                ? t('notes.openLink', { url: part.entity.url })
                                : t('notes.openFile', { path: part.entity.path })
                        }
                    >
                        {part.text}
                    </span>
                );
            })}
        </>
    );
}

/** The entity of `entities` a click on the text shown landed on, if any. */
function entityAt(target: EventTarget, entities: readonly NoteEntity[]): NoteEntity | undefined {
    if (!(target instanceof Element)) return undefined;
    const index = target.closest(`[${ENTITY_ATTRIBUTE}]`)?.getAttribute(ENTITY_ATTRIBUTE);
    return index == null ? undefined : entities[Number(index)];
}

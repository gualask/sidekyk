import type { ComponentProps } from 'react';
import { useTranslation } from '@/shared/i18n';
import { InlineField } from '@/shared/ui/InlineField';
import { MAX_MARK_TEXT, markShape } from '../../domain/marks';
import type { Mark } from '../../domain/notes.types';
import { type MarkInk, textMeasure } from './drawing/draw-marks';

/**
 * The field writing a mark's text, over its label and as wide as its text so far: its text
 * selected, typing replaces the letter (`InlineField`).
 */
export function MarkField({
    mark,
    text,
    size,
    scale,
    ink,
    onChange,
    onEnd,
}: {
    mark: Mark;
    text: string;
    size: number;
    scale: number;
    ink: MarkInk;
    onChange: (text: string) => void;
    onEnd: ComponentProps<typeof InlineField>['onEnd'];
}) {
    const { t } = useTranslation();
    const { label } = markShape({ ...mark, text: text || ' ' }, size, textMeasure(size, ink));
    return (
        <InlineField
            initial={mark.text}
            onEnd={onEnd}
            aria-label={t('notes.markText')}
            maxLength={MAX_MARK_TEXT}
            className="absolute rounded-full bg-ui-mark px-0 text-center font-bold text-ui-mark-text outline-none ring-2 ring-ui-mark-text"
            style={{
                left: label.x * scale,
                top: label.y * scale,
                width: label.width * scale,
                height: label.height * scale,
                fontSize: size * scale,
            }}
            onChange={(event) => onChange(event.target.value)}
        />
    );
}

import { type CSSProperties, useMemo } from 'react';
import { useTranslation } from '@/shared/i18n';
import { diagramUrl } from '../../../../domain/preview/diagram';
import type { DrawnDiagram, InvalidDiagram } from '../../../../domain/project-folder.types';

/** A drawn diagram as an image; its size comes from `className` and `style`, else it is its own. */
export function DiagramImage({
    diagram,
    className,
    style,
}: {
    diagram: DrawnDiagram;
    className: string;
    style?: CSSProperties;
}) {
    const i18n = useTranslation();
    const url = useMemo(() => diagramUrl(diagram.svg), [diagram.svg]);
    return (
        <img
            src={url}
            width={diagram.width}
            height={diagram.height}
            alt={i18n.t('preview.diagram')}
            draggable={false}
            className={className}
            style={style}
        />
    );
}

/** Why a source does not read, in Mermaid's words. */
export function InvalidLine({ invalid }: { invalid: InvalidDiagram }) {
    const i18n = useTranslation();
    return (
        <p className="text-xs text-ui-danger">
            {invalid.detail === null
                ? i18n.t('preview.diagramNone')
                : i18n.t('preview.diagramInvalid', { detail: invalid.detail })}
        </p>
    );
}

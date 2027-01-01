import { Menu } from '@base-ui/react/menu';
import { useTranslation } from '@/shared/i18n';
import { MenuCheck } from '@/shared/ui/MenuSlot';
import type { NoteStatus } from '../domain/notes.types';
import { STATUS_NAMES } from '../domain/status';

/** Statuses to choose among in a menu (a card's ⋯, a sub-task's, a box), the one it has checked. */
export function StatusItems<S extends NoteStatus>({
    value,
    statuses,
    onChange,
}: {
    value: S;
    statuses: readonly S[];
    onChange: (status: S) => void;
}) {
    const { t } = useTranslation();
    return (
        <Menu.RadioGroup value={value} onValueChange={onChange}>
            {statuses.map((status) => (
                <Menu.RadioItem key={status} value={status} closeOnClick className="menu-item">
                    <MenuCheck />
                    {t(STATUS_NAMES[status])}
                </Menu.RadioItem>
            ))}
        </Menu.RadioGroup>
    );
}

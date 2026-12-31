import { Menu } from '@base-ui/react/menu';
import { IconCheck } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/** The room before a menu item's text for its check or its icon, so that every text starts in line. */
export function MenuSlot({ children }: { children?: ReactNode }) {
    return <span className="flex w-3.5 shrink-0 justify-center">{children}</span>;
}

/** The slot of an item to choose among others (`Menu.RadioItem`): checked, the one chosen. */
export function MenuCheck() {
    return (
        <MenuSlot>
            <Menu.RadioItemIndicator>
                <IconCheck size={14} />
            </Menu.RadioItemIndicator>
        </MenuSlot>
    );
}

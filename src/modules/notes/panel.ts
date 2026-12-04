import { IconNotes } from '@tabler/icons-react';
import { definePanel } from '@/shared/panels/panel';

export const notesPanel = definePanel({
    id: 'notes',
    title: 'panel.notes',
    icon: IconNotes,
    // cards need the room: a few words a line at least
    tileMinWidth: 320,
    load: () => import('./interfaces/NotesWorkspace'),
    pick: (module) => module.NotesWorkspace,
    summary: {
        load: () => import('./interfaces/NotesSummary'),
        pick: (module) => module.NotesSummary,
    },
});

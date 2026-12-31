import { type ComponentProps, type ReactNode, Suspense, useState } from 'react';
import { NewNoteBox, useForgetBooks } from '@/modules/notes';
import { useRemoveProject } from '@/modules/projects';
import { Preloaded } from '@/shared/ui/Preloaded';
import type { useProjectEntry } from '../../project-entry';
import type { PaletteContent } from '../palette-content';
import {
    BranchPicker,
    CommandPalette,
    EditProjectDialog,
    FolderPicker,
    RemoveProjectDialog,
    SettingsDialog,
    ShortcutsHelp,
} from './dialog-chunks';
import type { Dialogs } from './dialogs';

/**
 * The dialogs over the workspace, each loaded on its first show: a project's to remove or to
 * edit, the folder to enter a project on, the branch to switch a folder to, the shortcuts, the
 * settings and the command palette; a new note's box.
 */
export function ShellDialogs({
    dialogs,
    picker,
    palette,
    newNote,
}: {
    dialogs: Dialogs;
    /** The folder of a project of several asked for, while it is. */
    picker: ReturnType<typeof useProjectEntry>['picker'];
    palette: PaletteContent;
    /** Where a new card starts, and the notes on screen under its box. */
    newNote: Omit<ComponentProps<typeof NewNoteBox>, 'onClose'>;
}) {
    const { mutate: removeProject } = useRemoveProject();
    const forgetBooks = useForgetBooks();
    const { removing, editing, helpOpen, main } = dialogs;
    return (
        <>
            {removing ? (
                <Suspense fallback={null}>
                    <Preloaded
                        key={removing.id}
                        of={RemoveProjectDialog}
                        props={{
                            project: removing,
                            onRemove: () => removeProject(removing.id),
                            onClose: () => dialogs.setRemoving(null),
                        }}
                    />
                </Suspense>
            ) : null}
            {picker ? (
                <Suspense fallback={null}>
                    <Preloaded
                        key={picker.project.id}
                        of={FolderPicker}
                        props={{
                            project: picker.project,
                            onPick: picker.pick,
                            onClose: picker.close,
                        }}
                    />
                </Suspense>
            ) : null}
            {editing ? (
                <Suspense fallback={null}>
                    <Preloaded
                        key={editing.id}
                        of={EditProjectDialog}
                        props={{
                            project: editing,
                            onMerged: (into: string, from: string) => forgetBooks([into, from]),
                            onClose: () => dialogs.setEditing(null),
                        }}
                    />
                </Suspense>
            ) : null}
            {dialogs.branching ? (
                <Suspense fallback={null}>
                    <BranchPicker
                        key={dialogs.branching.id}
                        folder={dialogs.branching}
                        onClose={() => dialogs.setBranching(null)}
                    />
                </Suspense>
            ) : null}
            {helpOpen ? (
                <Suspense fallback={null}>
                    <ShortcutsHelp onClose={() => dialogs.setHelpOpen(false)} />
                </Suspense>
            ) : null}
            <OnceOpened open={main === 'settings'}>
                <Preloaded
                    of={SettingsDialog}
                    props={{
                        open: main === 'settings',
                        onClose: () => dialogs.close('settings'),
                    }}
                />
            </OnceOpened>
            {main === 'newNote' ? (
                <NewNoteBox {...newNote} onClose={() => dialogs.close('newNote')} />
            ) : null}
            <OnceOpened open={main === 'palette'}>
                <Preloaded
                    of={CommandPalette}
                    props={{
                        ...palette,
                        open: main === 'palette',
                        onClose: () => dialogs.close('palette'),
                        mode: dialogs.palette.mode,
                        onModeChange: dialogs.setPaletteMode,
                        initialText: dialogs.palette.text,
                    }}
                />
            </OnceOpened>
        </>
    );
}

/** A dialog from when it is first open: then it stays, to give the focus back as it closes. */
function OnceOpened({ open, children }: { open: boolean; children: ReactNode }) {
    const [opened, setOpened] = useState(open);
    if (open && !opened) setOpened(true);
    return opened ? <Suspense fallback={null}>{children}</Suspense> : null;
}

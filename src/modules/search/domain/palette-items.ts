import type { Highlight } from '@/shared/format/highlight-parts';
import type { ChangeMark } from '@/shared/git/change-mark';
import type { ProjectAvatar, ProjectLocation } from '@/shared/projects/project-info';

/** Something the palette opens. */
export type PaletteItem =
    | {
          kind: 'project';
          projectId: string;
          /** Its folder, under the name; its machine the row's hint when not this one. */
          folder: ProjectLocation | null;
          /** In place of the other rows' icon. */
          avatar: ProjectAvatar;
          label: string;
          highlights: Highlight[];
      }
    | {
          kind: 'file';
          path: string;
          mark: ChangeMark | null;
          label: string;
          highlights: Highlight[];
      }
    | {
          kind: 'note';
          book: string;
          id: string;
          /** The sub-task of it that was found; null for the note itself. */
          subtask: string | null;
          /** What a sub-task's row says it is in: its note's title. */
          inNote: string | null;
          /** At all projects, the book's name, which the row says too. */
          inBook: string | null;
          /** Its first line, or the part of it where the text typed is. */
          label: string;
          highlights: Highlight[];
      }
    | {
          kind: 'line';
          /** The text it was found for, to look through its file with. */
          query: string;
          path: string;
          /** The line's number in the file. */
          number: number;
          label: string;
          highlights: Highlight[];
      };

/** The list as one flat run of rows, so only the rows on screen are rendered. */
export type PaletteRow =
    | { kind: 'group'; label: string }
    | { kind: 'item'; item: PaletteItem; index: number }
    | { kind: 'more'; count: number }
    | { kind: 'file'; path: string; count: number };

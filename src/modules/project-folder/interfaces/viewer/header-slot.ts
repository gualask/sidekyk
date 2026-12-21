/**
 * The viewer's header row, over the viewer only: the file shown puts its path and actions there
 * through a portal (`FileHeader`), down from Files, which owns the row. Null until it is mounted.
 */
export type HeaderSlot = HTMLElement | null;

let idSeq = 0;

/** 16 hex digits, as the backend's `new_id` makes for projects, folders, notes and lists. */
export function newId(): string {
    idSeq += 1;
    return (Date.now() * 1000 + idSeq).toString(16).padStart(16, '0').slice(-16);
}

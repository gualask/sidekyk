import type { ReactNode } from 'react';

/** A word or a number on a card, not of its text: the fill `className` gives it sets it apart. */
export function Tag({ className, children }: { className: string; children: ReactNode }) {
    return (
        <span className={`rounded-[5px] px-1.5 text-[11px]/[17px] font-semibold ${className}`}>
            {children}
        </span>
    );
}

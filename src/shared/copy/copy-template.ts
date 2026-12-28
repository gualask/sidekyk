import { copyFields, view } from '@/shared/settings/contract.json';

/** Generated from CopyTemplate and its fields by frontend_settings_contract. */
export const DEFAULT_COPY_TEMPLATE = view.copyTemplate;

type Field = keyof typeof copyFields;
const fields = Object.keys(copyFields) as Field[];

export function isCopyTemplate(template: string): boolean {
    return fields.some((name) => template.includes(copyFields[name]));
}

/** Substitute once. Placeholder text in a copied line stays literal. */
export function fillCopyTemplate(template: string, values: Record<Field, string>): string {
    return template.replace(/\{[^{}]*\}/g, (token) => {
        const name = fields.find((field) => copyFields[field] === token);
        return name ? values[name] : token;
    });
}

# @ancrel/ui public API

## `.`

```json
{
  "types": "./dist/index.d.ts",
  "import": "./dist/index.js"
}
```

`types`

```ts
import type { ButtonHTMLAttributes } from 'react';
import type { ChangeEvent } from 'react';
import type { HTMLAttributes } from 'react';
import type { ImgHTMLAttributes } from 'react';
import type { InputHTMLAttributes } from 'react';
import * as React_2 from 'react';
import type { ReactNode } from 'react';
import type { SelectHTMLAttributes } from 'react';
import type { TdHTMLAttributes } from 'react';
import type { ThHTMLAttributes } from 'react';
export declare const Badge: React_2.ForwardRefExoticComponent<BadgeProps & React_2.RefAttributes<HTMLSpanElement>>;
export declare interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
    tone?: Tone;
    variant?: 'soft' | 'outline';
    children: ReactNode;
}
export declare const Button: React_2.ForwardRefExoticComponent<ButtonProps & React_2.RefAttributes<HTMLButtonElement>>;
export declare interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: ControlSize;
    loading?: boolean;
    loadingLabel?: string;
    leadingIcon?: ReactNode;
    trailingIcon?: ReactNode;
}
export declare const Checkbox: React_2.ForwardRefExoticComponent<CheckboxProps & React_2.RefAttributes<HTMLInputElement>>;
export declare interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'checked' | 'defaultChecked' | 'onChange' | 'style' | 'size'> {
    checked?: boolean | 'mixed';
    defaultChecked?: boolean;
    onCheckedChange?(next: boolean, event: ChangeEvent<HTMLInputElement>): void;
    label?: ReactNode;
}
export declare type ControlSize = 'sm' | 'md';
export declare const EmptyState: React_2.ForwardRefExoticComponent<EmptyStateProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface EmptyStateProps {
    title: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    icon?: ReactNode;
}
export declare const Field: React_2.ForwardRefExoticComponent<FieldProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface FieldProps {
    label: ReactNode;
    description?: ReactNode;
    error?: ReactNode;
    required?: boolean;
    children: ReactNode;
}
export declare const IconButton: React_2.ForwardRefExoticComponent<IconButtonProps & React_2.RefAttributes<HTMLButtonElement>>;
export declare interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'children'> {
    'aria-label': string;
    icon: ReactNode;
    variant?: 'ghost' | 'secondary';
    size?: ControlSize;
    pressed?: boolean;
}
export declare const LoadingState: React_2.ForwardRefExoticComponent<LoadingStateProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface LoadingStateProps {
    label: string;
    inline?: boolean;
}
export declare const SafeImage: React_2.ForwardRefExoticComponent<SafeImageProps & React_2.RefAttributes<HTMLImageElement>>;
export declare interface SafeImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'onError' | 'style'> {
    alt: string;
    fallback?: ReactNode;
    onLoadError?(src: string): void;
}
export declare const Select: React_2.ForwardRefExoticComponent<SelectProps & React_2.RefAttributes<HTMLSelectElement>>;
export declare interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size' | 'style'> {
    size?: ControlSize;
    invalid?: boolean;
    options?: ReadonlyArray<{
        value: string;
        label: string;
        disabled?: boolean;
    }>;
    placeholder?: string;
}
export declare type Status = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export declare const StatusBadge: React_2.ForwardRefExoticComponent<StatusBadgeProps & React_2.RefAttributes<HTMLSpanElement>>;
export declare interface StatusBadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
    status: Status;
    label: string;
    icon?: ReactNode;
}
export declare const Table: React_2.ForwardRefExoticComponent<TableProps & React_2.RefAttributes<HTMLTableElement>>;
export declare const TableBody: (p: React_2.HTMLAttributes<HTMLTableSectionElement>) => React_2.JSX.Element;
export declare const TableCell: React_2.ForwardRefExoticComponent<TableCellProps & React_2.RefAttributes<HTMLTableCellElement>>;
export declare interface TableCellProps extends TdHTMLAttributes<HTMLTableCellElement> {
    numeric?: boolean;
    mono?: boolean;
}
export declare const TableHead: React_2.ForwardRefExoticComponent<TableHeadProps & React_2.RefAttributes<HTMLTableCellElement>>;
export declare const TableHeader: (p: React_2.HTMLAttributes<HTMLTableSectionElement>) => React_2.JSX.Element;
export declare interface TableHeadProps extends ThHTMLAttributes<HTMLTableCellElement> {
    numeric?: boolean;
    sort?: 'ascending' | 'descending' | 'none';
}
export declare interface TableProps extends HTMLAttributes<HTMLTableElement> {
    stickyHeader?: boolean;
    caption?: ReactNode;
}
export declare const TableRow: React_2.ForwardRefExoticComponent<TableRowProps & React_2.RefAttributes<HTMLTableRowElement>>;
export declare interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> {
    selected?: boolean;
}
export declare const TextInput: React_2.ForwardRefExoticComponent<TextInputProps & React_2.RefAttributes<HTMLInputElement>>;
export declare interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'style'> {
    size?: ControlSize;
    invalid?: boolean;
    leading?: ReactNode;
    trailing?: ReactNode;
}
export declare type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';
export {};
```

## `./styles.css`

```json
"./dist/styles.css"
```

## `./styles.unlayered.css`

```json
"./dist/styles.unlayered.css"
```

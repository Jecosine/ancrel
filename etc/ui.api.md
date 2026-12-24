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
import { JSX } from 'react/jsx-runtime';
import * as React_2 from 'react';
import type { ReactElement } from 'react';
import type { ReactNode } from 'react';
import type { RefObject } from 'react';
import type { SelectHTMLAttributes } from 'react';
import type { TdHTMLAttributes } from 'react';
import type { ThHTMLAttributes } from 'react';
export declare const ActionBar: React_2.ForwardRefExoticComponent<ActionBarProps & React_2.RefAttributes<HTMLElement>>;
export declare interface ActionBarProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
    as?: 'div' | 'footer' | 'header';
    justify?: LayoutJustify;
    wrap?: boolean;
    gap?: LayoutGap;
    padding?: LayoutPadding;
    divider?: boolean;
    children?: ReactNode;
}
export declare const Badge: React_2.ForwardRefExoticComponent<BadgeProps & React_2.RefAttributes<HTMLSpanElement>>;
export declare interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
    tone?: Tone;
    variant?: 'soft' | 'outline';
    children: ReactNode;
}
export declare const BottomSheet: React_2.ForwardRefExoticComponent<BottomSheetProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface BottomSheetProps extends DialogProps {
    detents?: readonly SheetDetent[];
    detent?: SheetDetent;
    defaultDetent?: SheetDetent;
    onDetentChange?(detent: SheetDetent): void;
    modal?: boolean;
    closeLabel?: string;
    resizeLabel?: string;
}
export declare const Button: React_2.ForwardRefExoticComponent<ButtonProps & React_2.RefAttributes<HTMLButtonElement>>;
export declare interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
    tone?: ButtonTone;
    fullWidth?: boolean;
    size?: ControlSize;
    loading?: boolean;
    loadingLabel?: string;
    leadingIcon?: ReactNode;
    trailingIcon?: ReactNode;
}
export declare type ButtonTone = 'neutral' | 'accent' | 'warning';
export declare const Checkbox: React_2.ForwardRefExoticComponent<CheckboxProps & React_2.RefAttributes<HTMLInputElement>>;
export declare interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'checked' | 'defaultChecked' | 'onChange' | 'style' | 'size'> {
    checked?: boolean | 'mixed';
    defaultChecked?: boolean;
    onCheckedChange?(next: boolean, event: ChangeEvent<HTMLInputElement>): void;
    label?: ReactNode;
    shape?: 'square' | 'circle';
}
export declare const ChipBar: React_2.ForwardRefExoticComponent<ChipBarProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface ChipBarProps {
    'aria-label': string;
    children: ReactNode;
    className?: string;
}
export declare const ChoiceGroup: ChoiceGroupComponent;
declare interface ChoiceGroupBaseProps<T extends string> extends Omit<HTMLAttributes<HTMLDivElement>, 'defaultValue' | 'onChange' | 'children' | 'role'> {
    options: readonly ChoiceOption<T>[];
    columns?: 2 | 3 | 4 | 'auto';
}
declare type ChoiceGroupComponent = {
    <T extends string = string>(props: ChoiceGroupProps<T> & React_2.RefAttributes<HTMLDivElement>): React_2.ReactElement | null;
    displayName?: string;
};
export declare interface ChoiceGroupMultipleProps<T extends string = string> extends ChoiceGroupBaseProps<T> {
    type: 'multiple';
    value?: readonly T[];
    defaultValue?: readonly T[];
    onValueChange?(value: T[]): void;
}
export declare type ChoiceGroupProps<T extends string = string> = ChoiceGroupSingleProps<T> | ChoiceGroupMultipleProps<T>;
export declare interface ChoiceGroupSingleProps<T extends string = string> extends ChoiceGroupBaseProps<T> {
    type?: 'single';
    value?: T;
    defaultValue?: T;
    onValueChange?(value: T): void;
}
export declare interface ChoiceOption<T extends string = string> {
    value: T;
    label: ReactNode;
    description?: ReactNode;
    leading?: ReactNode;
    disabled?: boolean;
}
export declare interface ClipboardOptions {
    onCopyError?(error: unknown): void;
    resetMs?: number;
}
export declare const CodeBlock: React_2.ForwardRefExoticComponent<CodeBlockProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface CodeBlockProps extends ClipboardOptions {
    code: string;
    filename?: string;
    language?: string;
    tone?: 'surface' | 'contrast';
    actions?: React_2.ReactNode;
    copyLabel?: string;
    copiedLabel?: string;
    errorLabel?: string;
    children?: React_2.ReactNode;
}
export declare const CollapsibleSplit: React_2.ForwardRefExoticComponent<CollapsibleSplitProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface CollapsibleSplitHeaderRenderProps {
    pane: SplitPane;
    collapsed: boolean;
    toggle(): void;
    controlsId: string;
    titleId: string;
}
export declare interface CollapsibleSplitProps {
    label?: string;
    orientation?: SplitOrientation;
    panes: readonly [
        SplitPane,
        SplitPane
    ];
    sizes?: SplitSizes;
    defaultSizes?: SplitSizes;
    collapsed?: SplitCollapsed;
    defaultCollapsed?: SplitCollapsed;
    onSizeChange?(sizes: SplitSizes): void;
    onCollapsedChange?(id: SplitPaneKey, collapsed: boolean): void;
    onReset?(): void;
    renderHeader?(props: CollapsibleSplitHeaderRenderProps): ReactNode;
    collapseMode?: 'none' | 'container';
    separatorLabel?: string;
    className?: string;
}
export declare function computeCollapsibleSplitLayout(available: number, requestedFirst: number, panes: readonly [
    SplitPane,
    SplitPane
], requestedSecond?: number): Layout;
export declare type ControlSize = 'sm' | 'md';
export declare const CopyButton: React_2.ForwardRefExoticComponent<CopyButtonProps & React_2.RefAttributes<HTMLButtonElement>>;
export declare interface CopyButtonProps extends ClipboardOptions {
    text: string;
    copyLabel?: string;
    copiedLabel?: string;
    errorLabel?: string;
}
export declare const Dialog: React_2.ForwardRefExoticComponent<DialogProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface DialogProps {
    open: boolean;
    onOpenChange(open: boolean): void;
    busy?: boolean;
    title: ReactNode;
    description?: ReactNode;
    footer?: ReactNode;
    children?: ReactNode;
    className?: string;
}
export declare const Disclosure: React_2.ForwardRefExoticComponent<DisclosureProps & React_2.RefAttributes<HTMLDetailsElement>>;
export declare interface DisclosureProps {
    summary: ReactNode;
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?(open: boolean): void;
    children?: ReactNode;
    className?: string;
}
export declare interface DismissOptions {
    open: boolean;
    layerRef: RefObject<HTMLElement | null>;
    triggerRef?: RefObject<HTMLElement | null>;
    onDismiss(reason: 'escape' | 'outside'): void;
    disabled?: boolean;
}
export declare const Divider: React_2.ForwardRefExoticComponent<DividerProps & React_2.RefAttributes<HTMLHRElement>>;
export declare interface DividerProps extends Omit<HTMLAttributes<HTMLHRElement>, 'children'> {
    orientation?: 'horizontal' | 'vertical';
    decorative?: boolean;
}
export declare const Drawer: React_2.ForwardRefExoticComponent<DrawerProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface DrawerProps extends DialogProps {
    side?: 'left' | 'right' | 'bottom';
    closeLabel?: string;
}
export declare const EmptyState: React_2.ForwardRefExoticComponent<EmptyStateProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface EmptyStateProps {
    title: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    icon?: ReactNode;
}
export declare const ErrorCard: React_2.ForwardRefExoticComponent<ErrorCardProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface ErrorCardProps {
    title: ReactNode;
    detail?: ReactNode;
    code?: string;
    actions?: ReactNode;
    tone?: Tone;
    className?: string;
}
export declare const Field: React_2.ForwardRefExoticComponent<FieldProps & React_2.RefAttributes<HTMLDivElement>>;
export declare const FieldGroup: React_2.ForwardRefExoticComponent<FieldGroupProps & React_2.RefAttributes<HTMLElement>>;
export declare interface FieldGroupProps extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'title'> {
    as?: 'fieldset' | 'div';
    title?: ReactNode;
    description?: ReactNode;
    gap?: LayoutGap;
    columns?: 1 | 'form';
    children: ReactNode;
}
export declare interface FieldProps {
    label: ReactNode;
    description?: ReactNode;
    error?: ReactNode;
    required?: boolean;
    action?: ReactNode;
    children: ReactNode;
}
export declare const FocusScope: React_2.ForwardRefExoticComponent<FocusScopeProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface FocusScopeProps {
    children: ReactNode;
    trapped?: boolean;
    restoreFocus?: boolean;
    initialFocusRef?: RefObject<HTMLElement | null>;
}
export declare const Grid: React_2.ForwardRefExoticComponent<GridProps & React_2.RefAttributes<HTMLElement>>;
export declare type GridColumns = 1 | 2 | 3 | 4 | 'auto';
export declare type GridMinColumn = 'control' | 'field' | 'card';
export declare interface GridProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
    as?: 'div' | 'ul' | 'ol';
    columns?: GridColumns;
    minColumn?: GridMinColumn;
    gap?: LayoutGap;
    align?: LayoutAlign;
    padding?: LayoutPadding;
    children?: ReactNode;
}
export declare const IconButton: React_2.ForwardRefExoticComponent<IconButtonProps & React_2.RefAttributes<HTMLButtonElement>>;
export declare interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'children'> {
    'aria-label': string;
    icon: ReactNode;
    variant?: 'ghost' | 'secondary' | 'soft' | 'primary';
    tone?: 'neutral' | 'accent';
    shape?: 'rounded' | 'circle';
    size?: ControlSize;
    pressed?: boolean;
}
export declare const Inline: React_2.ForwardRefExoticComponent<InlineProps & React_2.RefAttributes<HTMLElement>>;
export declare interface InlineProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
    as?: LayoutAs;
    gap?: LayoutGap;
    align?: LayoutAlign;
    justify?: LayoutJustify;
    wrap?: boolean;
    padding?: LayoutPadding;
    children?: ReactNode;
}
export declare function LayerStack({ children }: LayerStackProps): React_2.ReactElement;
export declare interface LayerStackProps {
    children: ReactNode;
}
declare interface Layout {
    first: number;
    second: number;
    min: number;
    max: number;
}
export declare type LayoutAlign = 'start' | 'center' | 'end' | 'stretch' | 'baseline';
export declare type LayoutAs = 'div' | 'span' | 'section' | 'article' | 'aside' | 'header' | 'footer' | 'form' | 'fieldset' | 'nav' | 'ul' | 'ol' | 'li';
export declare type LayoutGap = 'none' | 'hair' | 'tight' | 'snug' | 'inset' | 'gap' | 'section';
export declare type LayoutJustify = 'start' | 'center' | 'end' | 'between';
export declare type LayoutPadding = 'none' | 'tight' | 'snug' | 'inset' | 'section';
export declare const LoadingState: React_2.ForwardRefExoticComponent<LoadingStateProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface LoadingStateProps {
    label: string;
    inline?: boolean;
}
export declare const Popover: React_2.ForwardRefExoticComponent<PopoverProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface PopoverProps {
    trigger: ReactElement;
    children: ReactNode;
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?(open: boolean): void;
    placement?: 'top' | 'bottom' | 'left' | 'right';
    'aria-label'?: string;
    className?: string;
}
export declare function Portal(props: PortalProps): React_2.ReactElement | null;
export declare interface PortalProps {
    children: ReactNode;
    container?: HTMLElement | null;
    scopeRef?: RefObject<HTMLElement | null>;
}
export declare const Progress: React_2.ForwardRefExoticComponent<ProgressProps & React_2.RefAttributes<HTMLProgressElement>>;
export declare interface ProgressProps {
    value?: number;
    max?: number;
    label: string;
    indeterminate?: boolean;
    className?: string;
}
export declare type RegionMark = {
    type: 'bbox';
    rect: RegionRect;
    draft?: boolean;
} | {
    type: 'inset-zoom';
    window: RegionRect;
} | {
    type: 'callout';
    anchor: RegionPoint;
    label: string;
} | {
    type: 'pair-link';
    from: RegionPoint;
    to: RegionPoint;
    draft?: boolean;
};
export declare function RegionOverlay({ marks, clip }: RegionOverlayProps): JSX.Element;
export declare interface RegionOverlayProps {
    marks: readonly RegionMark[];
    clip: RegionRect;
}
export declare interface RegionPoint {
    x: number;
    y: number;
}
export declare interface RegionRect extends RegionPoint {
    w: number;
    h: number;
}
export declare const SafeImage: React_2.ForwardRefExoticComponent<SafeImageProps & React_2.RefAttributes<HTMLImageElement>>;
export declare interface SafeImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'onError' | 'style'> {
    alt: string;
    fallback?: ReactNode;
    onLoadError?(src: string): void;
}
export declare const SegmentedControl: SegmentedControlComponent;
declare type SegmentedControlComponent = {
    <T extends string = string>(props: SegmentedControlProps<T> & React_2.RefAttributes<HTMLDivElement>): React_2.ReactElement | null;
    displayName?: string;
};
export declare interface SegmentedControlOption<T extends string = string> {
    value: T;
    label: ReactNode;
    icon?: ReactNode;
    disabled?: boolean;
}
export declare interface SegmentedControlProps<T extends string = string> extends Omit<HTMLAttributes<HTMLDivElement>, 'defaultValue' | 'onChange' | 'children' | 'role'> {
    options: readonly SegmentedControlOption<T>[];
    value?: T;
    defaultValue?: T;
    onValueChange?(value: T): void;
    size?: 'sm' | 'md';
    fullWidth?: boolean;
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
export declare type SheetDetent = 'peek' | 'half' | 'full';
export declare const Slider: React_2.ForwardRefExoticComponent<SliderProps & React_2.RefAttributes<HTMLInputElement>>;
export declare interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'style' | 'size'> {
    value?: number;
    defaultValue?: number;
    onValueChange?(value: number): void;
    min?: number;
    max?: number;
    step?: number;
    label?: ReactNode;
    formatValue?(value: number): string;
    valueLabel?: ReactNode;
    showValue?: boolean;
    layout?: 'stacked' | 'inline';
}
export declare const SplitButton: React_2.ForwardRefExoticComponent<SplitButtonProps & React_2.RefAttributes<HTMLButtonElement>>;
export declare interface SplitButtonItem {
    id: string;
    label: React_2.ReactNode;
    description?: React_2.ReactNode;
    icon?: React_2.ReactNode;
    disabled?: boolean;
    onSelect(): void;
}
export declare interface SplitButtonProps extends Omit<ButtonProps, 'loading'> {
    items: readonly SplitButtonItem[];
    busy?: boolean;
    menuLabel?: string;
}
export declare interface SplitCollapsed {
    first?: boolean;
    second?: boolean;
}
export declare type SplitOrientation = 'horizontal' | 'vertical';
export declare interface SplitPane {
    id: string;
    title: ReactNode;
    meta?: ReactNode;
    icon?: ReactNode;
    actions?: ReactNode;
    collapsible?: boolean;
    defaultCollapsed?: boolean;
    defaultSize?: number;
    minSize?: number;
    maxSize?: number;
    children: ReactNode;
}
export declare type SplitPaneKey = 'first' | 'second';
export declare interface SplitSizes {
    first: number;
    second: number;
}
export declare const Stack: React_2.ForwardRefExoticComponent<StackProps & React_2.RefAttributes<HTMLElement>>;
export declare interface StackProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
    as?: LayoutAs;
    gap?: LayoutGap;
    align?: Exclude<LayoutAlign, 'baseline'>;
    padding?: LayoutPadding;
    children?: ReactNode;
}
export declare type Status = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export declare const StatusBadge: React_2.ForwardRefExoticComponent<StatusBadgeProps & React_2.RefAttributes<HTMLSpanElement>>;
export declare interface StatusBadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
    status: Status;
    label: string;
    icon?: ReactNode;
}
export declare function Step({ title, step, children, aside, headingLevel, titleId }: StepProps): JSX.Element;
export declare interface StepProps {
    title: ReactNode;
    headingLevel?: 2 | 3 | 4;
    titleId?: string;
    step?: ReactNode;
    children: ReactNode;
    aside?: ReactNode;
}
export declare function Steps({ layout, children }: StepsProps): JSX.Element;
export declare interface StepsProps {
    layout?: 'stack' | 'split';
    children: ReactNode;
}
export declare const Surface: React_2.ForwardRefExoticComponent<SurfaceProps & React_2.RefAttributes<HTMLElement>>;
export declare type SurfaceBorder = 'none' | 'hairline' | 'control';
export declare interface SurfaceProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
    as?: LayoutAs;
    tone?: SurfaceTone;
    padding?: LayoutPadding;
    radius?: SurfaceRadius;
    border?: SurfaceBorder;
    children?: ReactNode;
}
export declare type SurfaceRadius = 'none' | 'sm' | 'md' | 'panel';
export declare type SurfaceTone = 'panel' | 'sunken' | 'canvas';
export declare const Tab: React_2.ForwardRefExoticComponent<TabProps & React_2.RefAttributes<HTMLButtonElement>>;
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
export declare const TabList: React_2.ForwardRefExoticComponent<TabListProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface TabListProps extends HTMLAttributes<HTMLDivElement> {
    children: ReactNode;
}
export declare const TabPanel: React_2.ForwardRefExoticComponent<TabPanelProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface TabPanelProps extends HTMLAttributes<HTMLDivElement> {
    value: string;
}
export declare interface TabProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    value: string;
}
export declare const Tabs: React_2.ForwardRefExoticComponent<TabsProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface TabsProps extends HTMLAttributes<HTMLDivElement> {
    value?: string;
    defaultValue?: string;
    onValueChange?(value: string): void;
    orientation?: 'horizontal' | 'vertical';
    variant?: 'line' | 'segmented';
}
export declare const TextInput: React_2.ForwardRefExoticComponent<TextInputProps & React_2.RefAttributes<HTMLInputElement>>;
export declare interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'style'> {
    size?: ControlSize;
    invalid?: boolean;
    leading?: ReactNode;
    trailing?: ReactNode;
}
export declare interface ToastController {
    readonly items: readonly ToastItem_2[];
    push(options: ToastOptions): string;
    dismiss(id: string): void;
}
export declare function ToastItem(props: ToastItem): React_2.ReactElement | null;
export declare type ToastItem = ToastItem_2;
declare interface ToastItem_2 extends ToastOptions {
    readonly id: string;
}
export declare interface ToastOptions {
    message: ReactNode;
    tone?: Tone;
    durationMs?: number;
}
export declare function ToastProvider({ children }: ToastProviderProps): React_2.ReactElement;
export declare interface ToastProviderProps {
    children: ReactNode;
    durationMs?: number;
}
export declare const ToastViewport: React_2.ForwardRefExoticComponent<ToastViewportProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface ToastViewportProps {
    'aria-label'?: string;
    className?: string;
}
export declare type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';
export declare const Tooltip: React_2.ForwardRefExoticComponent<TooltipProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface TooltipProps {
    children: ReactElement;
    content: ReactNode;
    delayMs?: number;
    placement?: 'top' | 'bottom' | 'left' | 'right';
}
export declare function useClipboard({ onCopyError, resetMs }?: ClipboardOptions): {
    status: "error" | "idle" | "copying" | "copied";
    copy: (text: string) => Promise<boolean>;
};
export declare function useDismiss(options: DismissOptions): void;
export declare function useToast(): ToastController;
export {};
```

## `./internal`

```json
{
  "types": "./dist/internal/index.d.ts",
  "import": "./dist/internal/index.js"
}
```

`types`

```ts
import * as React_2 from 'react';
export declare function observeViewport(element: Element, read: ReadViewport): {
    schedule: () => void;
    disconnect: () => void;
};
declare type ReadViewport = (snapshot: ViewportSnapshot) => (() => void) | undefined;
export declare function useControllableState<T>(name: string, value: T | undefined, initial: T, onChange?: (next: T) => void): readonly [
    T,
    (next: T) => void,
    React_2.Dispatch<React_2.SetStateAction<T>>
];
declare interface ViewportSnapshot {
    height: number;
    offsetTop: number;
    layoutHeight: number;
    keyboard: number;
}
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

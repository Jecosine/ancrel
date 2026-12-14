# @ancrel/workspace public API

## `.`

```json
{
  "types": "./dist/index.d.ts",
  "import": "./dist/index.js"
}
```

`types`

```ts
import type { Density } from '@ancrel/tokens';
import * as React_2 from 'react';
import type { ReactElement } from 'react';
import type { ReactNode } from 'react';
import type { Theme } from '@ancrel/tokens';
export declare const ActivityRail: React_2.ForwardRefExoticComponent<ActivityRailProps & React_2.RefAttributes<HTMLElement>>;
export declare interface ActivityRailItem {
    id: string;
    label: string;
    icon: ReactNode;
    href?: string;
    badge?: number | 'dot';
    disabled?: boolean;
}
export declare interface ActivityRailProps {
    'aria-label': string;
    items: readonly ActivityRailItem[];
    selectedId?: string | null;
    onSelect?(id: string, event: React_2.MouseEvent | React_2.KeyboardEvent): void;
    footer?: ReactNode;
    showLabels?: boolean;
    renderLink?(props: {
        href: string;
        className: string;
        children: ReactNode;
        'aria-current'?: 'page';
        tabIndex: number;
        onKeyDown: React_2.KeyboardEventHandler;
    }): ReactElement;
    formatBadgeLabel?(item: ActivityRailItem): string;
}
export declare const ChatComposer: React_2.ForwardRefExoticComponent<ResponsiveChatComposerProps & React_2.RefAttributes<HTMLTextAreaElement>> & React_2.ForwardRefExoticComponent<ChatComposerProps & React_2.RefAttributes<HTMLTextAreaElement>>;
export declare interface ChatComposerProps {
    value: string;
    onValueChange(value: string): void;
    onSend(value: string): void;
    onInterrupt?(): void;
    busy?: boolean;
    disabled?: boolean;
    compact?: boolean;
    shortcut?: SendShortcut;
    placeholder?: string;
    label: string;
    sendLabel?: string;
    interruptLabel?: string;
    leading?: ReactNode;
    trailing?: ReactNode;
    className?: string;
}
export declare function computeEffectiveWidths(input: {
    container: number;
    minCenter: number;
    left?: {
        requested: number;
        min: number;
        max: number;
    };
    right?: {
        requested: number;
        min: number;
        max: number;
    };
}): {
    left?: number;
    right?: number;
    center: number;
    leftBounds?: {
        min: number;
        max: number;
    };
    rightBounds?: {
        min: number;
        max: number;
    };
};
export declare function createLocalStorageSplitStorage(namespace?: string): SplitStorage;
export declare function createStaleSafeLoader<Query, Result>(load: (query: Query, signal: AbortSignal) => Promise<Result>, options?: {
    debounceMs?: number;
}): StaleSafeLoader<Query, Result>;
export declare function DataTable<Row>(props: DataTableProps<Row>): React_2.ReactElement | null;
export declare interface DataTableColumn<Row> {
    id: string;
    header: ReactNode;
    cell(row: Row): ReactNode;
}
export declare interface DataTableProps<Row> {
    label: string;
    columns: readonly DataTableColumn<Row>[];
    rows: readonly Row[];
    rowKey(row: Row): string;
    pagination?: PaginationState;
    totalRows?: number;
    onPaginationChange?(pagination: PaginationState): void;
    selectedKeys?: readonly string[];
    onSelectionChange?(keys: readonly string[]): void;
    emptyState?: ReactNode;
    className?: string;
}
export declare const FilterBar: React_2.ForwardRefExoticComponent<ResponsiveFilterBarProps & React_2.RefAttributes<HTMLDivElement>> & React_2.ForwardRefExoticComponent<FilterBarProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface FilterBarProps {
    value: string;
    onValueChange(value: string): void;
    label: string;
    placeholder?: string;
    filters?: ReactNode;
    actions?: ReactNode;
    className?: string;
}
export declare type NarrowLayout = 'legacy' | 'workbench' | 'studio' | 'editorial';
export declare const NavTree: React_2.ForwardRefExoticComponent<NavTreeProps & React_2.RefAttributes<HTMLElement>>;
export declare type NavTreeCountVisibility = 'collapsed' | 'always' | 'never';
export declare interface NavTreeGroupNode {
    id: string;
    label: ReactNode;
    icon?: ReactNode;
    count?: number;
    defaultOpen?: boolean;
    open?: boolean;
    children: readonly NavTreeNode[];
}
export declare interface NavTreeLeafNode {
    id: string;
    label: ReactNode;
    href?: string;
    icon?: ReactNode;
    active?: boolean;
    disabled?: boolean;
    children?: undefined;
}
export declare interface NavTreeLinkProps {
    href: string;
    className: string;
    children: ReactNode;
    'aria-current'?: 'page';
    onClick?: React_2.MouseEventHandler<HTMLAnchorElement>;
}
export declare type NavTreeNode = NavTreeLeafNode | NavTreeGroupNode;
export declare interface NavTreeProps {
    'aria-label'?: string;
    heading?: ReactNode;
    nodes: readonly NavTreeNode[];
    activeId?: string | null;
    expandedIds?: readonly string[];
    defaultExpandedIds?: readonly string[];
    onExpandedChange?(id: string, open: boolean): void;
    onSelect?(id: string, event: React_2.MouseEvent<HTMLElement>): void;
    countVisibility?: NavTreeCountVisibility;
    renderLink?(props: NavTreeLinkProps, node: NavTreeLeafNode): ReactElement;
    className?: string;
}
export declare interface PaginationState {
    pageIndex: number;
    pageSize: number;
}
export declare const ResizableSplit: React_2.ForwardRefExoticComponent<ResizableSplitProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface ResizableSplitLabels {
    leftHandle: string;
    rightHandle: string;
}
export declare interface ResizableSplitProps {
    left?: ReactNode;
    children: ReactNode;
    right?: ReactNode;
    leftConfig?: SideConfig;
    rightConfig?: SideConfig;
    minCenterWidth?: number;
    persistKey?: string;
    storage?: SplitStorage | null;
    onWidthsChange?(widths: SplitWidths): void;
    labels?: Partial<ResizableSplitLabels>;
    className?: string;
}
export declare const ResizeHandle: React_2.ForwardRefExoticComponent<ResizeHandleProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface ResizeHandleProps {
    side: 'left' | 'right';
    value: number;
    min: number;
    max: number;
    label: string;
    controls?: string;
    onResize(next: number): void;
    onCommit(next: number): void;
    onReset(): void;
}
export declare interface ResponsiveChatComposerProps extends ChatComposerProps {
    modelSelector?: ReactNode;
    aboveComposer?: ReactNode;
}
export declare interface ResponsiveFilterBarProps extends FilterBarProps {
    narrowMode?: 'wrap' | 'sheet';
    activeChips?: ReactNode;
    filterButtonLabel?: string;
}
export declare interface ResponsiveWorkspaceShellProps extends WorkspaceShellProps {
    narrowLayout?: NarrowLayout;
    inlineProperties?: ReactNode;
    companionBar?: ReactNode;
}
declare type SendShortcut = 'enter' | 'mod-enter';
export declare type ShellPane = 'main' | 'sidebar' | 'inspector';
export declare interface SideConfig {
    defaultWidth: number;
    minWidth: number;
    maxWidth: number;
}
export declare interface SplitStorage {
    read(key: string): string | null;
    write(key: string, value: string): void;
}
export declare interface SplitWidths {
    left?: number;
    right?: number;
}
export declare interface StaleSafeLoader<Query, Result> {
    load(query: Query): Promise<Result | undefined>;
    cancel(): void;
}
export declare const WorkspaceShell: React_2.ForwardRefExoticComponent<ResponsiveWorkspaceShellProps & React_2.RefAttributes<HTMLDivElement>> & React_2.ForwardRefExoticComponent<WorkspaceShellProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface WorkspaceShellProps {
    titleBar?: ReactNode;
    rail?: ReactNode;
    sidebar?: ReactNode;
    children: ReactNode;
    inspector?: ReactNode;
    statusBar?: ReactNode;
    theme?: Theme;
    density?: Density;
    split?: Pick<ResizableSplitProps, 'leftConfig' | 'rightConfig' | 'minCenterWidth' | 'persistKey' | 'storage' | 'labels' | 'onWidthsChange'>;
    narrowBreakpoint?: number;
    narrowPane?: ShellPane;
    defaultNarrowPane?: ShellPane;
    onNarrowPaneChange?(pane: ShellPane): void;
    mainAs?: 'main' | 'div';
    labels?: Partial<{
        showSidebar: string;
        showInspector: string;
        backToMain: string;
    }>;
    className?: string;
}
export {};
```

## `./diff`

```json
{
  "types": "./dist/diff/index.d.ts",
  "import": "./dist/diff/index.js"
}
```

`types`

```ts
import * as React_2 from 'react';
export declare interface ClientFileDiff {
    path: string;
    kind: 'added' | 'modified' | 'deleted';
    diff: string;
}
export declare function computeClientFileDiffs(before: Readonly<Record<string, string>>, after: Readonly<Record<string, string>>): ClientFileDiff[];
export declare function computeUnifiedDiffText(before: string, after: string, path?: string): string;
export declare interface ResponsiveUnifiedDiffBlockProps extends UnifiedDiffBlockProps {
    narrowMode?: 'plain' | 'files';
}
export declare const UnifiedDiffBlock: React_2.ForwardRefExoticComponent<ResponsiveUnifiedDiffBlockProps & React_2.RefAttributes<HTMLPreElement>> & React_2.ForwardRefExoticComponent<UnifiedDiffBlockProps & React_2.RefAttributes<HTMLPreElement>>;
export declare interface UnifiedDiffBlockProps {
    diff: string;
    label?: string;
    className?: string;
}
export declare interface UnifiedDiffLine {
    kind: 'file' | 'hunk' | 'add' | 'remove' | 'context' | 'meta';
    text: string;
}
export {};
```

## `./keyboard`

```json
{
  "types": "./dist/keyboard/index.d.ts",
  "import": "./dist/keyboard/index.js"
}
```

`types`

```ts
import type * as React_2 from 'react';
export declare function formatSendShortcutDisplay(mode: SendShortcut, opts?: {
    isMac?: boolean;
}): string;
export declare function guardImeEnter<E extends KeyEventLike>(handler: (event: E) => void): (event: E) => void;
export declare function isImeComposing(event: KeyEventLike): boolean;
export declare function isMacPlatform(nav?: {
    platform?: string;
    userAgent?: string;
    userAgentData?: {
        platform?: string;
    };
}): boolean;
export declare interface KeyEventLike {
    key: string;
    keyCode?: number;
    which?: number;
    isComposing?: boolean;
    shiftKey?: boolean;
    metaKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    nativeEvent?: {
        isComposing?: boolean;
        keyCode?: number;
    };
}
export declare type SendShortcut = 'enter' | 'mod-enter';
export declare function shouldSubmit(event: KeyEventLike, mode: SendShortcut, opts?: {
    isMac?: boolean;
}): boolean;
export declare function useImeSafeSubmit(mode: SendShortcut, onSubmit: () => void): {
    onKeyDown: React_2.KeyboardEventHandler;
    onCompositionStart: React_2.CompositionEventHandler;
    onCompositionEnd: React_2.CompositionEventHandler;
};
export {};
```

## `./markdown`

```json
{
  "types": "./dist/markdown/index.d.ts",
  "import": "./dist/markdown/index.js"
}
```

`types`

```ts
import * as React_2 from 'react';
export declare function sanitizeHref(href: string): string | null;
export declare const SimpleMarkdown: React_2.ForwardRefExoticComponent<SimpleMarkdownProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface SimpleMarkdownProps {
    source: string;
    streaming?: boolean;
    frontmatter?: 'strip' | 'ignore';
    className?: string;
}
export {};
```

## `./markdown/math`

```json
{
  "types": "./dist/markdown/math/index.d.ts",
  "import": "./dist/markdown/math/index.js"
}
```

`types`

```ts
import * as React_2 from 'react';
declare interface SimpleMarkdownProps {
    source: string;
    streaming?: boolean;
    frontmatter?: 'strip' | 'ignore';
    className?: string;
}
export declare const SimpleMarkdownWithMath: React_2.ForwardRefExoticComponent<SimpleMarkdownWithMathProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface SimpleMarkdownWithMathProps extends SimpleMarkdownProps {
    renderMath?: (latex: string, options: {
        display: boolean;
        streaming: boolean;
    }) => React_2.ReactNode;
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

## `./transcript`

```json
{
  "types": "./dist/transcript/index.d.ts",
  "import": "./dist/transcript/index.js"
}
```

`types`

```ts
import * as React_2 from 'react';
import type { ReactNode } from 'react';
export declare function createRafEventBuffer(onFlush: (events: readonly EventRecord[]) => void): RafEventBuffer;
export declare interface EventGroup {
    firstSeq: number;
    events: readonly EventRecord[];
}
export declare const EventList: React_2.ForwardRefExoticComponent<EventListProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface EventListProps {
    events: readonly EventRecord[];
    renderGroup?(group: EventGroup): ReactNode;
    initialExpandedCount?: number;
    label?: string;
    className?: string;
}
export declare interface EventRecord {
    seq: number;
    kind: string;
    runId?: string;
    itemId?: string;
    text?: string;
}
export declare function groupEvents(events: readonly EventRecord[]): EventGroup[];
export declare interface RafEventBuffer {
    push(event: EventRecord): void;
    flush(): void;
    dispose(): void;
}
export declare const Transcript: React_2.ForwardRefExoticComponent<TranscriptProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface TranscriptMessage {
    id: string;
    role: string;
    content: ReactNode;
}
export declare interface TranscriptProps {
    messages: readonly TranscriptMessage[];
    renderMessage?(message: TranscriptMessage): ReactNode;
    label?: string;
    className?: string;
}
export {};
```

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
export declare const WorkspaceShell: React_2.ForwardRefExoticComponent<WorkspaceShellProps & React_2.RefAttributes<HTMLDivElement>>;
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

## `./styles.css`

```json
"./dist/styles.css"
```

## `./styles.unlayered.css`

```json
"./dist/styles.unlayered.css"
```

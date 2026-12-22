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
import { CollapsibleSplitProps } from '@ancrel/ui';
import type { Density } from '@ancrel/tokens';
import { JSX } from 'react/jsx-runtime';
import * as React_2 from 'react';
import type { ReactElement } from 'react';
import type { ReactNode } from 'react';
import type { Ref } from 'react';
import type { Status } from '@ancrel/ui';
import type { Theme } from '@ancrel/tokens';
import { Tone } from '@ancrel/ui';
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
export declare const ChatComposer: React_2.ForwardRefExoticComponent<ChatComposerProps & React_2.RefAttributes<HTMLTextAreaElement>>;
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
    modelSelector?: ReactNode;
    aboveComposer?: ReactNode;
}
export declare interface ClientFileDiff {
    path: string;
    kind: 'added' | 'modified' | 'deleted';
    diff: string;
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
export declare const DomainBar: React_2.ForwardRefExoticComponent<DomainBarProps & React_2.RefAttributes<HTMLElement>>;
export declare interface DomainBarItem {
    id: string;
    label: React_2.ReactNode;
    href?: string;
    icon?: React_2.ReactNode;
    onSelect?(id: string, event: React_2.MouseEvent<HTMLElement>): void;
}
export declare interface DomainBarLinkProps {
    href: string;
    children: React_2.ReactNode;
    className: string;
    'aria-current'?: 'page';
    onClick: React_2.MouseEventHandler<HTMLAnchorElement>;
}
export declare interface DomainBarProps {
    brand?: React_2.ReactNode;
    meta?: React_2.ReactNode;
    items: readonly DomainBarItem[];
    activeId?: string;
    renderItemLink?(props: DomainBarLinkProps, item: DomainBarItem): React_2.ReactNode;
    search?: React_2.ReactNode;
    actions?: React_2.ReactNode;
    'aria-label'?: string;
}
export declare function ExecutionTracePanel({ label, nodes, selectedId, defaultSelectedId, onSelect, expandedIds, defaultExpandedIds, onExpandedChange, showTimeline, renderIcon, renderNodeMeta, renderStage, renderDetail, emptyState, className, }: ExecutionTracePanelProps): JSX.Element;
export declare interface ExecutionTracePanelProps {
    label: string;
    nodes: readonly WorkTraceNode[];
    selectedId?: string | null;
    defaultSelectedId?: string | null;
    onSelect?(id: string): void;
    expandedIds?: readonly string[];
    defaultExpandedIds?: readonly string[];
    onExpandedChange?(id: string, open: boolean): void;
    showTimeline?: boolean;
    renderIcon?(node: {
        kind: string;
        status: WorkStatus;
    }): ReactNode;
    renderNodeMeta?(node: WorkTraceNode): ReactNode;
    renderStage?(stage: WorkStage, node: WorkTraceNode): ReactNode;
    renderDetail?(node: WorkTraceNode): ReactNode;
    emptyState?: ReactNode;
    className?: string;
}
export declare const FilterBar: React_2.ForwardRefExoticComponent<FilterBarProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface FilterBarProps {
    value: string;
    onValueChange(value: string): void;
    label: string;
    placeholder?: string;
    filters?: ReactNode;
    actions?: ReactNode;
    className?: string;
    narrowBreakpoint?: number;
    narrowMode?: 'wrap' | 'sheet';
    activeChips?: ReactNode;
    filterButtonLabel?: string;
}
export declare function formatDuration(ms: number | undefined): string;
export declare function formatResolutionTime(at: string | number): string;
export declare function LiveStepTicker({ status, label, elapsedMs, hint, onOpenDetail, openDetailLabel, announceIntervalMs, className, }: LiveStepTickerProps): JSX.Element | null;
export declare interface LiveStepTickerProps {
    status: WorkStatus;
    label?: ReactNode;
    elapsedMs?: number;
    hint?: ReactNode;
    onOpenDetail?: () => void;
    openDetailLabel?: string;
    announceIntervalMs?: number;
    className?: string;
}
export declare interface MetadataItem {
    id: string;
    label: ReactNode;
    value: ReactNode;
    href?: string;
    tone?: Tone;
}
export declare interface MetadataLink {
    id: string;
    label: ReactNode;
    href: string;
}
export declare function MetadataStrip({ items, variant, importSnippet, links }: MetadataStripProps): JSX.Element;
export declare interface MetadataStripProps {
    items: readonly MetadataItem[];
    variant?: 'inline' | 'inspector';
    importSnippet?: string;
    links?: readonly MetadataLink[];
}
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
    revealActive?: boolean;
    expandedIds?: readonly string[];
    defaultExpandedIds?: readonly string[];
    onExpandedChange?(id: string, open: boolean): void;
    onSelect?(id: string, event: React_2.MouseEvent<HTMLElement>): void;
    countVisibility?: NavTreeCountVisibility;
    renderLink?(props: NavTreeLinkProps, node: NavTreeLeafNode): ReactElement;
    className?: string;
}
export declare function PageOutline(props: PageOutlineProps): JSX.Element | null;
export declare interface PageOutlineItem {
    id: string;
    title: React_2.ReactNode;
    level?: 2 | 3;
}
export declare interface PageOutlineProps extends ScrollSpyOptions {
    title?: React_2.ReactNode;
    activeId?: string;
    onSelectItem?(item: PageOutlineItem, event: React_2.MouseEvent<HTMLAnchorElement>): void;
    minItems?: number;
}
export declare interface PaginationState {
    pageIndex: number;
    pageSize: number;
}
export declare const PersistedCollapsibleSplit: React_2.ForwardRefExoticComponent<PersistedCollapsibleSplitProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface PersistedCollapsibleSplitProps extends CollapsibleSplitProps {
    persistKey?: string;
    storage?: SplitStorage | null;
}
export declare interface PolicyResolutionEvent {
    id: string;
    at: string | number;
    scopeId: string;
    scopePath: ReactNode;
    eventKind: string;
    summary?: ReactNode;
    outcome: string;
    outcomeLabel: ReactNode;
    outcomeTone?: Tone;
    matchedRule?: ReactNode;
    detail?: ReactNode;
}
export declare function PolicyResolutionList({ label, events, emptyState, className, }: PolicyResolutionListProps): JSX.Element;
export declare interface PolicyResolutionListProps {
    label: string;
    events: readonly PolicyResolutionEvent[];
    emptyState?: ReactNode;
    className?: string;
}
export declare interface PolicyTierOption<T extends string = string> {
    id: T;
    label: ReactNode;
    description?: ReactNode;
    icon?: ReactNode;
    tone?: Tone;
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
export declare function ScopePolicyMatrix<T extends string = string>({ label, scopeNodes, tiers, defaultPolicy, overrides, onOverrideChange, onResetOverride, expandedIds, defaultExpandedIds, onExpandedChange, variant, filter, actions, renderIcon, renderRowActions, labels: labelOverrides, emptyState, className, }: ScopePolicyMatrixProps<T>): JSX.Element;
export declare interface ScopePolicyMatrixLabels {
    scopeColumn: string;
    subscribedColumn: string;
    tierColumn: string;
    sourceColumn: string;
    actionsColumn: string;
    defaultScope: string;
    subscribe: string;
    tier: string;
    override: string;
    inherited: string;
    from: string;
    defaultSource: string;
    reset: string;
    resetToInherited: string;
    expand: string;
    collapse: string;
    empty: string;
}
export declare interface ScopePolicyMatrixProps<T extends string = string> {
    label: string;
    scopeNodes: readonly ScopePolicyNode<T>[];
    tiers: readonly PolicyTierOption<T>[];
    defaultPolicy?: {
        subscribed: boolean;
        tier: T;
    };
    overrides?: Readonly<Record<string, ScopePolicyOverride<T>>>;
    onOverrideChange?(scopeId: string, next: ScopePolicyOverride<T>): void;
    onResetOverride?(scopeId: string): void;
    expandedIds?: readonly string[];
    defaultExpandedIds?: readonly string[];
    onExpandedChange?(id: string, open: boolean): void;
    variant?: 'compact' | 'detailed';
    filter?: ReactNode;
    actions?: ReactNode;
    renderIcon?(node: ScopePolicyNode<T>): ReactNode;
    renderRowActions?(node: ScopePolicyNode<T>): ReactNode;
    labels?: Partial<ScopePolicyMatrixLabels>;
    emptyState?: ReactNode;
    className?: string;
}
export declare interface ScopePolicyNode<T extends string = string> {
    id: string;
    kind: string;
    label: ReactNode;
    meta?: ReactNode;
    status?: {
        status: Status;
        label: string;
    };
    disabled?: boolean;
    children?: readonly ScopePolicyNode<T>[];
}
export declare interface ScopePolicyOverride<T extends string = string> {
    subscribed?: boolean;
    tier?: T;
}
export declare interface ScrollSpyOptions {
    items: readonly PageOutlineItem[];
    scrollRoot?: React_2.RefObject<HTMLElement | null>;
    offset?: number;
}
declare type SendShortcut = 'enter' | 'mod-enter';
export declare type ShellLayout = 'workbench' | 'studio' | 'editorial';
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
export declare function TraceTimeline({ nodes, label, selectedId, onSelect, className, }: TraceTimelineProps): JSX.Element | null;
export declare interface TraceTimelineProps {
    nodes: readonly WorkTraceNode[];
    label?: string;
    selectedId?: string | null;
    onSelect?(id: string): void;
    className?: string;
}
export declare const UnifiedDiffBlock: React_2.ForwardRefExoticComponent<UnifiedDiffBlockProps & React_2.RefAttributes<HTMLPreElement>>;
export declare interface UnifiedDiffBlockProps {
    diff: string;
    label?: string;
    className?: string;
    plain?: boolean;
    files?: readonly ClientFileDiff[];
    narrowBreakpoint?: number;
    narrowMode?: 'plain' | 'files';
}
export declare interface UnifiedDiffLine {
    kind: 'file' | 'hunk' | 'add' | 'remove' | 'context' | 'meta';
    text: string;
}
export declare function useScrollSpy({ items, scrollRoot, offset }: ScrollSpyOptions): string | undefined;
export declare function WorkDispatchTree({ label, groups, expandedIds, defaultExpandedIds, activeId, variant, onExpandedChange, onSelect, onOpenDetail, renderIcon, emptyState, openDetailLabel, className, }: WorkDispatchTreeProps): JSX.Element;
export declare interface WorkDispatchTreeProps {
    label: string;
    groups: readonly WorkGroup[];
    expandedIds?: readonly string[];
    defaultExpandedIds?: readonly string[];
    activeId?: string | null;
    variant?: 'compact' | 'detailed';
    onExpandedChange?(id: string, open: boolean): void;
    onSelect?(id: string): void;
    onOpenDetail?(id: string): void;
    renderIcon?(node: {
        kind: string;
        status: WorkStatus;
    }): ReactNode;
    emptyState?: ReactNode;
    openDetailLabel?: string;
    className?: string;
}
export declare interface WorkGroup {
    id: string;
    label: ReactNode;
    kind?: string;
    icon?: ReactNode;
    summary?: WorkGroupSummary;
    nodes: readonly WorkTraceNode[];
}
export declare interface WorkGroupSummary {
    running?: number;
    waitingConfirm?: number;
    total?: number;
}
export declare interface WorkLiveStep {
    id: string;
    status: WorkStatus;
    label: ReactNode;
    startedAt?: number;
}
export declare const WorkspaceShell: React_2.ForwardRefExoticComponent<WorkspaceShellProps & React_2.RefAttributes<HTMLDivElement>>;
export declare interface WorkspaceShellProps {
    preset?: ShellLayout;
    domainBar?: ReactNode;
    outline?: ReactNode;
    outlineBreakpoint?: number;
    inlineProperties?: ReactNode;
    companionBar?: ReactNode;
    mainRef?: Ref<HTMLElement>;
    inspectorCollapsed?: boolean;
    defaultInspectorCollapsed?: boolean;
    onInspectorCollapsedChange?(collapsed: boolean): void;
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
        hideInspector: string;
    }>;
    className?: string;
}
export declare interface WorkStage {
    id: string;
    label: ReactNode;
    status: WorkStatus;
    startedAt?: number;
    endedAt?: number;
    durationMs?: number;
}
export declare type WorkStatus = 'queued' | 'running' | 'waiting_confirm' | 'done' | 'error' | 'cancelled';
export declare interface WorkTarget {
    id: string;
    label: ReactNode;
    value: ReactNode;
}
export declare interface WorkTraceNode {
    id: string;
    kind: string;
    title: ReactNode;
    status: WorkStatus;
    liveStep?: WorkLiveStep;
    tool?: string;
    params?: Record<string, unknown> | ReactNode;
    target?: readonly WorkTarget[];
    stages?: readonly WorkStage[];
    startedAt?: number;
    endedAt?: number;
    durationMs?: number;
    result?: ReactNode;
    error?: ReactNode;
    children?: readonly WorkTraceNode[];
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
export declare const UnifiedDiffBlock: React_2.ForwardRefExoticComponent<UnifiedDiffBlockProps & React_2.RefAttributes<HTMLPreElement>>;
export declare interface UnifiedDiffBlockProps {
    diff: string;
    label?: string;
    className?: string;
    plain?: boolean;
    files?: readonly ClientFileDiff[];
    narrowBreakpoint?: number;
    narrowMode?: 'plain' | 'files';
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

## `./model`

```json
{
  "types": "./dist/model/index.d.ts",
  "import": "./dist/model/index.js"
}
```

`types`

```ts
import { JSX } from 'react/jsx-runtime';
declare type AuthCheck = 'verified' | 'unverified' | 'not-required';
export declare type BindDraft = (access: DraftAccess) => ModelProviderTransport;
declare type Bound = {
    kind: 'acp-agent' | 'custom';
    mode: 'backend-proxy' | 'local-daemon';
    bindingId: string;
    baseUrl?: never;
    headerNames?: never;
    api?: never;
} & Managed;
declare type Capability = keyof ModelCapabilities;
export declare interface CatalogProps {
    providers: readonly ProviderConfig[];
    transport: ModelProviderTransport;
    draftVersion?: string | number;
    models?: readonly ModelDescriptor[];
}
export declare type ConnectionProbeResult = {
    status: 'idle' | 'testing';
} | FinalProbe;
declare type Direct = {
    mode: 'browser-direct';
    secretState: 'unconfigured' | 'inline-ephemeral';
    secretHint?: never;
};
export declare interface DraftAccess {
    key: SecretEdit;
    headers: ReadonlyMap<string, SecretEdit>;
}
export declare interface EndpointPreview {
    baseUrl?: string;
    correction?: string;
    discovery: string;
    inference: string;
}
export declare type FinalProbe = Metrics & ({
    status: 'ok';
    auth?: AuthCheck;
    error?: never;
} | {
    status: 'error';
    auth?: AuthCheck | 'rejected';
    error: ProbeError;
});
declare type Http = {
    baseUrl: string;
    bindingId?: never;
    headerNames?: readonly string[];
} & ({
    kind: 'openai-compatible' | 'local-openai';
    api: 'chat-completions' | 'responses';
} | {
    kind: 'anthropic' | 'gemini';
    api?: never;
}) & (Direct | ({
    mode: 'backend-proxy';
} & Managed));
export declare interface InferenceParams {
    reasoningEffort?: 'low' | 'medium' | 'high';
    temperature?: number;
    maxOutputTokens?: number;
}
export declare function InferenceParamsPopover({ value, support, onChange, label, disabled, }: InferenceParamsPopoverProps): JSX.Element;
export declare interface InferenceParamsPopoverProps {
    value?: InferenceParams;
    support: ParameterSupport;
    onChange(params: InferenceParams): void;
    label?: string;
    disabled?: boolean;
}
declare type Managed = {
    secretState: 'configured-masked';
    secretHint: string;
} | {
    secretState: 'unconfigured';
    secretHint?: never;
};
declare type Metrics = {
    latencyMs?: number;
    modelCount?: number;
    checkedAt?: string;
    scope?: 'handshake' | 'catalog' | 'inference';
};
export declare interface ModelCapabilities {
    reasoning?: boolean;
    tools?: boolean;
    vision?: boolean;
    streaming?: boolean;
    jsonOutput?: boolean;
    embedding?: boolean;
}
export declare type ModelCatalog = {
    providerId: string;
} & ({
    discovery: 'complete';
    models: readonly ModelDescriptor[];
} | {
    discovery: 'unsupported';
    models: readonly [
    ];
});
export declare interface ModelDescriptor {
    id: string;
    providerId: string;
    label: string;
    group?: string;
    capabilities: ModelCapabilities;
    contextWindow?: number;
    maxOutputTokens?: number;
    source: 'remote' | 'custom' | 'preset';
    deprecated?: boolean;
}
export declare function ModelPicker(props: ModelPickerProps): JSX.Element;
export declare interface ModelPickerProps extends CatalogProps {
    value?: ModelSelection;
    onChange(next: ModelSelection, model: ModelDescriptor): void;
    trigger?: 'pill' | 'field';
    label?: string;
    disabled?: boolean;
    requiredCapabilities?: readonly Capability[];
    pinned?: readonly ModelSelection[];
    recent?: readonly ModelSelection[];
    onPinnedChange?(next: readonly ModelSelection[]): void;
    unavailable?(model: ModelDescriptor): string | undefined;
}
export declare interface ModelProviderTransport {
    listProviders?(signal: AbortSignal): Promise<readonly ProviderConfig[]>;
    saveProvider?(config: ProviderConfig, signal: AbortSignal): Promise<ProviderConfig>;
    probeProvider(config: ProviderConfig, signal: AbortSignal, options?: {
        smoke?: ModelSelection;
    }): Promise<FinalProbe>;
    listModels(config: ProviderConfig, signal: AbortSignal): Promise<ModelCatalog>;
}
export declare function ModelRoleMatrix(props: ModelRoleMatrixProps): JSX.Element;
export declare interface ModelRoleMatrixProps extends CatalogProps {
    roles: readonly RoleSpec[];
    value: RoleBindings;
    onChange(next: RoleBindings): void;
    parameters?(model: ModelDescriptor): ParameterSupport;
    validate?(role: RoleSpec, model: ModelDescriptor, bindings: RoleBindings): string | undefined;
}
export declare interface ModelSelection {
    providerId: string;
    modelId: string;
    params?: InferenceParams;
}
export declare function normalizeProviderEndpoint(config: ProviderConfig, modelId?: string): EndpointPreview;
export declare interface ParameterSupport {
    temperature?: {
        min: number;
        max: number;
    };
    maxOutputTokens?: number;
    reasoningEffort?: readonly NonNullable<InferenceParams['reasoningEffort']>[];
}
export declare interface ProbeError {
    code: 'auth' | 'not_found' | 'malformed_url' | 'cors' | 'rate_limit' | 'timeout' | 'network' | 'protocol';
    message: string;
    hint?: string;
}
export declare type ProviderConfig = {
    id: string;
    label: string;
} & (Http | Bound);
export declare function ProviderConfigForm(props: ProviderConfigFormProps): JSX.Element;
export declare interface ProviderConfigFormProps {
    config: ProviderConfig;
    transport: ModelProviderTransport;
    bindDraft?: BindDraft;
    headerAllowlist?: readonly string[];
    onSaved?(next: ProviderConfig): void;
    onProbe?(next: FinalProbe): void;
    fixedApi?: boolean;
    kinds?: readonly ProviderKind[];
    modes?: readonly ProviderConfig['mode'][];
}
export declare function ProviderConnectionTester({ config, transport, draftVersion, disabled, smoke, onResult, onRecover, }: ProviderConnectionTesterProps): JSX.Element;
export declare interface ProviderConnectionTesterProps {
    config: ProviderConfig;
    transport: ModelProviderTransport;
    draftVersion?: number | string;
    disabled?: boolean;
    smoke?: ModelSelection;
    onResult?(result: FinalProbe): void;
    onRecover?(code: ProbeError['code']): void;
}
export declare type ProviderKind = 'openai-compatible' | 'anthropic' | 'gemini' | 'local-openai' | 'acp-agent' | 'custom';
export declare function ProviderManager({ providers, bindings, disabledIds, onEnabledChange, onRemove, onSaved, fixedProfile, allowAdd, readOnlyIds, roleLabels, ...form }: ProviderManagerProps): JSX.Element;
export declare interface ProviderManagerProps extends Omit<ProviderConfigFormProps, 'config' | 'onProbe'> {
    providers?: readonly ProviderConfig[];
    bindings?: RoleBindings;
    disabledIds?: readonly string[];
    onEnabledChange?(id: string, enabled: boolean): void;
    onRemove?(id: string): void;
    fixedProfile?: boolean;
    allowAdd?: boolean;
    readOnlyIds?: readonly string[];
    roleLabels?: Readonly<Record<string, string>>;
}
export declare type ProviderSecretState = 'unconfigured' | 'configured-masked' | 'inline-ephemeral';
export declare interface RoleBindings {
    roles: Readonly<Record<string, ModelSelection>>;
}
export declare interface RoleSpec {
    id: string;
    label: string;
    locked?: boolean;
    required?: boolean;
    requiredCapabilities?: readonly (keyof ModelCapabilities)[];
    distinctFrom?: string;
}
export declare type SecretEdit = {
    action: 'keep' | 'clear';
} | {
    action: 'replace';
    read: () => string;
};
export {};
```

## `./model/styles.css`

```json
"./dist/model/styles.css"
```

## `./model/styles.unlayered.css`

```json
"./dist/model/styles.unlayered.css"
```

## `./showcase`

```json
{
  "types": "./dist/showcase/index.d.ts",
  "import": "./dist/showcase/index.js"
}
```

`types`

```ts
import type { Density } from '@ancrel/tokens';
import { JSX } from 'react/jsx-runtime';
import * as React_2 from 'react';
import type { Theme } from '@ancrel/tokens';
export declare function ShowcaseGallery({ children }: {
    children: React_2.ReactNode;
}): JSX.Element;
export declare function ShowcaseMatrix({ children }: {
    children: React_2.ReactNode;
}): JSX.Element;
export declare function ShowcaseStage({ children, code, filename, language, view, defaultView, onViewChange, viewport, defaultViewport, onViewportChange, theme, density, showThemeControl, showDensityControl, playgroundLink, toolbarActions, storageKey, storage, }: ShowcaseStageProps): JSX.Element;
export declare interface ShowcaseStageProps {
    children: React_2.ReactNode;
    code?: string;
    filename?: string;
    language?: string;
    view?: ShowcaseView;
    defaultView?: ShowcaseView;
    onViewChange?(view: ShowcaseView): void;
    viewport?: ShowcaseViewport;
    defaultViewport?: ShowcaseViewport;
    onViewportChange?(viewport: ShowcaseViewport): void;
    theme?: Theme;
    density?: Density;
    showThemeControl?: boolean;
    showDensityControl?: boolean;
    playgroundLink?: React_2.ReactNode;
    toolbarActions?: React_2.ReactNode;
    storageKey?: string;
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
}
export declare type ShowcaseView = 'preview' | 'code';
export declare type ShowcaseViewport = 'desktop' | 'mobile';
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

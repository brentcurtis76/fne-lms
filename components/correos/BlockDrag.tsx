/**
 * Release 9, part 9b (scenarios G1 to G8): dragging the email's blocks into a new order, with dnd-kit.
 *
 *   - One sortable list per version and per side: the form's list of version A, that of version B's own content, and
 *     the editable picture (its own list, drawn inside the picture's frame so that the events of the frame's document
 *     reach it). Separate lists, so a block can never be dragged from one version into the other.
 *   - The sortable ids are the blocks' stable keys, never their places. A two-column block is one item: its sides are
 *     no drop places and nothing inside a block is sortable. Header, logo and footer are not blocks.
 *   - Only the handle starts a drag (pointer, touch or keyboard): the fields and text editors inside a block keep
 *     working, and selecting text with the mouse never starts one. Vertical only.
 *   - Every drop goes through `moveBlockTo` (one `setBlocks` on the version's one list). Dropped with the pointer away
 *     from the list, or cancelled with Escape, nothing changes.
 *   - Keyboard: Space or Enter picks the block up, the arrow keys move it, Space or Enter drops it, Escape puts it back;
 *     a screen reader hears the kind and the place in plain Spanish. After a drop the focus is on the moved block's
 *     handle.
 *
 * Nothing of dnd-kit reaches `lib/correos` (G8): it is used here, under `components/correos`, only.
 */
import React, { useMemo, useRef } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragCancelEvent,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToParentElement, restrictToVerticalAxis, restrictToWindowEdges } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import { BLOCK_KIND_WORDS, moveBlockTo, type EditorBlock } from './campaign-screens';
import { useEditingLocked } from './editing-lock';

export const DRAG_WORDS = Object.freeze({
  handle: (place: number, count: number, kind: string, of = '') => `Arrastrar el bloque ${place} de ${count}: ${kind.toLowerCase()}${of}`,
  roleDescription: 'control para mover',
  instructions:
    'Para mover este bloque, pulsa Espacio o Intro. Después usa las flechas arriba y abajo para cambiarlo de lugar. ' +
    'Pulsa Espacio o Intro para dejarlo ahí, o Escape para dejarlo donde estaba.',
  taken: (kind: string, place: number, count: number) => `Bloque ${kind} tomado. Posición ${place} de ${count}.`,
  moved: (kind: string, place: number, count: number) => `Bloque ${kind} movido a la posición ${place} de ${count}.`,
  away: (kind: string) => `Bloque ${kind} fuera de la lista. Si lo sueltas aquí, vuelve a su lugar.`,
  dropped: (kind: string, place: number, count: number) => `Bloque ${kind} soltado en la posición ${place} de ${count}.`,
  back: (kind: string, place: number, count: number) => `Bloque ${kind} soltado fuera de la lista. Volvió a la posición ${place} de ${count}.`,
  cancelled: (place: number, count: number) => `Movimiento cancelado. El bloque volvió a la posición ${place} de ${count}.`,
});

/** How far (px) the pointer must move on a handle before a drag starts: a tap or a click stays a tap or a click. */
export const DRAG_START_DISTANCE = 6;

/** How far (px) around the list's blocks the pointer may go and still drop; farther away the block returns. */
export const DROP_MARGIN = 48;

type Point = { x: number; y: number };
type Box = { top: number; left: number; bottom: number; right: number };

/** True when the point is farther than `margin` from the box that holds every one of `boxes` (no box: true). */
export function farFromAll(point: Point, boxes: Iterable<Box | null | undefined>, margin: number): boolean {
  let top = Infinity;
  let left = Infinity;
  let bottom = -Infinity;
  let right = -Infinity;
  for (const box of boxes) {
    if (!box) continue;
    top = Math.min(top, box.top);
    left = Math.min(left, box.left);
    bottom = Math.max(bottom, box.bottom);
    right = Math.max(right, box.right);
  }
  if (top === Infinity) return true;
  return point.x < left - margin || point.x > right + margin || point.y < top - margin || point.y > bottom + margin;
}

/** The kind of a block in the words a person hears (lower case). */
const kindOf = (block: EditorBlock | undefined) => (block ? (BLOCK_KIND_WORDS[block.kind] ?? block.kind).toLowerCase() : 'bloque');

/** The words a screen reader hears during a drag of this list (read from the list as it is at that moment). */
export function dragAnnouncements(read: () => EditorBlock[]): Announcements {
  const placeOf = (id: UniqueIdentifier) => read().findIndex((block) => block.key === id);
  const blockOf = (id: UniqueIdentifier) => read().find((block) => block.key === id);
  return {
    onDragStart: ({ active }) => DRAG_WORDS.taken(kindOf(blockOf(active.id)), placeOf(active.id) + 1, read().length),
    onDragOver: ({ active, over }) =>
      over ? DRAG_WORDS.moved(kindOf(blockOf(active.id)), placeOf(over.id) + 1, read().length) : DRAG_WORDS.away(kindOf(blockOf(active.id))),
    onDragEnd: ({ active, over }) =>
      over ? DRAG_WORDS.dropped(kindOf(blockOf(active.id)), placeOf(over.id) + 1, read().length) : DRAG_WORDS.back(kindOf(blockOf(active.id)), placeOf(active.id) + 1, read().length),
    onDragCancel: ({ active }) => DRAG_WORDS.cancelled(placeOf(active.id) + 1, read().length),
  };
}

/** What a drop does to the list: the dragged block to the place of the block it was dropped on, else nothing. */
export function dropBlock(blocks: EditorBlock[], activeKey: UniqueIdentifier, overKey: UniqueIdentifier | null | undefined): EditorBlock[] {
  if (overKey === null || overKey === undefined || overKey === activeKey) return blocks;
  return moveBlockTo(blocks, String(activeKey), blocks.findIndex((block) => block.key === overKey));
}

const LIST_MODIFIERS: Modifier[] = [restrictToVerticalAxis, restrictToParentElement];
const PICTURE_MODIFIERS: Modifier[] = [restrictToVerticalAxis, restrictToWindowEdges];

/** The handle that started a drag (the pressed or focused element, or the handle around it). */
function handleOf(event: Event | null): HTMLElement | null {
  const target = event?.target as Element | null | undefined;
  if (!target || typeof target.closest !== 'function') return null;
  return target.closest<HTMLElement>('[data-drag-handle]');
}

/** After a drop or a cancel the focus is on the moved block's handle (the same element, or the new one of that key). */
function focusHandleLater(handle: HTMLElement | null, key: string) {
  if (!handle) return;
  const doc = handle.ownerDocument;
  const win = doc.defaultView;
  const run = () => {
    const target = handle.isConnected ? handle : doc.querySelector<HTMLElement>(`[data-drag-handle="${key}"]`);
    if (target && doc.activeElement !== target) target.focus({ preventScroll: true });
  };
  if (win && typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(run);
  else setTimeout(run, 0);
}

export interface BlockSortListProps {
  blocks: EditorBlock[];
  setBlocks: React.Dispatch<React.SetStateAction<EditorBlock[]>>;
  /** 'list': the form's list (kept inside it); 'picture': the editable picture (kept inside its frame). */
  place: 'list' | 'picture';
  /** A drag starts (the block's key). */
  onStart?: (key: string) => void;
  /** A drag ends, dropped or cancelled; `moved` when the order changed. */
  onEnd?: (key: string, moved: boolean) => void;
  children: React.ReactNode;
}

/** One sortable list of a version's blocks: the context of dnd-kit with its sensors, words and the one way to drop. */
export function BlockSortList({ blocks, setBlocks, place, onStart, onEnd, children }: BlockSortListProps) {
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const byPointer = useRef(false);
  const handle = useRef<HTMLElement | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_START_DISTANCE } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  // With the pointer far from every block of the list, there is no place to drop on: the block goes back.
  const collisions = useMemo<CollisionDetection>(
    () => (args) => {
      if (byPointer.current && args.pointerCoordinates && farFromAll(args.pointerCoordinates, args.droppableRects.values(), DROP_MARGIN)) return [];
      return closestCenter(args);
    },
    []
  );
  const accessibility = useMemo(
    () => ({ announcements: dragAnnouncements(() => blocksRef.current), screenReaderInstructions: { draggable: DRAG_WORDS.instructions } }),
    []
  );
  const ids = useMemo(() => blocks.map((block) => block.key), [blocks]);

  const start = (event: DragStartEvent) => {
    const activator = event.activatorEvent as (Event & { key?: unknown }) | null;
    // A keyboard event has a key; a pointer event has none (checked by shape: the picture's frame is another window).
    byPointer.current = !(activator && typeof activator.key === 'string');
    handle.current = handleOf(activator);
    onStart?.(String(event.active.id));
  };
  const end = (event: DragEndEvent) => {
    const key = String(event.active.id);
    const before = blocksRef.current;
    const next = dropBlock(before, event.active.id, event.over?.id ?? null);
    if (next !== before) setBlocks((current) => dropBlock(current, event.active.id, event.over?.id ?? null));
    focusHandleLater(handle.current, key);
    handle.current = null;
    onEnd?.(key, next !== before);
  };
  const cancel = (event: DragCancelEvent) => {
    const key = String(event.active.id);
    focusHandleLater(handle.current, key);
    handle.current = null;
    onEnd?.(key, false);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisions}
      modifiers={place === 'list' ? LIST_MODIFIERS : PICTURE_MODIFIERS}
      accessibility={accessibility}
      onDragStart={start}
      onDragEnd={end}
      onDragCancel={cancel}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

/** A block's part in a sortable list: its node, its moving style and what its handle carries. */
export interface BlockDragParts {
  setNodeRef: (node: HTMLElement | null) => void;
  style: React.CSSProperties;
  isDragging: boolean;
  handle: {
    ref: (node: HTMLElement | null) => void;
    props: Record<string, unknown>;
  };
}

export function useBlockSortable(key: string): BlockDragParts {
  // Release 9, fix 2: no block can be picked up while a save is on its way (see `editing-lock.ts`).
  const locked = useEditingLocked();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: key,
    disabled: locked,
    attributes: { roleDescription: DRAG_WORDS.roleDescription },
  });
  return {
    setNodeRef,
    style: { transform: CSS.Translate.toString(transform), transition: transition ?? undefined },
    isDragging,
    handle: { ref: setActivatorNodeRef, props: { ...attributes, ...(locked ? {} : listeners ?? {}), ...(locked ? { disabled: true } : {}) } },
  };
}

/** A block of the form's list as an item of the sortable list: a box that moves while it is dragged. */
export function SortableBlock({ id, children }: { id: string; children: (drag: BlockDragParts) => React.ReactNode }) {
  const drag = useBlockSortable(id);
  return (
    <div ref={drag.setNodeRef} style={{ ...drag.style, position: 'relative', zIndex: drag.isDragging ? 10 : undefined }} data-sortable-block={id}>
      {children(drag)}
    </div>
  );
}

/** Six dots: the usual sign of "hold here to move". */
function GripIcon() {
  const dots: [number, number][] = [
    [6, 4],
    [10, 4],
    [6, 8],
    [10, 8],
    [6, 12],
    [10, 12],
  ];
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {dots.map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.5" fill="currentColor" />
      ))}
    </svg>
  );
}

/**
 * The drag handle: a button that only moves its block (pointer, touch or keyboard). `touch-action: none` is on the
 * handle only, so a finger on the rest of the card still scrolls the page.
 */
export function DragHandle({
  drag,
  blockKey,
  label,
  testId,
  className,
  style,
  extra,
}: {
  drag: BlockDragParts;
  blockKey: string;
  label: string;
  testId: string;
  className?: string;
  style?: React.CSSProperties;
  extra?: Record<string, string>;
}) {
  return (
    <button
      type="button"
      {...drag.handle.props}
      {...extra}
      ref={drag.handle.ref}
      aria-label={label}
      title={label}
      className={className}
      style={{ touchAction: 'none', cursor: drag.isDragging ? 'grabbing' : 'grab', ...style }}
      data-drag-handle={blockKey}
      data-testid={testId}
    >
      <GripIcon />
    </button>
  );
}

/**
 * SortableList — drag-to-reorder list used wherever the app used to have up/down (or left/right)
 * move arrows: Settings → Grade Levels (groups, levels, college years, section names) and
 * Settings → Clearance (reasons, requirements).
 *
 * How to move an item:
 *   - Computer: grab the ⋮⋮ handle and drag.
 *   - Phone:    press and hold the handle for a moment, then drag (scrolling elsewhere still works).
 *   - Keyboard: Tab to the handle, Space to pick up, arrow keys to move, Space to drop, Esc to cancel.
 *
 * Only the handle starts a drag, so buttons and inputs inside an item work as usual.
 * Built on @dnd-kit (touch + keyboard + screen-reader announcements).
 *
 * Props
 *   items        array to show
 *   getId        (item, index) => unique, stable string id (must not change while dragging)
 *   getLabel     (item) => text for the handle's label ("Drag Grade 1 to reorder")
 *   onReorder    (nextItems) => void   — called once, on drop, with the new order
 *   renderItem   (item, index, { handle, isDragging }) => node   — put `handle` where the grip goes
 *   layout       'vertical' (default) | 'horizontal' | 'wrap' (chips that wrap onto new lines)
 *   disabled     true hides the handles and turns dragging off (read-only views)
 *   as / itemAs  list and item elements (default 'ul' / 'li')
 *   className / itemClassName   classes for the list / each item (itemClassName may be a function of
 *                (item, index, isDragging))
 */
import {
  DndContext, closestCenter, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors,
} from '@dnd-kit/core'
import {
  SortableContext, useSortable, sortableKeyboardCoordinates,
  verticalListSortingStrategy, horizontalListSortingStrategy, rectSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { reorderByIds } from '../utils/reorder'

const STRATEGY = {
  vertical:   verticalListSortingStrategy,
  horizontal: horizontalListSortingStrategy,
  wrap:       rectSortingStrategy,
}

function DragHandle({ label, attributes, listeners, setActivatorNodeRef, small }) {
  return (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={label}
      title="Drag to reorder"
      className={`shrink-0 inline-flex items-center justify-center rounded-lg text-[var(--color-text-muted)]
        hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-subtle)] cursor-grab active:cursor-grabbing
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors
        ${small ? 'w-6 h-6 -ml-1' : 'w-8 h-8'}`}
      style={{ touchAction: 'none' }}
    >
      <GripVertical className={small ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
    </button>
  )
}

function SortableItem({ id, item, index, label, renderItem, itemAs: ItemTag, itemClassName, disabled, small }) {
  const {
    attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging,
  } = useSortable({ id, disabled })

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    position: 'relative',
    zIndex: isDragging ? 20 : undefined,
    opacity: isDragging ? 0.85 : undefined,
  }
  const handle = disabled ? null : (
    <DragHandle label={`Drag ${label} to reorder`} attributes={attributes} listeners={listeners}
      setActivatorNodeRef={setActivatorNodeRef} small={small} />
  )
  const cls = typeof itemClassName === 'function' ? itemClassName(item, index, isDragging) : (itemClassName || '')

  return (
    <ItemTag ref={setNodeRef} style={style} className={cls}>
      {renderItem(item, index, { handle, isDragging })}
    </ItemTag>
  )
}

export default function SortableList({
  items, getId, getLabel = String, onReorder, renderItem,
  layout = 'vertical', disabled = false, small = false,
  as: Tag = 'ul', itemAs = 'li', className = '', itemClassName = '',
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  // Ids must be unique; older saved data could repeat a name, so a repeat gets "#2", "#3"…
  const seen = new Map()
  const ids = (items || []).map((item, i) => {
    const base = String(getId(item, i))
    const n = (seen.get(base) || 0) + 1
    seen.set(base, n)
    return n === 1 ? base : `${base}#${n}`
  })

  const onDragEnd = ({ active, over }) => {
    const next = reorderByIds(items, ids, active?.id, over?.id)
    if (next !== items) onReorder(next)
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={STRATEGY[layout] || verticalListSortingStrategy} disabled={disabled}>
        <Tag className={className}>
          {(items || []).map((item, i) => (
            <SortableItem key={ids[i]} id={ids[i]} item={item} index={i} label={getLabel(item)}
              renderItem={renderItem} itemAs={itemAs} itemClassName={itemClassName} disabled={disabled} small={small} />
          ))}
        </Tag>
      </SortableContext>
    </DndContext>
  )
}

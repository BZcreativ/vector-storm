import type {ReactNode} from 'react';
import {ARENA_SHAPES, type ArenaShapeId, getArenaShapeMeta} from '../engine/ArenaShape';

const ICONS: Record<ArenaShapeId, ReactNode> = {
  square: <rect x="4" y="4" width="16" height="16" />,
  circle: <circle cx="12" cy="12" r="9" />,
  hexagon: <path d="M21 12 16.5 19.8h-9L3 12l4.5-7.8h9z" />,
  triangle: <path d="M12 3.5 21 20.5H3z" />,
  ellipsoid: <ellipse cx="12" cy="12" rx="10" ry="6.5" />,
  cone: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
};

interface ArenaPickerProps {
  value: ArenaShapeId;
  onChange: (shape: ArenaShapeId) => void;
}

/** Native radios, so arrow keys and screen readers work without extra code. */
export function ArenaPicker({value, onChange}: ArenaPickerProps) {
  return (
    <fieldset>
      <legend className="text-base text-storm-violet">
        Arena{' '}
        <strong className="inline-block font-semibold lowercase text-storm-paper first-letter:uppercase">
          {getArenaShapeMeta(value).name}
        </strong>
      </legend>
      <div className="mt-2 flex gap-2">
        {ARENA_SHAPES.map(({id, name}) => (
          <label
            key={id}
            title={name}
            className="flex h-12 w-12 cursor-pointer items-center justify-center border border-storm-violet/50 bg-storm-ink text-storm-paper/80 hover:border-storm-paper has-[:checked]:border-storm-lime has-[:checked]:text-storm-lime has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-[3px] has-[:focus-visible]:outline-storm-paper"
          >
            <input
              type="radio"
              name="arena"
              value={id}
              aria-label={name}
              checked={value === id}
              onChange={() => onChange(id)}
              className="sr-only"
            />
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7 fill-none stroke-current stroke-2">
              {ICONS[id]}
            </svg>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Loader2 } from 'lucide-react';

export type StageOption = {
  id: number;
  name: string;
  color: string | null;
  position: number;
};

type StageDropdownProps = {
  value: number;
  options: StageOption[];
  onChange: (stageId: number) => void;
  disabled?: boolean;
};

export function StageDropdown({ value, options, onChange, disabled = false }: StageDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedStage = options.find((option) => option.id === value);

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!selectedStage) {
    return (
      <span className="inline-flex rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
        Unassigned
      </span>
    );
  }

  return (
    <div ref={dropdownRef} className="relative inline-block">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((open) => !open)}
        className="inline-flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-2.5 text-xs font-medium transition-opacity outline-none disabled:cursor-not-allowed disabled:opacity-60"
        style={{
          backgroundColor: selectedStage.color ? `${selectedStage.color}18` : '#f3f4f6',
          color: selectedStage.color || '#4b5563',
        }}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        {disabled && <Loader2 className="h-3 w-3 animate-spin" />}

        <span>{selectedStage.name}</span>

        {!disabled && <ChevronDown className="h-3 w-3" />}
      </button>

      {isOpen && !disabled && (
        <div
          role="listbox"
          aria-label="Select stage"
          className="absolute top-full left-0 z-50 mt-1 min-w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-100 py-1 shadow-lg"
        >
          {options.map((option) => {
            const isSelected = option.id === value;

            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  if (!isSelected) onChange(option.id);
                  setIsOpen(false);
                }}
                className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-xs whitespace-nowrap text-gray-700 transition-colors hover:bg-gray-200"
              >
                <span>{option.name}</span>

                {isSelected && <Check className="h-3.5 w-3.5" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

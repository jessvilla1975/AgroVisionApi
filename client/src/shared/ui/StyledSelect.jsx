import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './StyledSelect.css';

export default function StyledSelect({
  value,
  options,
  onChange,
  disabled = false,
  ariaLabel
}) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState(null);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const listId = `styled-select-${useId().replace(/:/g, '')}`;
  const selected = options.find((option) => option.value === value);

  function placeMenu() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 220 && rect.top > spaceBelow;
    setMenuStyle({
      position: 'fixed',
      left: rect.left,
      width: rect.width,
      zIndex: 80,
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 })
    });
  }

  function toggle() {
    if (disabled) return;
    setOpen((current) => {
      const next = !current;
      if (next) placeMenu();
      return next;
    });
  }

  useEffect(() => {
    if (!open) return undefined;
    function onPointer(event) {
      const menu = document.getElementById(listId);
      if (rootRef.current?.contains(event.target) || menu?.contains(event.target)) return;
      setOpen(false);
    }
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    function onLayout() { placeMenu(); }
    document.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onLayout);
    window.addEventListener('scroll', onLayout, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onLayout);
      window.removeEventListener('scroll', onLayout, true);
    };
  }, [open, listId]);

  return (
    <div
      className={`styled-select${open ? ' open' : ''}${disabled ? ' disabled' : ''}`}
      ref={rootRef}
    >
      <button
        type="button"
        ref={buttonRef}
        className={`styled-select-trigger${selected?.className ? ` ${selected.className}` : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={toggle}
      >
        <span>{selected?.label || 'Seleccionar'}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && createPortal(
        <ul
          id={listId}
          className="styled-select-menu"
          role="listbox"
          aria-label={ariaLabel}
          style={menuStyle}
        >
          {options.map((option) => (
            <li key={option.value}>
              <button
                type="button"
                role="option"
                aria-selected={option.value === value}
                disabled={option.disabled}
                className={[option.className, option.value === value ? 'selected' : ''].filter(Boolean).join(' ')}
                onClick={() => {
                  if (option.disabled) return;
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>,
        document.body
      )}
    </div>
  );
}

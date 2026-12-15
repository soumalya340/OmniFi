import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

// A small [i] button that opens a short explanation under a section title.
// Closes on a second click, Esc, or a click anywhere else.
export default function InfoButton({ label, children }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const pop = useRef(null);
  const [alignRight, setAlignRight] = useState(false);
  // Open towards the left when the note would run past the right edge of the window.
  useLayoutEffect(() => {
    if (!open || !pop.current) return;
    const box = ref.current.getBoundingClientRect();
    setAlignRight(box.left + pop.current.offsetWidth > window.innerWidth - 12);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = event => { if (event.type === 'keydown' ? event.key === 'Escape' : !ref.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => { document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', close); };
  }, [open]);
  return <span className="t-info" ref={ref}>
    <button type="button" className="t-info-btn" aria-expanded={open} aria-controls={id} aria-label={`About ${label}`} onClick={() => setOpen(value => !value)}>[i]</button>
    {open && <span className={`t-info-pop ${alignRight ? 'is-right' : ''}`} id={id} role="note" ref={pop}>{children}</span>}
  </span>;
}

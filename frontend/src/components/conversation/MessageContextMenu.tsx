import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { SPRING_BOUNCY } from '@/lib/motion';
import type { MenuAction, ContextMenuPos } from '@/components/conversation/shared';

/* ─────────────────────────────────────────────────────────
   MessageContextMenu — right-click / long-press action menu.
   Rendered in a portal, positioned at the cursor and clamped
   to the viewport with dynamic transformOrigin and arrow-key
   navigation. Closes on outside-click, Escape, scroll/resize.
   ───────────────────────────────────────────────────────── */
export default function MessageContextMenu({
  pos,
  onClose,
  quickEmojis,
  onEmoji,
  items,
}: {
  pos: ContextMenuPos;
  onClose: () => void;
  quickEmojis: string[];
  onEmoji: (emoji: string) => void;
  items: (MenuAction | false | null | undefined)[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ left: pos.x, top: pos.y, origin: 'top left', ready: false });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const pad = 8;
    let left = pos.x;
    let top = pos.y;
    let originX = 'left';
    let originY = 'top';
    if (left + width + pad > window.innerWidth) {
      left = window.innerWidth - width - pad;
      originX = 'right';
    }
    if (top + height + pad > window.innerHeight) {
      top = Math.max(pad, pos.y - height);
      originY = 'bottom';
    }
    if (left < pad) left = pad;
    if (top < pad) top = pad;
    setCoords({ left, top, origin: `${originY} ${originX}`, ready: true });
  }, [pos]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
      if (buttons.length === 0) return;
      e.preventDefault();
      const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Home') buttons[0].focus();
      else if (e.key === 'End') buttons[buttons.length - 1].focus();
      else if (e.key === 'ArrowDown') buttons[(idx + 1) % buttons.length].focus();
      else if (e.key === 'ArrowUp') buttons[(idx - 1 + buttons.length) % buttons.length].focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onClose]);

  return createPortal(
    <>
      <div className="pointer-events-none fixed inset-0 z-80" aria-hidden />
      <motion.div
        ref={ref}
        role="menu"
        initial={{ opacity: 0, scale: 0.92, y: 6 }}
        animate={{ opacity: coords.ready ? 1 : 0, scale: coords.ready ? 1 : 0.92, y: coords.ready ? 0 : 6 }}
        exit={{ opacity: 0, scale: 0.95, y: 4, transition: { duration: 0.12, ease: 'easeIn' } }}
        transition={SPRING_BOUNCY}
        style={{ left: coords.left, top: coords.top, transformOrigin: coords.origin }}
        className="echo-glass-strong pointer-events-auto fixed z-80 w-56 overflow-hidden rounded-2xl p-1.5"
      >
        {/* Quick reactions */}
        <div className="mb-1 flex items-center justify-between gap-0.5 px-1.5 pb-1.5">
          {quickEmojis.map((em) => (
            <button
              key={em}
              type="button"
              aria-label={em}
              onClick={() => onEmoji(em)}
              className="echo-press flex h-9 w-9 items-center justify-center rounded-full text-lg transition-transform duration-150 ease-[var(--ease-spring)] hover:scale-125 hover:bg-ink-750/80"
            >
              {em}
            </button>
          ))}
        </div>
        <div className="mb-1 h-px bg-[var(--panel-border)]" />
        {/* Actions */}
        {items.map((it) =>
          it ? (
            <button
              key={it.key}
              type="button"
              role="menuitem"
              onClick={it.onClick}
              className={[
                'echo-press flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                it.danger
                  ? 'text-echo-dnd hover:bg-echo-dnd/15'
                  : 'text-ink-50 hover:bg-accent hover:text-accent-foreground',
              ].join(' ')}
            >
              <it.icon size={16} className="shrink-0" />
              <span className="truncate">{it.label}</span>
            </button>
          ) : null
        )}
      </motion.div>
    </>,
    document.body
  );
}

"use client";

import { Menu } from "bloom-menu";
import { SessionPortal } from "./SessionPortal";
import Link from "next/link";
import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import styles from "./bloom-menu.module.css";

const menuRadius = 8;

type Action = { label: string; icon?: ReactNode; trailing?: ReactNode; href?: string; run?: () => void; disabled?: boolean; danger?: boolean; divider?: boolean };
type Props = {
  button: ButtonHTMLAttributes<HTMLButtonElement>;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  actions: Action[];
  caption?: string;
  width?: number;
  align?: "start" | "end";
  children: ReactNode;
};
type Placement = ReturnType<typeof locate>;

function locate(trigger: HTMLButtonElement, desiredWidth: number, height: number, preferred: "start" | "end") {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(desiredWidth, window.innerWidth - 16);
  const above = rect.bottom - rect.height * .75 - 8;
  const below = window.innerHeight - rect.top - rect.height * .75 - 8;
  const direction = below < height && above > below ? "top" : "bottom";
  const room = { start: window.innerWidth - 8 - rect.left, end: rect.right - 8,
    center: 2 * Math.min(rect.left + rect.width / 2 - 8, window.innerWidth - rect.left - rect.width / 2 - 8) };
  const choices = [preferred, preferred === "end" ? "start" : "end", "center"] as const;
  const anchor = choices.find(side => room[side] >= width) ?? choices.reduce((a, b) => room[a] > room[b] ? a : b);
  const css = getComputedStyle(trigger);
  return { left: rect.left, top: rect.top, buttonSize: { width: rect.width, height: rect.height },
    width: Math.max(1, Math.min(width, room[anchor])), maxHeight: Math.max(44, direction === "top" ? above : below),
    direction, anchor, radius: parseFloat(css.borderRadius) || 0, color: css.color, font: css.font,
    gap: css.columnGap, border: css.border, padding: css.padding } as const;
}

// Keep idle rows as ordinary buttons. Only an active or closing menu mounts Bloom.
export default function BloomActionMenu({ button, triggerRef, actions, caption, children, width = 208, align = "end" }: Props) {
  const localTrigger = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? localTrigger;
  const layer = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [hoverReady, setHoverReady] = useState(false);
  const [closingFocus, setClosingFocus] = useState(false);
  const lastFirst = useRef(false);
  const search = useRef({ text: "", time: 0 });
  const enabled = () => Array.from(layer.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
  const height = actions.length * 44 + actions.filter(a => a.divider).length * 9 + (caption ? 32 : 0) + 8;

  function show(last = false) {
    if (!trigger.current || button.disabled || button["aria-disabled"] === true) return;
    setHoverReady(false);
    setClosingFocus(false);
    lastFirst.current = last;
    setPlacement(locate(trigger.current, width, height, align));
    setOpen(true);
  }

  function close(restore: boolean) {
    setOpen(false);
    setHoverReady(false);
    if (restore) trigger.current?.focus({ preventScroll: true });
    setClosingFocus(restore && Boolean(trigger.current?.matches(':focus-visible')));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlacement(null);
  }

  useLayoutEffect(() => {
    setExpanded(open);
  }, [open]);

  useLayoutEffect(() => {
    if (!expanded) return;
    const items = enabled();
    items[lastFirst.current ? items.length - 1 : 0]?.focus({ preventScroll: true });
  }, [expanded]);

  const mounted = placement !== null;
  useLayoutEffect(() => {
    if (!mounted) return;
    if (!open) {
      // Allow the author's reverse spring to settle before restoring the idle button.
      const timer = window.setTimeout(() => setPlacement(null), 480);
      return () => window.clearTimeout(timer);
    }
    function outside(event: Event) {
      const target = event.target;
      if (target instanceof Node && !layer.current?.contains(target) && !trigger.current?.contains(target)) close(false);
    }
    let blurTimer = 0;
    function dismissFromFrame() {
      // Iframe events stay in the child document. Focus settles after window blur.
      window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        if (document.activeElement instanceof HTMLIFrameElement) close(false);
      }, 0);
    }
    let frame = 0;
    function position() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (trigger.current) setPlacement(locate(trigger.current, width, height, align));
      });
    }
    function scroll(event: Event) {
      if (!(event.target instanceof Node && layer.current?.contains(event.target))) position();
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("click", outside, true);
    document.addEventListener("focusin", outside);
    window.addEventListener("blur", dismissFromFrame);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", scroll, true);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(blurTimer);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("click", outside, true);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("blur", dismissFromFrame);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", scroll, true);
    };
  }, [open, mounted, width, height, align, trigger]);

  function navigate(event: KeyboardEvent) {
    const items = enabled();
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement | undefined;
    switch (event.key) {
      case "Escape": close(true); break;
      case "Tab": close(true); return;
      case "ArrowDown": next = items[(index + 1) % items.length]; break;
      case "ArrowUp": next = items[(index + items.length - 1) % items.length]; break;
      case "Home": next = items[0]; break;
      case "End": next = items.at(-1); break;
      default: {
        if (event.key.length !== 1 || !event.key.trim() || event.metaKey || event.ctrlKey || event.altKey) return;
        const now = performance.now();
        const text = (now - search.current.time < 500 ? search.current.text : "") + event.key.toLowerCase();
        search.current = { text, time: now };
        next = [...items.slice(index + 1), ...items.slice(0, index + 1)].find(item => item.textContent?.trim().toLowerCase().startsWith(text));
      }
    }
    event.preventDefault();
    next?.focus({ preventScroll: true });
  }

  return <>
    <button type="button" {...button} ref={trigger} aria-haspopup="menu" aria-expanded={open}
      data-state={open ? "open" : "closed"} style={mounted ? { ...button.style, opacity: 0 } : button.style}
      onBlur={event => { setClosingFocus(false); button.onBlur?.(event); }}
      onClick={event => {
        button.onClick?.(event);
        if (!event.defaultPrevented) { if (open) close(true); else show(); }
      }}
      onKeyDown={event => {
        button.onKeyDown?.(event);
        if (!event.defaultPrevented && ["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
          event.preventDefault(); show(event.key === "ArrowUp");
        }
      }}>{children}</button>
    {placement && <SessionPortal>{createPortal(
      <div ref={layer} className={styles.layer} data-open={open} data-closing-focus={closingFocus} data-expanded={expanded} data-hover-ready={hoverReady} data-direction={placement.direction} data-anchor={placement.anchor}
        onKeyDown={navigate} style={{ left: placement.left, top: placement.top,
          "--button-width": placement.buttonSize.width + "px", "--button-height": placement.buttonSize.height + "px",
          "--menu-radius": menuRadius + "px", "--menu-width": placement.width + "px", "--menu-height-limit": placement.maxHeight + "px" } as CSSProperties}>
        <Menu.Root open={expanded} direction={placement.direction} anchor={placement.anchor} closeOnEscape={false} closeOnClickOutside={false}>
          <Menu.Container buttonSize={placement.buttonSize} menuWidth={placement.width} buttonRadius={placement.radius} menuRadius={menuRadius} className={styles.surface}>
            <div inert aria-hidden="true"><Menu.Trigger className={button.className} style={{ color: placement.color,
              font: placement.font, gap: placement.gap, padding: placement.padding, border: placement.border }}>
              {children}
            </Menu.Trigger></div>
            <div inert={!open} aria-hidden={!open}>
              <Menu.Content className={styles.items} onAnimationComplete={() => { if (open) setHoverReady(true); }}>
                {caption && <div className={styles.caption}>{caption}</div>}
                {actions.map(action => {
                  const content = <>{action.icon}{action.label}{action.trailing}</>;
                  const select = () => { if (open && !action.disabled) { close(true); action.run?.(); } };
                  return <div key={action.label}>
                    {action.divider && <div role="separator" className={styles.rule} />}
                    {action.href
                      ? <Link role="menuitem" tabIndex={-1} href={action.href} className={styles.item} onClick={select}>{content}</Link>
                      : <button role="menuitem" type="button" tabIndex={-1} disabled={action.disabled} className={styles.item}
                          data-danger={action.danger || undefined} onClick={select}>{content}</button>}
                  </div>;
                })}
              </Menu.Content>
            </div>
          </Menu.Container>
        </Menu.Root>
      </div>, document.body)}</SessionPortal>}
  </>;
}

import type { CSSProperties } from 'react';
import { Radii } from '@/constants/theme-data';
import { DROPDOWN_SHADOW_WEB } from '@/components/ui/web-style-shims';

/** Shared surface for portaled web hints; positioning belongs to the caller. */
// nw-keep(platform-css): portaled DOM hints share semantic CSS variables and the dropdown shadow.
export const TOOLTIP_SURFACE: CSSProperties = {
  boxSizing: 'border-box',
  background: 'var(--pp-tooltip-surface)',
  color: 'var(--pp-text)',
  border: '1px solid var(--pp-control-border)',
  borderRadius: Radii.control,
  boxShadow: DROPDOWN_SHADOW_WEB,
};

import type { PluginTheme } from "@amble/plugin";

/**
 * openDAW paints itself from `--color-*` custom properties that its boot code writes on :root
 * (studio-enums Colors.ts). The patched studio re-applies these with !important in a style
 * element, which beats those inline values. Canvas drawing code that reads the colour objects
 * directly (timeline regions, meters) keeps openDAW's own palette; see docs/FEASIBILITY.md.
 */
export function dawThemeVariables(theme: PluginTheme): Record<string, string> {
  const c = theme.colors;
  return {
    "--color-background": c.surface0,
    "--color-panel-background": c.surface1,
    "--color-panel-background-bright": c.surface2,
    "--color-panel-background-dark": c.surface0,
    "--color-header-background": c.surface0,
    "--color-footer-background": c.surface1,
    "--color-bright": c.foreground,
    "--color-gray": c.foreground,
    "--color-dark": c.foregroundMuted,
    "--color-shadow": c.foregroundMuted,
    "--color-black": c.border,
    "--color-blue": c.accent,
    "--color-menu-active": c.accent,
    "--color-green": c.statusSuccess,
    "--color-orange": c.statusWarning,
    "--color-red": c.statusDanger,
  };
}

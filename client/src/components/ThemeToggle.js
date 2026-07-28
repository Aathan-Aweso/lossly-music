import React from 'react';
import { SunIcon, MoonIcon, ComputerDesktopIcon } from '@heroicons/react/24/outline';
import { useTheme } from '../contexts/ThemeContext';

const ICONS = {
  light: SunIcon,
  dark: MoonIcon,
  system: ComputerDesktopIcon,
};

const LABELS = {
  light: 'Light',
  dark: 'Dark',
  system: 'System',
};

const ThemeToggle = () => {
  const { mode, cycle } = useTheme();
  const Icon = ICONS[mode];

  return (
    <button
      onClick={cycle}
      // The label announces the current mode; sighted users get the tooltip.
      aria-label={`Theme: ${LABELS[mode]}. Click to change.`}
      title={`Theme: ${LABELS[mode]}`}
      className="panel group relative flex h-9 w-9 items-center justify-center
                 rounded-xl text-muted transition hover:text-ink hover:shadow-soft
                 active:scale-95"
    >
      <Icon className="h-4 w-4 transition-transform duration-300 group-hover:rotate-12" />
    </button>
  );
};

export default ThemeToggle;

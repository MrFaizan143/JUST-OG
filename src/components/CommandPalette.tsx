import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  MonitorPlay,
  Compass,
  Gamepad2,
  Package,
  Tag,
  ReceiptText,
  TrendingUp,
  SunMoon,
  Lock,
  Settings,
  CornerDownLeft,
} from 'lucide-react';
import type { NavTab, Station } from '../domain/types';

interface CommandAction {
  id: string;
  label: string;
  hint: string;
  group: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  stations: Station[];
  isOwnerMode: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTab) => void;
  onOpenStation: (stationId: string) => void;
  onToggleTheme: () => void;
  onToggleOwnerLock: () => void;
  onOpenSettings: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  stations,
  isOwnerMode,
  onClose,
  onNavigate,
  onOpenStation,
  onToggleTheme,
  onToggleOwnerLock,
  onOpenSettings,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  const actions = useMemo<CommandAction[]>(() => {
    const navItems: CommandAction[] = [
      { id: 'nav-floor', label: 'Floor', hint: 'Stations & live timers', group: 'Navigate', icon: <MonitorPlay className="w-4 h-4" strokeWidth={1.6} />, run: () => onNavigate('floor') },
      { id: 'nav-setup', label: 'Setup', hint: 'Startup tiers & CapEx planner', group: 'Navigate', icon: <Compass className="w-4 h-4" strokeWidth={1.6} />, run: () => onNavigate('setup') },
      { id: 'nav-gear', label: 'Gear', hint: 'Assets, charging dock & swaps', group: 'Navigate', icon: <Gamepad2 className="w-4 h-4" strokeWidth={1.6} />, run: () => onNavigate('gear') },
      { id: 'nav-stock', label: 'Stock', hint: 'Tuck-shop SKUs & COGS', group: 'Navigate', icon: <Package className="w-4 h-4" strokeWidth={1.6} />, run: () => onNavigate('stock') },
      { id: 'nav-offers', label: 'Offers', hint: 'Campaigns, memberships & Udhaar', group: 'Navigate', icon: <Tag className="w-4 h-4" strokeWidth={1.6} />, run: () => onNavigate('offers') },
      { id: 'nav-ledger', label: 'Ledger', hint: 'Expenses, Audit Log & Z-Report', group: 'Navigate', icon: <ReceiptText className="w-4 h-4" strokeWidth={1.6} />, run: () => onNavigate('ledger') },
      { id: 'nav-roi', label: 'ROI', hint: 'Analytics, heatmap & margins', group: 'Navigate', icon: <TrendingUp className="w-4 h-4" strokeWidth={1.6} />, run: () => onNavigate('roi') },
    ];

    const stationItems: CommandAction[] = stations.map((st) => ({
      id: `st-${st.id}`,
      label: st.name,
      hint: `${st.kind} · ${st.status}`,
      group: 'Stations',
      icon: <MonitorPlay className="w-4 h-4" strokeWidth={1.6} />,
      run: () => {
        onNavigate('floor');
        onOpenStation(st.id);
      },
    }));

    const utilItems: CommandAction[] = [
      { id: 'util-theme', label: 'Toggle Light / Dark Theme', hint: 'Flowing radial transition', group: 'Workspace', icon: <SunMoon className="w-4 h-4" strokeWidth={1.6} />, run: onToggleTheme },
      { id: 'util-owner', label: isOwnerMode ? 'Lock to Staff Mode' : 'Unlock Owner Mode', hint: isOwnerMode ? 'Protect overrides & voids' : 'Requires Owner PIN', group: 'Workspace', icon: <Lock className="w-4 h-4" strokeWidth={1.6} />, run: onToggleOwnerLock },
      { id: 'util-settings', label: 'Branding & Lounge Rules', hint: 'Name, currency, GST, billing slab', group: 'Workspace', icon: <Settings className="w-4 h-4" strokeWidth={1.6} />, run: onOpenSettings },
    ];

    const q = query.trim().toLowerCase();
    const all = [...navItems, ...stationItems, ...utilItems];
    if (!q) return all;
    return all.filter((item) =>
      `${item.label} ${item.hint} ${item.group}`.toLowerCase().includes(q)
    );
  }, [stations, query, isOwnerMode, onNavigate, onOpenStation, onToggleTheme, onToggleOwnerLock, onOpenSettings]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (actions.length ? (i + 1) % actions.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (actions.length ? (i - 1 + actions.length) % actions.length : 0));
    } else if (e.key === 'Enter' && actions[selectedIndex]) {
      e.preventDefault();
      actions[selectedIndex].run();
      onClose();
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] sm:pt-[14vh] bg-black/38 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="modal-enter glass-sheet w-full max-w-xl rounded-[24px] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-hairline">
          <Search className="w-4 h-4 text-ink-subtle shrink-0" strokeWidth={1.7} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to station, view, or command…"
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
          />
          <kbd className="text-[10px] font-mono text-ink-subtle bg-ink/[0.06] px-2 py-0.5 rounded-full shrink-0">ESC</kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {actions.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-muted">No matching stations or commands.</p>
          ) : (
            actions.map((action, idx) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  action.run();
                  onClose();
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[12px] text-left transition-colors cursor-pointer ${
                  idx === selectedIndex
                    ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518]'
                    : 'text-ink-muted hover:text-ink hover:bg-ink/[0.04]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="shrink-0 opacity-85">{action.icon}</span>
                  <span className="text-sm font-medium truncate">{action.label}</span>
                  <span className={`text-xs truncate hidden sm:inline ${idx === selectedIndex ? 'opacity-65' : 'text-ink-subtle'}`}>
                    {action.hint}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-[11px] ${idx === selectedIndex ? 'opacity-70' : 'text-ink-subtle'}`}>
                    {action.group}
                  </span>
                  {idx === selectedIndex && <CornerDownLeft className="w-3.5 h-3.5 opacity-80" />}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

import { useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  BluetoothSearching,
  Clock,
  Cpu,
  Globe,
  Layers,
  Link2,
  Moon,
  MoreHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { AppTab, LedStrip } from '../types';
import { useLanguage } from '../i18n';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  id: Exclude<AppTab, 'control'>;
  label: string;
  Icon: typeof Layers;
}

interface AppHeaderProps {
  activeTab: AppTab;
  isDark: boolean;
  isScanning: boolean;
  reconnectingId: string | null;
  quickReconnectTarget: LedStrip | null;
  onToggleTheme: () => void;
  onSelectTab: (tab: AppTab) => void;
  onReconnect: (strip: LedStrip) => Promise<void>;
  onScan: () => void;
}

function useNavItems(): ReadonlyArray<NavItem> {
  const { t } = useLanguage();
  return [
    { id: 'devices', label: t('Устройства', 'Devices'), Icon: Layers },
    { id: 'scenes', label: t('Сцены', 'Scenes'), Icon: Sparkles },
    { id: 'schedules', label: t('Расписание', 'Schedules'), Icon: Clock },
    { id: 'protocols', label: t('Протоколы', 'Protocols'), Icon: Cpu },
  ];
}

export function AppHeader({
  activeTab,
  isDark,
  isScanning,
  reconnectingId,
  quickReconnectTarget,
  onToggleTheme,
  onSelectTab,
  onReconnect,
  onScan,
}: AppHeaderProps) {
  const { lang, toggleLang, t } = useLanguage();
  const navItems = useNavItems();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEscapeKey(menuOpen, () => setMenuOpen(false));

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/88 backdrop-blur-md transition-colors duration-200">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-3 md:gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('devices')}
          className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
        >
          {t('СветоПульт', 'SvetoPult')}
        </button>

        <nav className="hidden md:flex items-stretch h-full justify-center gap-7 text-sm font-medium">
          {navItems.map(({ id, label }) => {
            const isActive = activeTab === id || (id === 'devices' && activeTab === 'control');
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`relative h-full flex items-center px-0.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 rounded-sm ${
                  isActive
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-amber-500 dark:bg-amber-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Desktop / tablet inline utility controls */}
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? t('Включить светлую тему', 'Switch to light theme') : t('Включить тёмную тему', 'Switch to dark theme')}
              title={isDark ? t('Светлая тема', 'Light theme') : t('Тёмная тема', 'Dark theme')}
              className="w-10 h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>

            <button
              type="button"
              onClick={toggleLang}
              aria-label={t('Переключить язык на английский', 'Switch language to Russian')}
              className="h-10 px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-mono font-semibold tracking-wider text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
            >
              {lang === 'ru' ? 'RU' : 'EN'}
            </button>

            <PWAInstallButton />
          </div>

          {quickReconnectTarget && !isScanning && (
            <button
              type="button"
              disabled={reconnectingId === quickReconnectTarget.id}
              onClick={() => void onReconnect(quickReconnectTarget)}
              title={t(
                `Подключить «${quickReconnectTarget.name}»`,
                `Connect "${quickReconnectTarget.name}"`,
              )}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl text-xs font-medium border border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-100 hover:bg-amber-500/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {reconnectingId === quickReconnectTarget.id
                  ? t('Связь...', 'Linking...')
                  : quickReconnectTarget.connectionType === 'wifi'
                    ? t('Проверить', 'Check')
                    : t('Подключить', 'Connect')}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={isScanning}
            onClick={onScan}
            className="inline-flex items-center gap-2 h-10 px-3.5 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
          >
            {isScanning ? (
              <BluetoothSearching className="w-4 h-4 shrink-0" />
            ) : (
              <Bluetooth className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {isScanning ? t('Поиск...', 'Scanning...') : t('Найти ленту', 'Scan strip')}
            </span>
            <span className="sm:hidden">
              {isScanning ? t('Поиск...', 'Scan...') : t('Поиск', 'Scan')}
            </span>
          </button>

          {/* Compact mobile overflow menu for Theme / Language / Install */}
          <div ref={menuRef} className="relative sm:hidden">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label={t('Меню параметров', 'Options menu')}
              className="w-10 h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="sh-card absolute right-0 top-12 w-56 rounded-2xl p-1.5 shadow-2xl space-y-0.5 z-40"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onToggleTheme();
                    setMenuOpen(false);
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-[var(--text-primary)] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] transition-colors text-left"
                >
                  <span className="flex items-center gap-2.5">
                    {isDark ? (
                      <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <Moon className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span>{isDark ? t('Светлая тема', 'Light theme') : t('Тёмная тема', 'Dark theme')}</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    toggleLang();
                    setMenuOpen(false);
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-[var(--text-primary)] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] transition-colors text-left"
                >
                  <span className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                    <span>{t('Язык', 'Language')}</span>
                  </span>
                  <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-[var(--bg-surface-inset)] border border-[var(--border-hairline)]">
                    {lang === 'ru' ? 'RU → EN' : 'EN → RU'}
                  </span>
                </button>

                <PWAInstallButton menuItem onAction={() => setMenuOpen(false)} />
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  const { t } = useLanguage();
  const navItems = useNavItems();

  return (
    <nav
      aria-label={t('Основная навигация', 'Primary navigation')}
      className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/92 backdrop-blur-lg pb-[env(safe-area-inset-bottom)] transition-colors duration-200"
    >
      <div className="grid grid-cols-4 h-16 px-2">
        {navItems.map(({ id, label, Icon }) => {
          const isActive = activeTab === id || (id === 'devices' && activeTab === 'control');
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 rounded-xl ${
                isActive
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-[var(--text-muted)] active:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 w-8 h-1 rounded-full bg-amber-500 dark:bg-amber-400"
                />
              )}
              <Icon className={`w-5 h-5 mt-1 ${isActive ? 'stroke-[2.2]' : 'stroke-[1.75]'}`} />
              <span className="truncate max-w-full px-1">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

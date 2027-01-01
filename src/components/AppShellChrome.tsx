import {
  Bluetooth,
  BluetoothSearching,
  Clock,
  Cpu,
  Layers,
  Link2,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { AppTab, LedStrip } from '../types';
import { useLanguage } from '../i18n';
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

  return (
    <header className="sticky top-0 z-30 border-b border-slate-900/[0.07] dark:border-white/[0.07] bg-[#F3F5F9]/85 dark:bg-[#080A0F]/85 backdrop-blur-md transition-colors duration-200">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-3 md:gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('devices')}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          {t('СветоПульт', 'SvetoPult')}
        </button>

        <nav className="hidden md:flex items-center justify-center gap-7 text-sm font-medium">
          {navItems.map(({ id, label }) => {
            const isActive = activeTab === id || (id === 'devices' && activeTab === 'control');
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`relative py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-slate-900 dark:text-slate-50 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-[2px] rounded-full bg-amber-500 dark:bg-amber-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? t('Включить светлую тему', 'Switch to light theme') : t('Включить тёмную тему', 'Switch to dark theme')}
            title={isDark ? t('Светлая тема', 'Light theme') : t('Тёмная тема', 'Dark theme')}
            className="w-9 h-9 rounded-xl border border-slate-900/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.1] flex items-center justify-center transition-colors shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>

          <button
            type="button"
            onClick={toggleLang}
            aria-label={t('Переключить язык на английский', 'Switch language to Russian')}
            className="h-9 px-2.5 rounded-xl border border-slate-900/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.04] text-[11px] font-mono font-semibold tracking-wider text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.1] transition-colors whitespace-nowrap shrink-0"
          >
            {lang === 'ru' ? 'RU' : 'EN'}
          </button>

          <PWAInstallButton />

          {quickReconnectTarget && !isScanning && (
            <button
              type="button"
              disabled={reconnectingId === quickReconnectTarget.id}
              onClick={() => void onReconnect(quickReconnectTarget)}
              title={t(
                `Подключить «${quickReconnectTarget.name}»`,
                `Connect "${quickReconnectTarget.name}"`,
              )}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl text-xs font-medium border border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-100 hover:bg-amber-500/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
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
            className="inline-flex items-center gap-2 h-9 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[#080A0F] dark:hover:bg-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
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
      className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-900/[0.08] dark:border-white/[0.08] bg-white/92 dark:bg-[#0D1017]/92 backdrop-blur-lg pb-[env(safe-area-inset-bottom)] transition-colors duration-200"
    >
      <div className="grid grid-cols-4 h-16 px-2">
        {navItems.map(({ id, label, Icon }) => {
          const isActive = activeTab === id || (id === 'devices' && activeTab === 'control');
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10px] font-medium tracking-tight transition-colors ${
                isActive
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-500 dark:text-slate-500 active:text-slate-900 dark:active:text-slate-200'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 w-8 h-1 rounded-full bg-amber-500 dark:bg-amber-400/90"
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

import { Bluetooth, BluetoothSearching, Clock, Cpu, Layers, Link2, Sparkles } from 'lucide-react';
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
  isScanning: boolean;
  reconnectingId: string | null;
  quickReconnectTarget: LedStrip | null;
  onSelectTab: (tab: AppTab) => void;
  onReconnect: (strip: LedStrip) => Promise<void>;
  onScan: () => void;
}

function useNavItems(): ReadonlyArray<NavItem> {
  const { t } = useLanguage();
  return [
    { id: 'devices', label: t('Устройства', 'Devices'), Icon: Layers },
    { id: 'schedules', label: t('Расписание', 'Schedules'), Icon: Clock },
    { id: 'scenes', label: t('Сцены', 'Scenes'), Icon: Sparkles },
    { id: 'protocols', label: t('Протоколы', 'Protocols'), Icon: Cpu },
  ];
}

export function AppHeader({
  activeTab,
  isScanning,
  reconnectingId,
  quickReconnectTarget,
  onSelectTab,
  onReconnect,
  onScan,
}: AppHeaderProps) {
  const { lang, toggleLang, t } = useLanguage();
  const navItems = useNavItems();

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0B0D12]/90 backdrop-blur-md">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-3 md:gap-6">
        <button
          type="button"
          onClick={() => onSelectTab('devices')}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          {t('СветоПульт', 'SvetoPult')}
        </button>

        <nav className="hidden md:flex items-center justify-center gap-6 text-sm font-medium">
          {navItems.map(({ id, label }) => {
            const isActive = activeTab === id || (id === 'devices' && activeTab === 'control');
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-slate-100 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleLang}
            aria-label={t('Переключить язык на английский', 'Switch language to Russian')}
            className="px-2.5 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-[11px] font-mono font-semibold tracking-wider text-slate-200 hover:bg-white/[0.1] hover:text-white transition-colors whitespace-nowrap shrink-0"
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
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-medium border border-amber-400/35 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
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
            className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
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
      className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-white/[0.08] bg-[#0B0D12]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 h-16">
        {navItems.map(({ id, label, Icon }) => {
          const isActive = activeTab === id || (id === 'devices' && activeTab === 'control');
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                isActive ? 'text-slate-100' : 'text-slate-500 active:text-slate-300'
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
              <span className="truncate max-w-full px-1">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

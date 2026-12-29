import { useRef, useState } from 'react';
import { Download, Send, Trash2, Lock, Unlock, Upload } from 'lucide-react';
import type { LedStrip, PacketLogEntry } from '../types';
import { ALL_PROTOCOL_IDS, PROTOCOL_SPECS, hexToBytes } from '../protocols/encoders';

interface ProtocolsViewProps {
  strips: LedStrip[];
  logs: PacketLogEntry[];
  onClearLogs: () => void;
  onSendRawHex: (stripId: string, bytes: Uint8Array, rawHexLabel: string) => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

export function ProtocolsView({
  strips,
  logs,
  onClearLogs,
  onSendRawHex,
  onExportBackup,
  onImportBackup,
}: ProtocolsViewProps) {
  const [targetStripId, setTargetStripId] = useState<string>(strips[0]?.id ?? '');
  const [rawHex, setRawHex] = useState('7E 00 05 03 FF 40 00 00 EF');
  const [hexError, setHexError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resolvedTargetId = strips.some((s) => s.id === targetStripId) ? targetStripId : (strips[0]?.id ?? '');

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const bytes = hexToBytes(rawHex);
    if (!bytes) {
      setHexError('Введите корректную HEX-последовательность (чётное количество шестнадцатеричных символов).');
      return;
    }
    if (!resolvedTargetId) {
      setHexError('Нет доступной ленты для отправки команды.');
      return;
    }
    setHexError(null);
    await onSendRawHex(resolvedTargetId, bytes, rawHex.trim().toUpperCase());
  };

  return (
    <div className="space-y-10">
      {/* Header + screenshot context */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Протоколы ваших приложений и HEX-инспектор
          </h1>
          <p className="text-sm leading-relaxed text-slate-400 max-w-2xl">
            На вашем скриншоте видны три приложения управления светом: <span className="text-slate-200 font-medium">Lotus Lantern</span>, <span className="text-slate-200 font-medium">Magic Lantern</span> и <span className="text-slate-200 font-medium">ideal LED+</span>. Первые два используют открытые 9-байтовые команды, а ideal LED+ шифрует пакеты через AES-128-ECB — ниже указаны точные UUID и форматы, встроенные в СветоПульт.
          </p>
        </div>

        <div className="lg:col-span-4 rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-200">Файл настроек (.json)</h2>
            <p className="text-xs leading-relaxed text-slate-400">
              Сохраните ленты, пресет «Волна радуги» (направление и слот MULT), расписания, сцены и цвета в файл, чтобы загружать и применять их в любой момент.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white/[0.08] text-slate-100 hover:bg-white/[0.14] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Скачать JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-white/[0.12] text-slate-300 hover:text-white hover:border-white/[0.25] transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Загрузить</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportBackup(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>
      </div>

      {/* Protocol comparison table */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-100">Поддерживаемые контроллеры</h2>
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#12151D]">
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                <th className="px-5 py-3.5">Приложение / профиль</th>
                <th className="px-5 py-3.5">Write UUID</th>
                <th className="px-5 py-3.5">Формат пакета</th>
                <th className="px-5 py-3.5">Шифрование</th>
                <th className="px-5 py-3.5">Типичные имена BLE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {ALL_PROTOCOL_IDS.map((id) => {
                const spec = PROTOCOL_SPECS[id];
                return (
                  <tr key={id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-5 py-4 align-top">
                      <div className="font-medium text-slate-100">{spec.name}</div>
                      <p className="mt-1 text-xs text-slate-500 max-w-xs leading-relaxed">{spec.summary}</p>
                    </td>
                    <td className="px-5 py-4 align-top font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                      {spec.writeCharacteristicUuids[0].slice(0, 13)}…{spec.writeCharacteristicUuids[0].slice(-4)}
                    </td>
                    <td className="px-5 py-4 align-top font-mono text-xs text-slate-300">
                      {spec.frameFormat}
                    </td>
                    <td className="px-5 py-4 align-top text-xs whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 ${spec.encrypted ? 'text-amber-300' : 'text-emerald-300'}`}>
                        {spec.encrypted ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        {spec.encryptionLabel}
                      </span>
                    </td>
                    <td className="px-5 py-4 align-top text-xs text-slate-400">
                      {spec.typicalNames.join(', ')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Raw HEX sender + live packet log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSend}
          className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-100">Тестовая HEX-команда</h2>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              Если контроллер использует нестандартную прошивку, отправьте байты напрямую и проверьте реакцию ленты.
            </p>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-400">Целевая лента</span>
            <select
              value={resolvedTargetId}
              onChange={(e) => setTargetStripId(e.target.value)}
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D12] px-3 py-2 text-sm text-slate-100 focus:border-white/30 focus:outline-none"
            >
              {strips.length === 0 ? (
                <option value="">Нет лент</option>
              ) : (
                strips.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({PROTOCOL_SPECS[s.protocol].shortName})
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-400">Байты команды (HEX)</span>
            <input
              type="text"
              value={rawHex}
              onChange={(e) => setRawHex(e.target.value)}
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D12] px-3 py-2 font-mono text-xs text-slate-100 focus:border-white/30 focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => setRawHex('7E 00 04 F0 00 01 FF 00 EF')}
              className="px-2.5 py-1 rounded-md bg-white/[0.06] text-slate-300 hover:bg-white/[0.1] transition-colors font-mono"
            >
              Lotus ON
            </button>
            <button
              type="button"
              onClick={() => setRawHex('7E 07 05 03 00 B8 FF 10 EF')}
              className="px-2.5 py-1 rounded-md bg-white/[0.06] text-slate-300 hover:bg-white/[0.1] transition-colors font-mono"
            >
              Magic Голубой
            </button>
            <button
              type="button"
              onClick={() => setRawHex('56 FF 55 00 00 F0 AA')}
              className="px-2.5 py-1 rounded-md bg-white/[0.06] text-slate-300 hover:bg-white/[0.1] transition-colors font-mono"
            >
              Triones Янтарь
            </button>
          </div>

          {hexError && <p className="text-xs text-rose-400">{hexError}</p>}

          <button
            type="submit"
            disabled={!resolvedTargetId}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white disabled:opacity-40 transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>Отправить байты</span>
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Журнал исходящих пакетов</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Показывает реальные байты (для ideal LED+ — вместе с AES-128 шифротекстом).
              </p>
            </div>
            <button
              type="button"
              onClick={onClearLogs}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Очистить</span>
            </button>
          </div>

          {logs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] py-10 px-4 text-center text-sm text-slate-500">
              Измените цвет, яркость или режим на вкладке «Панель» — здесь появятся сформированные HEX-команды для каждой ленты.
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto divide-y divide-white/[0.06]">
              {logs.map((entry) => (
                <div key={entry.id} className="py-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-300">
                      <span className="font-mono tabular-nums text-slate-500">{entry.timestamp}</span>
                      <span aria-hidden="true" className="text-slate-700">·</span>
                      <span className="font-medium text-slate-200">{entry.stripName}</span>
                      <span aria-hidden="true" className="text-slate-700">·</span>
                      <span className="text-slate-400">{entry.commandLabel}</span>
                    </div>
                    <span
                      className={`text-xs ${
                        entry.delivery === 'sent'
                          ? 'text-emerald-400'
                          : entry.delivery === 'error'
                            ? 'text-rose-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {entry.delivery === 'sent'
                        ? 'Отправлено BLE'
                        : entry.delivery === 'error'
                          ? 'Ошибка'
                          : 'Симуляция'}
                    </span>
                  </div>

                  <div className="font-mono text-xs text-slate-200 break-all bg-[#0B0D12] rounded-lg px-3 py-2 border border-white/[0.05]">
                    {entry.encrypted && (
                      <span className="text-amber-400 mr-2">AES-128:</span>
                    )}
                    {entry.hex}
                    {entry.plaintextHex && (
                      <div className="mt-1 text-[11px] text-slate-500">
                        Открытый блок: {entry.plaintextHex}
                      </div>
                    )}
                    {entry.errorMessage && (
                      <div className="mt-1 text-[11px] text-rose-400">
                        {entry.errorMessage}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

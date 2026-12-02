import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Check, X, Sparkles, Palette, Pipette } from 'lucide-react';

interface CustomColorPickerModalProps {
  isOpen: boolean;
  initialColor: string;
  onClose: () => void;
  onConfirm: (hexColor: string) => void;
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) { r1 = c; g1 = x; }
  else if (h < 120) { r1 = x; g1 = c; }
  else if (h < 180) { g1 = c; b1 = x; }
  else if (h < 240) { g1 = x; b1 = c; }
  else if (h < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255)
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

export function getRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex) || [12, 5, 23];
  const [rs, gs, bs] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

const PRESET_SWATCHES = [
  '#7C3AED',
  '#4F46E5',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#F43F5E',
  '#EC4899',
  '#14B8A6',
  '#1E1B4B',
  '#FFF1F2',
  '#F0FDF4',
  '#FEF3C7'
];

export const CustomColorPickerModal: React.FC<CustomColorPickerModalProps> = ({
  isOpen,
  initialColor,
  onClose,
  onConfirm
}) => {
  const [hsv, setHsv] = useState<[number, number, number]>(() => {
    const rgb = hexToRgb(initialColor || '#7C3AED') || [124, 58, 237];
    return rgbToHsv(rgb[0], rgb[1], rgb[2]);
  });
  const [hexInput, setHexInput] = useState<string>(initialColor || '#7C3AED');

  const sqRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const draggingSq = useRef(false);
  const draggingWheel = useRef(false);

  useEffect(() => {
    if (isOpen) {
      const rgb = hexToRgb(initialColor || '#7C3AED') || [124, 58, 237];
      setHsv(rgbToHsv(rgb[0], rgb[1], rgb[2]));
      setHexInput((initialColor || '#7C3AED').toUpperCase());
    }
  }, [isOpen, initialColor]);

  const [hue, sat, val] = hsv;
  const [r, g, b] = hsvToRgb(hue, sat, val);
  const currentHex = rgbToHex(r, g, b);
  const isLight = getRelativeLuminance(currentHex) > 0.185;

  const updateFromSquarePoint = useCallback((clientX: number, clientY: number) => {
    const el = sqRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    setHsv(([currH]) => {
      const next: [number, number, number] = [currH, s, v];
      const [nr, ng, nb] = hsvToRgb(next[0], next[1], next[2]);
      setHexInput(rgbToHex(nr, ng, nb));
      return next;
    });
  }, []);

  const updateFromWheelPoint = useCallback((clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let angle = (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI + 90;
    if (angle < 0) angle += 360;
    setHsv(([, currS, currV]) => {
      const next: [number, number, number] = [angle % 360, currS, currV];
      const [nr, ng, nb] = hsvToRgb(next[0], next[1], next[2]);
      setHexInput(rgbToHex(nr, ng, nb));
      return next;
    });
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (draggingSq.current) updateFromSquarePoint(e.clientX, e.clientY);
      if (draggingWheel.current) updateFromWheelPoint(e.clientX, e.clientY);
    };
    const onUp = () => {
      draggingSq.current = false;
      draggingWheel.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [updateFromSquarePoint, updateFromWheelPoint]);

  if (!isOpen) return null;

  const [pureR, pureG, pureB] = hsvToRgb(hue, 1, 1);
  const pureHueHex = rgbToHex(pureR, pureG, pureB);

  const handleHexChange = (valStr: string) => {
    setHexInput(valStr);
    const parsed = hexToRgb(valStr);
    if (parsed) {
      setHsv(rgbToHsv(parsed[0], parsed[1], parsed[2]));
    }
  };

  return (
    <div
      data-no-translate="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-[32px] sm:rounded-[32px] bg-zinc-900 border border-zinc-800 p-5 text-white shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto no-scrollbar"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-purple-500/20 border border-purple-400/30 text-purple-300 flex items-center justify-center">
              <Palette size={18} />
            </div>
            <div>
              <h3 className="text-sm font-black text-white">Palette Coutume AUDIS</h3>
              <p className="text-[10px] text-zinc-400">Roue chromatique, dégradé & teinte sur mesure</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modern Wheel + Saturation/Brightness Gradient Mixer */}
        <div className="flex flex-col items-center gap-4 pt-1">
          <div
            ref={wheelRef}
            onPointerDown={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest('[data-sv-square="true"]')) return;
              draggingWheel.current = true;
              updateFromWheelPoint(e.clientX, e.clientY);
            }}
            className="relative w-64 h-64 rounded-full flex items-center justify-center cursor-crosshair touch-none shadow-2xl"
            style={{
              background:
                'conic-gradient(#ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)'
            }}
          >
            {/* Ring knob */}
            <div
              className="pointer-events-none absolute w-5 h-5 rounded-full border-2 border-white shadow-[0_0_8px_rgba(0,0,0,0.8)]"
              style={{
                backgroundColor: pureHueHex,
                left: `calc(50% + ${Math.sin((hue * Math.PI) / 180) * 116}px - 10px)`,
                top: `calc(50% - ${Math.cos((hue * Math.PI) / 180) * 116}px - 10px)`
              }}
            />

            {/* Inner dark ring gap */}
            <div className="w-[206px] h-[206px] rounded-full bg-zinc-900/95 flex items-center justify-center shadow-inner">
              {/* Interactive SV Gradient Square */}
              <div
                ref={sqRef}
                data-sv-square="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  draggingSq.current = true;
                  updateFromSquarePoint(e.clientX, e.clientY);
                }}
                className="relative w-[134px] h-[134px] rounded-2xl overflow-hidden cursor-crosshair touch-none border border-white/25 shadow-xl"
                style={{ backgroundColor: pureHueHex }}
              >
                <div
                  className="absolute inset-0"
                  style={{ background: 'linear-gradient(to right, #ffffff, rgba(255,255,255,0))' }}
                />
                <div
                  className="absolute inset-0"
                  style={{ background: 'linear-gradient(to top, #000000, rgba(0,0,0,0))' }}
                />
                {/* Selector Thumb */}
                <div
                  className="pointer-events-none absolute w-4 h-4 rounded-full border-2 border-white shadow-[0_0_6px_rgba(0,0,0,0.9)] -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `${sat * 100}%`,
                    top: `${(1 - val) * 100}%`,
                    backgroundColor: currentHex
                  }}
                />
              </div>
            </div>
          </div>

          {/* Hue fine slider */}
          <div className="w-full space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-bold text-zinc-400">
              <span>Teinte ({Math.round(hue)}°)</span>
              <span>Luminosité ({Math.round(val * 100)}%)</span>
            </div>
            <input
              type="range"
              min={0}
              max={359}
              value={Math.round(hue)}
              onChange={(e) => {
                const nextH = Number(e.target.value);
                setHsv(([, s, v]) => {
                  const [nr, ng, nb] = hsvToRgb(nextH, s, v);
                  setHexInput(rgbToHex(nr, ng, nb));
                  return [nextH, s, v];
                });
              }}
              className="w-full h-3 rounded-full appearance-none cursor-pointer"
              style={{
                background:
                  'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)'
              }}
            />
          </div>
        </div>

        {/* Live App Contrast Preview + Hex Input */}
        <div
          className="p-3.5 rounded-2xl border transition-colors flex items-center justify-between gap-3"
          style={{
            backgroundColor: currentHex,
            color: isLight ? '#0f172a' : '#f8fafc',
            borderColor: isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.22)'
          }}
        >
          <div className="min-w-0">
            <span className="text-xs font-black block">Aperçu en direct sur AUDIS</span>
            <span className="text-[10px] opacity-85 block">
              {isLight ? 'Contraste clair automatique (texte foncé)' : 'Contraste sombre automatique (texte clair)'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Pipette size={13} />
            <input
              type="text"
              value={hexInput}
              onChange={(e) => handleHexChange(e.target.value)}
              maxLength={7}
              className="w-20 px-2 py-1 rounded-lg text-[11px] font-mono font-bold text-center border focus:outline-none"
              style={{
                backgroundColor: isLight ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.45)',
                color: isLight ? '#0f172a' : '#ffffff',
                borderColor: isLight ? 'rgba(15,23,42,0.2)' : 'rgba(255,255,255,0.25)'
              }}
            />
          </div>
        </div>

        {/* Quick Preset Swatches */}
        <div className="space-y-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Mélanges rapides
          </span>
          <div className="grid grid-cols-6 gap-2">
            {PRESET_SWATCHES.map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => handleHexChange(sw)}
                className="h-8 rounded-xl border border-white/20 shadow-sm cursor-pointer hover:scale-105 active:scale-95 transition-transform"
                style={{ backgroundColor: sw }}
                title={sw}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-3 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => onConfirm(currentHex)}
            className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg cursor-pointer"
          >
            <Sparkles size={15} />
            <Check size={15} />
            <span>Appliquer cette couleur à toute l&apos;app</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default CustomColorPickerModal;

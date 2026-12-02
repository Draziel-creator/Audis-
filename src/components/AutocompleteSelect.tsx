import React, { useState, useEffect, useRef } from 'react';
import { Search, Plus, Check, ChevronDown, Building2, MapPin, X } from 'lucide-react';

interface AutocompleteSelectProps {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  type?: 'university' | 'city';
  required?: boolean;
}

export const AutocompleteSelect: React.FC<AutocompleteSelectProps> = ({
  label,
  placeholder,
  value,
  onChange,
  options,
  type = 'university',
  required = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [customValue, setCustomValue] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredOptions = options.filter(opt =>
    opt.toLowerCase().includes(search.toLowerCase())
  );

  const handleSelect = (selected: string) => {
    onChange(selected);
    setIsCustomMode(false);
    setIsOpen(false);
    setSearch('');
  };

  const handleEnableCustom = () => {
    setIsCustomMode(true);
    setCustomValue(search || value || '');
    setIsOpen(false);
  };

  const handleCustomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setCustomValue(val);
    onChange(val);
  };

  return (
    <div className="relative space-y-1.5" ref={dropdownRef}>
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold text-zinc-300">
          {label} {required && <span className="text-rose-400">*</span>}
        </label>
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setIsCustomMode(false);
              setSearch('');
            }}
            className="text-[10px] text-zinc-500 hover:text-zinc-300 flex items-center gap-0.5"
          >
            <X size={11} />
            <span>Effacer</span>
          </button>
        )}
      </div>

      {isCustomMode ? (
        <div className="space-y-1.5">
          <div className="relative">
            <input
              type="text"
              value={customValue}
              onChange={handleCustomChange}
              placeholder={`Tapez votre ${type === 'university' ? 'université ou campus' : 'ville ou quartier'}...`}
              className="w-full pl-9 pr-20 py-2.5 bg-zinc-900 border border-amber-500/60 focus:border-amber-400 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none transition-colors"
              required={required}
              autoFocus
            />
            {type === 'university' ? (
              <Building2 size={15} className="absolute left-3 top-3 text-amber-400" />
            ) : (
              <MapPin size={15} className="absolute left-3 top-3 text-amber-400" />
            )}
            <button
              type="button"
              onClick={() => setIsCustomMode(false)}
              className="absolute right-2 top-2 px-2 py-1 rounded-lg bg-zinc-800 text-[10px] text-zinc-300 hover:text-white"
            >
              Liste
            </button>
          </div>
          <p className="text-[10px] text-amber-400/90 pl-1">
            Option libre active : tapez n&apos;importe quelle institution ou ville dans le monde.
          </p>
        </div>
      ) : (
        <div>
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 hover:border-zinc-700 focus:border-blue-500 rounded-xl text-xs text-left text-white flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className={`truncate flex items-center gap-2 ${value ? 'text-white' : 'text-zinc-500'}`}>
              {type === 'university' ? (
                <Building2 size={14} className="shrink-0 text-blue-400" />
              ) : (
                <MapPin size={14} className="shrink-0 text-purple-400" />
              )}
              <span className="truncate">{value || placeholder}</span>
            </span>
            <ChevronDown size={14} className={`text-zinc-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Autocomplete Dropdown */}
          {isOpen && (
            <div className="absolute left-0 right-0 mt-1.5 z-50 bg-zinc-900/95 backdrop-blur-md border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden p-2 space-y-2 max-h-72 flex flex-col animate-in fade-in zoom-in-95 duration-100">
              {/* Search input in dropdown */}
              <div className="relative shrink-0">
                <Search size={14} className="absolute left-3 top-2.5 text-zinc-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher parmi les campus du monde..."
                  className="w-full pl-8 pr-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                  autoFocus
                />
              </div>

              {/* Options list */}
              <div className="overflow-y-auto space-y-1 no-scrollbar flex-1 max-h-48">
                {filteredOptions.length > 0 ? (
                  filteredOptions.map((opt) => {
                    const isSelected = value === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleSelect(opt)}
                        className={`w-full px-3 py-2 rounded-xl text-xs text-left flex items-center justify-between transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600/20 text-blue-300 font-semibold'
                            : 'text-zinc-300 hover:bg-zinc-800/80 hover:text-white'
                        }`}
                      >
                        <span className="truncate">{opt}</span>
                        {isSelected && <Check size={14} className="text-blue-400 shrink-0 ml-2" />}
                      </button>
                    );
                  })
                ) : (
                  <div className="p-3 text-center text-xs text-zinc-500">
                    Aucun résultat préenregistré pour &quot;{search}&quot;.
                  </div>
                )}
              </div>

              {/* Explicit "Autre (Saisie libre)" button */}
              <div className="pt-1.5 border-t border-zinc-800/80 shrink-0">
                <button
                  type="button"
                  onClick={handleEnableCustom}
                  className="w-full p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Autre (saisie libre non répertoriée)</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AutocompleteSelect;

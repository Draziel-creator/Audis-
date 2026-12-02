import React, { useEffect, useMemo, useState } from 'react';
import { Country, State } from 'country-state-city';
import { ChevronDown, Globe, MapPin, Search, X } from 'lucide-react';
import { fetchPopularRegions, RegionStatItem } from '../services/discoveryMetadataService';

interface WorldRegionSelectorProps {
  country: string;
  region: string;
  onChangeCountry: (countryName: string, countryIsoCode: string) => void;
  onChangeRegion: (regionName: string) => void;
  variant?: 'dark' | 'light';
  optionalLabel?: string;
}

export const WorldRegionSelector: React.FC<WorldRegionSelectorProps> = ({
  country,
  region,
  onChangeCountry,
  onChangeRegion,
  variant = 'dark',
  optionalLabel = 'Optionnel',
}) => {
  const allCountries = useMemo(() => Country.getAllCountries(), []);
  const [countrySearch, setCountrySearch] = useState('');
  const [regionSearch, setRegionSearch] = useState('');
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [showRegionPicker, setShowRegionPicker] = useState(false);
  const [popularRegions, setPopularRegions] = useState<RegionStatItem[]>([]);

  useEffect(() => {
    let active = true;
    fetchPopularRegions(30).then((items) => {
      if (active) setPopularRegions(items);
    });
    return () => {
      active = false;
    };
  }, []);

  const selectedCountryObj = useMemo(() => {
    if (!country) return undefined;
    const lowered = country.trim().toLowerCase();
    return allCountries.find(
      (c) => c.name.toLowerCase() === lowered || c.isoCode.toLowerCase() === lowered
    );
  }, [allCountries, country]);

  const statesForCountry = useMemo(() => {
    if (!selectedCountryObj) return [];
    return State.getStatesOfCountry(selectedCountryObj.isoCode);
  }, [selectedCountryObj]);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return allCountries;
    return allCountries.filter(
      (c) => c.name.toLowerCase().includes(q) || c.isoCode.toLowerCase().includes(q)
    );
  }, [allCountries, countrySearch]);

  const filteredRegions = useMemo(() => {
    const q = regionSearch.trim().toLowerCase();
    const stateNames = statesForCountry.map((s) => s.name);
    const matchingCommunity = popularRegions
      .filter((r) =>
        !selectedCountryObj || !r.countryCode
          ? true
          : r.countryCode.toUpperCase() === selectedCountryObj.isoCode.toUpperCase()
      )
      .map((r) => r.regionName);

    const combined = Array.from(new Set([...matchingCommunity, ...stateNames]));
    if (!q) return combined;
    return combined.filter((name) => name.toLowerCase().includes(q));
  }, [statesForCountry, popularRegions, selectedCountryObj, regionSearch]);

  const isDark = variant === 'dark';
  const boxCls = isDark
    ? 'bg-zinc-900 border-zinc-800 text-white placeholder-zinc-500'
    : 'bg-white border-gray-200 text-gray-900 placeholder-gray-400';
  const panelCls = isDark
    ? 'bg-zinc-950 border-zinc-800 text-white'
    : 'bg-white border-gray-200 text-gray-900 shadow-xl';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? 'text-zinc-300' : 'text-gray-700'}`}>
          <Globe size={13} className="text-blue-500" />
          Pays &amp; Région / Ville
        </span>
        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${isDark ? 'bg-zinc-800 text-zinc-400' : 'bg-gray-100 text-gray-500'}`}>
          {optionalLabel}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* Country picker */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowCountryPicker((prev) => !prev);
              setShowRegionPicker(false);
            }}
            className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-xs flex items-center justify-between cursor-pointer ${boxCls}`}
          >
            <span className="truncate">
              {selectedCountryObj
                ? `${selectedCountryObj.flag || ''} ${selectedCountryObj.name}`
                : country || 'Choisir un pays (Monde)'}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {country && (
                <span
                  role="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeCountry('', '');
                  }}
                  className="p-0.5 rounded hover:bg-black/10"
                >
                  <X size={12} />
                </span>
              )}
              <ChevronDown size={14} className="opacity-60" />
            </div>
          </button>

          {showCountryPicker && (
            <div className={`absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border p-2 ${panelCls}`}>
              <div className="relative mb-2">
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Rechercher un pays..."
                  className={`w-full pl-7 pr-2.5 py-1.5 rounded-lg border text-xs outline-none ${boxCls}`}
                />
              </div>
              <div className="max-h-44 overflow-y-auto space-y-0.5">
                {filteredCountries.slice(0, 120).map((c) => (
                  <button
                    key={c.isoCode}
                    type="button"
                    onClick={() => {
                      onChangeCountry(c.name, c.isoCode);
                      setShowCountryPicker(false);
                      setCountrySearch('');
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer ${
                      isDark ? 'hover:bg-zinc-800' : 'hover:bg-gray-100'
                    }`}
                  >
                    <span className="truncate">{c.flag} {c.name}</span>
                    <span className="text-[10px] opacity-50">{c.isoCode}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Region / city input + searchable suggestions */}
        <div className="relative">
          <div className={`flex items-center rounded-xl border ${boxCls}`}>
            <MapPin size={13} className="ml-3 opacity-60 shrink-0" />
            <input
              type="text"
              value={region}
              onChange={(e) => onChangeRegion(e.target.value)}
              onFocus={() => setShowRegionPicker(true)}
              placeholder="Région, province ou ville..."
              className="w-full px-2.5 py-2.5 bg-transparent text-xs outline-none"
            />
            {region && (
              <button
                type="button"
                onClick={() => onChangeRegion('')}
                className="p-1 mr-1 opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowRegionPicker((prev) => !prev);
                setShowCountryPicker(false);
              }}
              className="pr-2.5 pl-1 opacity-60 hover:opacity-100 cursor-pointer"
            >
              <ChevronDown size={14} />
            </button>
          </div>

          {showRegionPicker && (
            <div className={`absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border p-2 ${panelCls}`}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <input
                  type="text"
                  value={regionSearch}
                  onChange={(e) => setRegionSearch(e.target.value)}
                  placeholder="Filtrer les régions..."
                  className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs outline-none ${boxCls}`}
                />
                <button
                  type="button"
                  onClick={() => setShowRegionPicker(false)}
                  className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-0.5">
                {filteredRegions.length === 0 ? (
                  <p className="text-[11px] opacity-60 px-2 py-2">
                    Saisissez directement votre ville ou région dans le champ ci-dessus.
                  </p>
                ) : (
                  filteredRegions.slice(0, 100).map((rName) => (
                    <button
                      key={rName}
                      type="button"
                      onClick={() => {
                        onChangeRegion(rName);
                        setShowRegionPicker(false);
                        setRegionSearch('');
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs cursor-pointer ${
                        isDark ? 'hover:bg-zinc-800' : 'hover:bg-gray-100'
                      }`}
                    >
                      {rName}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

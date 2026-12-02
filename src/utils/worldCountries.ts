import { Country, City, State, ICountry } from 'country-state-city';

export interface WorldCountryOption {
  isoCode: string;
  englishName: string;
  frenchName: string;
  displayLabel: string;
  flag: string;
}

function normalizeStr(val: string): string {
  return (val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FRENCH_COUNTRY_ALIASES: Record<string, string> = {
  'rdc': 'CD',
  'rd congo': 'CD',
  'r d c': 'CD',
  'r d congo': 'CD',
  'congo kinshasa': 'CD',
  'republique democratique du congo': 'CD',
  'democratic republic of the congo': 'CD',
  'dr congo': 'CD',
  'congo brazzaville': 'CG',
  'republique du congo': 'CG',
  'cote divoire': 'CI',
  'cote d ivoire': 'CI',
  'ivory coast': 'CI',
  'usa': 'US',
  'etats unis': 'US',
  'etats unis damerique': 'US',
  'united states': 'US',
  'uk': 'GB',
  'royaume uni': 'GB',
  'angleterre': 'GB',
  'united kingdom': 'GB',
  'france': 'FR',
  'belgique': 'BE',
  'belgium': 'BE',
  'canada': 'CA',
  'suisse': 'CH',
  'switzerland': 'CH',
  'allemagne': 'DE',
  'germany': 'DE',
  'espagne': 'ES',
  'spain': 'ES',
  'italie': 'IT',
  'italy': 'IT',
  'maroc': 'MA',
  'morocco': 'MA',
  'algerie': 'DZ',
  'algeria': 'DZ',
  'tunisie': 'TN',
  'tunisia': 'TN',
  'senegal': 'SN',
  'cameroun': 'CM',
  'cameroon': 'CM',
  'rwanda': 'RW',
  'burundi': 'BI',
  'ouganda': 'UG',
  'uganda': 'UG',
  'kenya': 'KE',
  'tanzanie': 'TZ',
  'tanzania': 'TZ',
  'afrique du sud': 'ZA',
  'south africa': 'ZA',
  'nigeria': 'NG',
  'ghana': 'GH',
  'mali': 'ML',
  'niger': 'NE',
  'tchad': 'TD',
  'chad': 'TD',
  'gabon': 'GA',
  'benin': 'BJ',
  'togo': 'TG',
  'burkina faso': 'BF',
  'guinee': 'GN',
  'angola': 'AO',
  'zambie': 'ZM',
  'zambia': 'ZM',
  'zimbabwe': 'ZW',
  'chine': 'CN',
  'china': 'CN',
  'japon': 'JP',
  'japan': 'JP',
  'bresil': 'BR',
  'brazil': 'BR',
  'inde': 'IN',
  'india': 'IN',
  'emirats arabes unis': 'AE',
  'dubai': 'AE',
  'turquie': 'TR',
  'turkey': 'TR',
  'russie': 'RU',
  'russia': 'RU'
};

let cachedCountries: WorldCountryOption[] | null = null;

export function getAllWorldCountries(): WorldCountryOption[] {
  if (cachedCountries) return cachedCountries;

  let frDisplay: Intl.DisplayNames | null = null;
  try {
    if (typeof Intl !== 'undefined' && 'DisplayNames' in Intl) {
      frDisplay = new Intl.DisplayNames(['fr'], { type: 'region' });
    }
  } catch {
    frDisplay = null;
  }

  cachedCountries = Country.getAllCountries().map((c: ICountry) => {
    const frName = frDisplay?.of(c.isoCode) || c.name;
    const displayLabel =
      normalizeStr(frName) === normalizeStr(c.name) ? frName : `${frName} (${c.name})`;
    return {
      isoCode: c.isoCode,
      englishName: c.name,
      frenchName: frName,
      displayLabel,
      flag: c.flag || ''
    };
  });

  return cachedCountries;
}

export function searchWorldCountries(queryText: string, maxResults = 30): WorldCountryOption[] {
  const all = getAllWorldCountries();
  const q = normalizeStr(queryText);
  if (!q) return all.slice(0, maxResults);

  const aliasIso = FRENCH_COUNTRY_ALIASES[q];
  const scored: Array<{ item: WorldCountryOption; score: number }> = [];

  for (const item of all) {
    const frNorm = normalizeStr(item.frenchName);
    const enNorm = normalizeStr(item.englishName);
    const isoNorm = item.isoCode.toLowerCase();

    if (aliasIso && item.isoCode === aliasIso) {
      scored.push({ item, score: 100 });
      continue;
    }
    if (frNorm === q || enNorm === q || isoNorm === q) {
      scored.push({ item, score: 95 });
    } else if (frNorm.startsWith(q) || enNorm.startsWith(q)) {
      scored.push({ item, score: 80 });
    } else if (frNorm.includes(q) || enNorm.includes(q)) {
      scored.push({ item, score: 60 });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.frenchName.localeCompare(b.item.frenchName));
  return scored.slice(0, maxResults).map((s) => s.item);
}

export interface CountryValidationResult {
  valid: boolean;
  country?: WorldCountryOption;
  error?: string;
  suggestedCountry?: WorldCountryOption;
}

const KNOWN_CITY_PRIORITY: Record<string, string> = {
  goma: 'CD',
  kinshasa: 'CD',
  lubumbashi: 'CD',
  bukavu: 'CD',
  kisangani: 'CD',
  matadi: 'CD',
  kolwezi: 'CD',
  likasi: 'CD',
  beni: 'CD',
  butembo: 'CD',
  kananga: 'CD',
  'mbuji mayi': 'CD',
  brazzaville: 'CG',
  'pointe noire': 'CG',
  kigali: 'RW',
  bujumbura: 'BI',
  kampala: 'UG',
  nairobi: 'KE',
  mombasa: 'KE',
  'dar es salaam': 'TZ',
  paris: 'FR',
  lyon: 'FR',
  marseille: 'FR',
  bruxelles: 'BE',
  brussels: 'BE',
  abidjan: 'CI',
  dakar: 'SN',
  douala: 'CM',
  yaounde: 'CM',
  lagos: 'NG',
  london: 'GB',
  londres: 'GB',
  'new york': 'US',
  washington: 'US',
  montreal: 'CA',
  toronto: 'CA',
  casablanca: 'MA',
  johannesburg: 'ZA'
};

export function validateWorldCountryInput(rawInput: string): CountryValidationResult {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Veuillez entrer ou choisir un vrai pays (ex : République démocratique du Congo).'
    };
  }

  const all = getAllWorldCountries();
  const norm = normalizeStr(trimmed);

  // Strip parenthetical English name if user picked "République démocratique du Congo (Congo, The Democratic Republic of the Congo)"
  const beforeParen = normalizeStr(trimmed.split('(')[0] || '');

  // 1. Exact country match (French name, English name, displayLabel, ISO code, alias)
  const aliasIso = FRENCH_COUNTRY_ALIASES[norm] || FRENCH_COUNTRY_ALIASES[beforeParen];
  if (aliasIso) {
    const found = all.find((c) => c.isoCode === aliasIso);
    if (found) return { valid: true, country: found };
  }

  const exactMatch = all.find((c) => {
    const frNorm = normalizeStr(c.frenchName);
    const enNorm = normalizeStr(c.englishName);
    const labelNorm = normalizeStr(c.displayLabel);
    return (
      frNorm === norm ||
      enNorm === norm ||
      labelNorm === norm ||
      frNorm === beforeParen ||
      enNorm === beforeParen ||
      c.isoCode.toLowerCase() === norm
    );
  });

  if (exactMatch) {
    return { valid: true, country: exactMatch };
  }

  // 2. Check if user typed a city instead of a country (e.g. Goma, Kinshasa, Paris...)
  const priorityIso = KNOWN_CITY_PRIORITY[norm];
  if (priorityIso) {
    const suggested = all.find((c) => c.isoCode === priorityIso);
    return {
      valid: false,
      suggestedCountry: suggested,
      error: suggested
        ? `"${trimmed}" est une ville, pas un pays. Sélectionnez plutôt le pays : ${suggested.frenchName}.`
        : `"${trimmed}" est une ville, pas un pays.`
    };
  }

  const matchingCity = City.getAllCities().find((ct) => normalizeStr(ct.name) === norm);
  if (matchingCity) {
    const suggested = all.find((c) => c.isoCode === matchingCity.countryCode);
    return {
      valid: false,
      suggestedCountry: suggested,
      error: suggested
        ? `"${trimmed}" est une ville (${suggested.frenchName}), pas un pays. Veuillez choisir un pays réel.`
        : `"${trimmed}" est une ville, pas un pays.`
    };
  }

  const matchingState = State.getAllStates().find((st) => normalizeStr(st.name) === norm);
  if (matchingState) {
    const suggested = all.find((c) => c.isoCode === matchingState.countryCode);
    return {
      valid: false,
      suggestedCountry: suggested,
      error: suggested
        ? `"${trimmed}" est une région/province (${suggested.frenchName}), pas un pays. Veuillez choisir un pays réel.`
        : `"${trimmed}" est une région, pas un pays.`
    };
  }

  // 3. Reject unrecognized/fake names
  const fuzzy = searchWorldCountries(trimmed, 1)[0];
  return {
    valid: false,
    suggestedCountry: fuzzy,
    error: fuzzy
      ? `"${trimmed}" n'est pas reconnu comme un pays valide. Vouliez-vous dire "${fuzzy.frenchName}" ?`
      : `"${trimmed}" n'est pas un nom de pays réel. Sélectionnez un pays dans la liste.`
  };
}

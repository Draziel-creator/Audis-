export interface WorldLanguageOption {
  code: string;
  label: string;
  nativeName: string;
  frenchName: string;
  englishName: string;
  translateCode: string;
}

const RAW_LANGUAGES: Array<[string, string, string, string, string?]> = [
  ['fr', 'Français', 'Français', 'French'],
  ['en', 'English', 'Anglais', 'English'],
  ['sw', 'Kiswahili', 'Swahili', 'Swahili'],
  ['ln', 'Lingála', 'Lingala', 'Lingala'],
  ['kg', 'Kikongo', 'Kikongo', 'Kongo', 'kg'],
  ['lua', 'Tshiluba', 'Tshiluba', 'Luba-Kasai', 'lua'],
  ['es', 'Español', 'Espagnol', 'Spanish'],
  ['pt', 'Português', 'Portugais', 'Portuguese'],
  ['ar', 'العربية', 'Arabe', 'Arabic'],
  ['de', 'Deutsch', 'Allemand', 'German'],
  ['it', 'Italiano', 'Italien', 'Italian'],
  ['zh-CN', '中文 (简体)', 'Chinois (Simplifié)', 'Chinese (Simplified)'],
  ['zh-TW', '中文 (繁體)', 'Chinois (Traditionnel)', 'Chinese (Traditional)'],
  ['ja', '日本語', 'Japonais', 'Japanese'],
  ['ko', '한국어', 'Coréen', 'Korean'],
  ['ru', 'Русский', 'Russe', 'Russian'],
  ['hi', 'हिन्दी', 'Hindi', 'Hindi'],
  ['tr', 'Türkçe', 'Turc', 'Turkish'],
  ['nl', 'Nederlands', 'Néerlandais', 'Dutch'],
  ['rw', 'Ikinyarwanda', 'Kinyarwanda', 'Kinyarwanda'],
  ['rn', 'Ikirundi', 'Kirundi', 'Kirundi'],
  ['lg', 'Luganda', 'Luganda', 'Ganda'],
  ['yo', 'Yorùbá', 'Yoruba', 'Yoruba'],
  ['ig', 'Igbo', 'Igbo', 'Igbo'],
  ['ha', 'Hausa', 'Haoussa', 'Hausa'],
  ['am', 'አማርኛ', 'Amharique', 'Amharic'],
  ['so', 'Soomaali', 'Somali', 'Somali'],
  ['om', 'Afaan Oromoo', 'Oromo', 'Oromo'],
  ['ti', 'ትግርኛ', 'Tigrigna', 'Tigrinya'],
  ['zu', 'isiZulu', 'Zoulou', 'Zulu'],
  ['xh', 'isiXhosa', 'Xhosa', 'Xhosa'],
  ['sn', 'chiShona', 'Shona', 'Shona'],
  ['st', 'Sesotho', 'Sesotho', 'Southern Sotho'],
  ['tn', 'Setswana', 'Tswana', 'Tswana'],
  ['ts', 'Xitsonga', 'Tsonga', 'Tsonga'],
  ['ny', 'Chichewa', 'Chichewa', 'Nyanja'],
  ['wo', 'Wolof', 'Wolof', 'Wolof'],
  ['bm', 'Bamanankan', 'Bambara', 'Bambara'],
  ['ff', 'Fulfulde', 'Peul', 'Fulah'],
  ['ee', 'Eʋegbe', 'Éwé', 'Ewe'],
  ['ak', 'Akan / Twi', 'Twi / Akan', 'Akan'],
  ['mg', 'Malagasy', 'Malgache', 'Malagasy'],
  ['af', 'Afrikaans', 'Afrikaans', 'Afrikaans'],
  ['bem', 'Ichibemba', 'Bemba', 'Bemba'],
  ['ach', 'Luo / Acholi', 'Acholi', 'Acholi'],
  ['teo', 'Ateso', 'Teso', 'Teso'],
  ['pl', 'Polski', 'Polonais', 'Polish'],
  ['uk', 'Українська', 'Ukrainien', 'Ukrainian'],
  ['ro', 'Română', 'Roumain', 'Romanian'],
  ['el', 'Ελληνικά', 'Grec', 'Greek'],
  ['sv', 'Svenska', 'Suédois', 'Swedish'],
  ['da', 'Dansk', 'Danois', 'Danish'],
  ['no', 'Norsk', 'Norvégien', 'Norwegian'],
  ['fi', 'Suomi', 'Finnois', 'Finnish'],
  ['cs', 'Čeština', 'Tchèque', 'Czech'],
  ['sk', 'Slovenčina', 'Slovaque', 'Slovak'],
  ['hu', 'Magyar', 'Hongrois', 'Hungarian'],
  ['bg', 'Български', 'Bulgare', 'Bulgarian'],
  ['sr', 'Српски', 'Serbe', 'Serbian'],
  ['hr', 'Hrvatski', 'Croate', 'Croatian'],
  ['bs', 'Bosanski', 'Bosniaque', 'Bosnian'],
  ['sl', 'Slovenščina', 'Slovène', 'Slovenian'],
  ['sq', 'Shqip', 'Albanais', 'Albanian'],
  ['mk', 'Македонски', 'Macédonien', 'Macedonian'],
  ['lt', 'Lietuvių', 'Lituanien', 'Lithuanian'],
  ['lv', 'Latviešu', 'Letton', 'Latvian'],
  ['et', 'Eesti', 'Estonien', 'Estonian'],
  ['is', 'Íslenska', 'Islandais', 'Icelandic'],
  ['ga', 'Gaeilge', 'Irlandais', 'Irish'],
  ['cy', 'Cymraeg', 'Gallois', 'Welsh'],
  ['gd', 'Gàidhlig', 'Gaélique écossais', 'Scottish Gaelic'],
  ['ca', 'Català', 'Catalan', 'Catalan'],
  ['gl', 'Galego', 'Galicien', 'Galician'],
  ['eu', 'Euskara', 'Basque', 'Basque'],
  ['mt', 'Malti', 'Maltais', 'Maltese'],
  ['lb', 'Lëtzebuergesch', 'Luxembourgeois', 'Luxembourgish'],
  ['be', 'Беларуская', 'Biélorusse', 'Belarusian'],
  ['fa', 'فارسی', 'Persan', 'Persian'],
  ['ur', 'اردو', 'Ourdou', 'Urdu'],
  ['bn', 'বাংলা', 'Bengali', 'Bengali'],
  ['pa', 'ਪੰਜਾਬੀ', 'Pendjabi', 'Punjabi'],
  ['gu', 'ગુજરાતી', 'Gujarati', 'Gujarati'],
  ['mr', 'मराठी', 'Marathi', 'Marathi'],
  ['ta', 'தமிழ்', 'Tamoul', 'Tamil'],
  ['te', 'తెలుగు', 'Télougou', 'Telugu'],
  ['kn', 'ಕನ್ನಡ', 'Kannada', 'Kannada'],
  ['ml', 'മലയാളം', 'Malayalam', 'Malayalam'],
  ['si', 'සිංහල', 'Cinghalais', 'Sinhala'],
  ['ne', 'नेपाली', 'Népalais', 'Nepali'],
  ['as', 'অসমীয়া', 'Assamais', 'Assamese'],
  ['or', 'ଓଡ଼ିଆ', 'Odia', 'Odia'],
  ['ps', 'پښتو', 'Pachto', 'Pashto'],
  ['sd', 'سنڌي', 'Sindhi', 'Sindhi'],
  ['ku', 'Kurdî', 'Kurde', 'Kurdish'],
  ['ckb', 'کوردیی ناوەندی', 'Kurde Sorani', 'Central Kurdish'],
  ['he', 'עברית', 'Hébreu', 'Hebrew'],
  ['yi', 'ייִדיש', 'Yiddish', 'Yiddish'],
  ['hy', 'Հայերեն', 'Arménien', 'Armenian'],
  ['ka', 'ქართული', 'Géorgien', 'Georgian'],
  ['az', 'Azərbaycan', 'Azéri', 'Azerbaijani'],
  ['kk', 'Қазақ тілі', 'Kazakh', 'Kazakh'],
  ['uz', 'Oʻzbekcha', 'Ouzbek', 'Uzbek'],
  ['ky', 'Кыргызча', 'Kirghiz', 'Kyrgyz'],
  ['tg', 'Тоҷикӣ', 'Tadjik', 'Tajik'],
  ['tk', 'Türkmençe', 'Turkmène', 'Turkmen'],
  ['mn', 'Монгол', 'Mongol', 'Mongolian'],
  ['id', 'Bahasa Indonesia', 'Indonésien', 'Indonesian'],
  ['ms', 'Bahasa Melayu', 'Malais', 'Malay'],
  ['tl', 'Filipino / Tagalog', 'Tagalog / Philippin', 'Filipino'],
  ['ceb', 'Cebuano', 'Cebuano', 'Cebuano'],
  ['jv', 'Basa Jawa', 'Javanais', 'Javanese'],
  ['su', 'Basa Sunda', 'Soundanais', 'Sundanese'],
  ['vi', 'Tiếng Việt', 'Vietnamien', 'Vietnamese'],
  ['th', 'ไทย', 'Thaï', 'Thai'],
  ['lo', 'ລາວ', 'Laotien', 'Lao'],
  ['km', 'ខ្មែរ', 'Khmer', 'Khmer'],
  ['my', 'မြန်မာ', 'Birman', 'Burmese'],
  ['bo', 'བོད་སྐད', 'Tibétain', 'Tibetan'],
  ['ug', 'ئۇيغۇرچە', 'Ouïghour', 'Uyghur'],
  ['ht', 'Kreyòl Ayisyen', 'Créole haïtien', 'Haitian Creole'],
  ['qu', 'Runasimi', 'Quechua', 'Quechua'],
  ['gn', 'Avañeʼẽ', 'Guarani', 'Guarani'],
  ['ay', 'Aymar aru', 'Aymara', 'Aymara'],
  ['mi', 'Māori', 'Maori', 'Maori'],
  ['sm', 'Gagana Samoa', 'Samoan', 'Samoan'],
  ['haw', 'ʻŌlelo Hawaiʻi', 'Hawaïen', 'Hawaiian'],
  ['eo', 'Esperanto', 'Espéranto', 'Esperanto'],
  ['la', 'Latina', 'Latin', 'Latin'],
  ['co', 'Corsu', 'Corse', 'Corsican'],
  ['fy', 'Frysk', 'Frison', 'Western Frisian'],
  ['hmn', 'Hmoob', 'Hmong', 'Hmong'],
  ['ilo', 'Ilokano', 'Ilocano', 'Iloko'],
  ['kri', 'Krio', 'Krio', 'Krio'],
  ['ln-CD', 'Lingála (RDC)', 'Lingala (Congo)', 'Lingala (DRC)', 'ln'],
  ['sw-CD', 'Kiswahili (RDC / Goma)', 'Swahili (Congo)', 'Swahili (DRC)', 'sw'],
  ['tt', 'Татарча', 'Tatar', 'Tatar'],
  ['sa', 'संस्कृतम्', 'Sanskrit', 'Sanskrit'],
  ['dv', 'ދިވެހި', 'Maldivien', 'Dhivehi'],
  ['bho', 'भोजपुरी', 'Bhojpuri', 'Bhojpuri'],
  ['mai', 'मैथिली', 'Maïthili', 'Maithili'],
  ['doi', 'डोगरी', 'Dogri', 'Dogri'],
  ['kok', 'कोंकणी', 'Konkani', 'Konkani'],
  ['lus', 'Mizo ṭawng', 'Mizo', 'Mizo'],
  ['nso', 'Sepedi', 'Sotho du Nord', 'Northern Sotho'],
  ['ln-CG', 'Lingála (Brazza)', 'Lingala (Brazzaville)', 'Lingala (Congo)', 'ln'],
  ['fr-CA', 'Français (Canada)', 'Français (Canada)', 'French (Canada)', 'fr'],
  ['en-GB', 'English (UK)', 'Anglais (Royaume-Uni)', 'English (UK)', 'en'],
  ['pt-BR', 'Português (Brasil)', 'Portugais (Brésil)', 'Portuguese (Brazil)', 'pt'],
  ['es-419', 'Español (Latinoamérica)', 'Espagnol (Amérique latine)', 'Spanish (Latin America)', 'es'],
  ['ar-MA', 'العربية (المغرب)', 'Arabe (Maghreb)', 'Arabic (Morocco)', 'ar']
];

export const WORLD_LANGUAGES: WorldLanguageOption[] = RAW_LANGUAGES.map(
  ([code, nativeName, frenchName, englishName, translateCode]) => ({
    code,
    label: nativeName === frenchName ? nativeName : `${nativeName} — ${frenchName}`,
    nativeName,
    frenchName,
    englishName,
    translateCode: translateCode || code
  })
);

export function findWorldLanguage(codeOrName: string): WorldLanguageOption | undefined {
  const norm = (codeOrName || '').trim().toLowerCase();
  if (!norm) return undefined;
  return WORLD_LANGUAGES.find(
    (l) =>
      l.code.toLowerCase() === norm ||
      l.translateCode.toLowerCase() === norm ||
      l.nativeName.toLowerCase() === norm ||
      l.frenchName.toLowerCase() === norm ||
      l.englishName.toLowerCase() === norm ||
      l.label.toLowerCase() === norm
  );
}

export function searchWorldLanguages(queryText: string): WorldLanguageOption[] {
  const q = (queryText || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (!q) return WORLD_LANGUAGES;
  return WORLD_LANGUAGES.filter((l) => {
    const haystack = `${l.code} ${l.nativeName} ${l.frenchName} ${l.englishName}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function resolveTranslateTargetCode(langOrCode: string): string {
  const match = findWorldLanguage(langOrCode);
  if (match) return match.translateCode;
  return langOrCode || 'fr';
}

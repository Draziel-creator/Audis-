/**
 * Dataset international d'universités, campus et grandes villes
 * Couvre les institutions mondiales majeures (Afrique, Europe, Amériques, Asie)
 */

export interface UniversityItem {
  name: string;
  country: string;
  city: string;
  type?: 'universite' | 'ecole' | 'institut';
}

export const WORLD_UNIVERSITIES: UniversityItem[] = [
  // Afrique Centrale & RDC
  { name: "Université de Kinshasa (UNIKIN)", city: "Kinshasa", country: "RD Congo" },
  { name: "Université de Lubumbashi (UNILU)", city: "Lubumbashi", country: "RD Congo" },
  { name: "Université de Goma (UNIGOM)", city: "Goma", country: "RD Congo" },
  { name: "Université Libre des Pays des Grands Lacs (ULPGL)", city: "Goma", country: "RD Congo" },
  { name: "Institut Supérieur de Techniques Appliquées (ISTA)", city: "Kinshasa / Goma", country: "RD Congo" },
  { name: "Institut Supérieur de Commerce (ISC)", city: "Kinshasa / Goma", country: "RD Congo" },
  { name: "Université Pédagogique Nationale (UPN)", city: "Kinshasa", country: "RD Congo" },
  { name: "Université Catholique du Congo (UCC)", city: "Kinshasa", country: "RD Congo" },
  { name: "Université Protestante au Congo (UPC)", city: "Kinshasa", country: "RD Congo" },
  { name: "Université Catholique de Bukavu (UCB)", city: "Bukavu", country: "RD Congo" },
  { name: "Université Officielle de Bukavu (UOB)", city: "Bukavu", country: "RD Congo" },
  { name: "Université de Kisangani (UNIKIS)", city: "Kisangani", country: "RD Congo" },
  { name: "Université de Yaoundé I", city: "Yaoundé", country: "Cameroun" },
  { name: "Université de Douala", city: "Douala", country: "Cameroun" },
  { name: "Université Catholique d'Afrique Centrale (UCAC)", city: "Yaoundé", country: "Cameroun" },
  { name: "Université Marien Ngouabi", city: "Brazzaville", country: "Congo" },
  { name: "Université Omar Bongo", city: "Libreville", country: "Gabon" },
  { name: "Université du Burundi", city: "Bujumbura", country: "Burundi" },
  { name: "University of Rwanda (UR)", city: "Kigali", country: "Rwanda" },

  // Afrique de l'Ouest
  { name: "Université Cheikh Anta Diop (UCAD)", city: "Dakar", country: "Sénégal" },
  { name: "Université Félix Houphouët-Boigny", city: "Abidjan", country: "Côte d'Ivoire" },
  { name: "Institut National Polytechnique Félix Houphouët-Boigny (INP-HB)", city: "Yamoussoukro", country: "Côte d'Ivoire" },
  { name: "Université d'Abomey-Calavi (UAC)", city: "Cotonou", country: "Bénin" },
  { name: "Université de Lomé", city: "Lomé", country: "Togo" },
  { name: "Université Joseph Ki-Zerbo", city: "Ouagadougou", country: "Burkina Faso" },
  { name: "University of Ghana", city: "Accra", country: "Ghana" },
  { name: "University of Lagos (UNILAG)", city: "Lagos", country: "Nigeria" },
  { name: "University of Ibadan", city: "Ibadan", country: "Nigeria" },

  // Afrique du Nord & Est
  { name: "Université Mohammed V", city: "Rabat", country: "Maroc" },
  { name: "Université Hassan II", city: "Casablanca", country: "Maroc" },
  { name: "Université Cadi Ayyad", city: "Marrakech", country: "Maroc" },
  { name: "Université de Tunis El Manar", city: "Tunis", country: "Tunisie" },
  { name: "Université d'Alger 1", city: "Alger", country: "Algérie" },
  { name: "Cairo University", city: "Le Caire", country: "Égypte" },
  { name: "University of Nairobi", city: "Nairobi", country: "Kenya" },
  { name: "Makerere University", city: "Kampala", country: "Ouganda" },
  { name: "University of Dar es Salaam", city: "Dar es Salaam", country: "Tanzanie" },
  { name: "University of Cape Town", city: "Le Cap", country: "Afrique du Sud" },
  { name: "University of the Witwatersrand", city: "Johannesbourg", country: "Afrique du Sud" },

  // France & Europe Francophone
  { name: "Sorbonne Université", city: "Paris", country: "France" },
  { name: "Université Paris-Panthéon-Assas", city: "Paris", country: "France" },
  { name: "Université Paris Cité", city: "Paris", country: "France" },
  { name: "Sciences Po Paris", city: "Paris", country: "France" },
  { name: "École Polytechnique (l'X)", city: "Palaiseau", country: "France" },
  { name: "HEC Paris", city: "Jouy-en-Josas", country: "France" },
  { name: "Université Paris-Saclay", city: "Orsay", country: "France" },
  { name: "Université Paris-Dauphine (PSL)", city: "Paris", country: "France" },
  { name: "Université de Lyon (Lyon 1 / Lyon 2 / Lyon 3)", city: "Lyon", country: "France" },
  { name: "Aix-Marseille Université", city: "Marseille / Aix", country: "France" },
  { name: "Université de Bordeaux", city: "Bordeaux", country: "France" },
  { name: "Université de Toulouse", city: "Toulouse", country: "France" },
  { name: "Université de Lille", city: "Lille", country: "France" },
  { name: "Université de Strasbourg", city: "Strasbourg", country: "France" },
  { name: "Université de Montpellier", city: "Montpellier", country: "France" },
  { name: "Université de Nantes", city: "Nantes", country: "France" },
  { name: "Université de Rennes", city: "Rennes", country: "France" },
  { name: "UCLouvain (Université Catholique de Louvain)", city: "Louvain-la-Neuve", country: "Belgique" },
  { name: "Université Libre de Bruxelles (ULB)", city: "Bruxelles", country: "Belgique" },
  { name: "Université de Liège (ULiège)", city: "Liège", country: "Belgique" },
  { name: "KU Leuven", city: "Louvain", country: "Belgique" },
  { name: "EPFL (École Polytechnique Fédérale de Lausanne)", city: "Lausanne", country: "Suisse" },
  { name: "ETH Zürich", city: "Zürich", country: "Suisse" },
  { name: "Université de Genève", city: "Genève", country: "Suisse" },
  { name: "Université de Lausanne (UNIL)", city: "Lausanne", country: "Suisse" },

  // Canada & Amériques
  { name: "Université de Montréal (UdeM)", city: "Montréal", country: "Canada" },
  { name: "McGill University", city: "Montréal", country: "Canada" },
  { name: "Université Laval", city: "Québec", country: "Canada" },
  { name: "Université du Québec à Montréal (UQAM)", city: "Montréal", country: "Canada" },
  { name: "HEC Montréal", city: "Montréal", country: "Canada" },
  { name: "Polytechnique Montréal", city: "Montréal", country: "Canada" },
  { name: "Concordia University", city: "Montréal", country: "Canada" },
  { name: "Université d'Ottawa", city: "Ottawa", country: "Canada" },
  { name: "University of Toronto", city: "Toronto", country: "Canada" },
  { name: "University of British Columbia (UBC)", city: "Vancouver", country: "Canada" },
  { name: "Harvard University", city: "Cambridge, MA", country: "États-Unis" },
  { name: "MIT (Massachusetts Institute of Technology)", city: "Cambridge, MA", country: "États-Unis" },
  { name: "Stanford University", city: "Stanford, CA", country: "États-Unis" },
  { name: "Columbia University", city: "New York", country: "États-Unis" },
  { name: "New York University (NYU)", city: "New York", country: "États-Unis" },
  { name: "University of California, Berkeley", city: "Berkeley, CA", country: "États-Unis" },
  { name: "University of Oxford", city: "Oxford", country: "Royaume-Uni" },
  { name: "University of Cambridge", city: "Cambridge", country: "Royaume-Uni" },
  { name: "London School of Economics (LSE)", city: "Londres", country: "Royaume-Uni" },
  { name: "Imperial College London", city: "Londres", country: "Royaume-Uni" },
  { name: "National University of Singapore (NUS)", city: "Singapour", country: "Singapour" },
  { name: "Tsinghua University", city: "Pékin", country: "Chine" },
  { name: "The University of Tokyo", city: "Tokyo", country: "Japon" }
];

export const WORLD_CITIES: string[] = [
  "Paris, France",
  "Kinshasa, RD Congo",
  "Lubumbashi, RD Congo",
  "Goma, RD Congo",
  "Bukavu, RD Congo",
  "Kisangani, RD Congo",
  "Matadi, RD Congo",
  "Montréal, Canada",
  "Québec, Canada",
  "Bruxelles, Belgique",
  "Genève, Suisse",
  "Lausanne, Suisse",
  "Dakar, Sénégal",
  "Abidjan, Côte d'Ivoire",
  "Yaoundé, Cameroun",
  "Douala, Cameroun",
  "Casablanca, Maroc",
  "Rabat, Maroc",
  "Tunis, Tunisie",
  "Alger, Algérie",
  "Brazzaville, Congo",
  "Libreville, Gabon",
  "Bujumbura, Burundi",
  "Kigali, Rwanda",
  "Lomé, Togo",
  "Cotonou, Bénin",
  "Ouagadougou, Burkina Faso",
  "Bamako, Mali",
  "Conakry, Guinée",
  "Niamey, Niger",
  "N'Djamena, Tchad",
  "Lyon, France",
  "Marseille, France",
  "Bordeaux, France",
  "Toulouse, France",
  "Lille, France",
  "Strasbourg, France",
  "Nantes, France",
  "Montpellier, France",
  "Rennes, France",
  "Liège, Belgique",
  "Louvain-la-Neuve, Belgique",
  "Ottawa, Canada",
  "Toronto, Canada",
  "Vancouver, Canada",
  "New York, États-Unis",
  "Boston, États-Unis",
  "Londres, Royaume-Uni",
  "Nairobi, Kenya",
  "Lagos, Nigeria",
  "Johannesbourg, Afrique du Sud"
];

export const PRO_BUSINESS_CATEGORIES: string[] = [
  "Informatique & High-Tech",
  "Téléphonie & Réparation",
  "Impression & Bureautique",
  "Librairie, Papeterie & Cours",
  "Restauration & Cafétéria",
  "Mode, Friperie & Vêtements",
  "Électroménager & Maison",
  "Logement & Immobilier",
  "Beauté, Coiffure & Soins",
  "Services Professionnels & Conseil",
  "Artisanat & Objets Faits Main",
  "Transport & Logistique",
  "Événementiel & Photographie",
  "Autre Commerce / Entreprise"
];

/**
 * Filtre les universités selon le texte entré par l'utilisateur
 */
export function searchUniversities(query: string, maxResults = 8): UniversityItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return WORLD_UNIVERSITIES.slice(0, maxResults);
  return WORLD_UNIVERSITIES.filter((u) =>
    u.name.toLowerCase().includes(q) ||
    u.city.toLowerCase().includes(q) ||
    u.country.toLowerCase().includes(q)
  ).slice(0, maxResults);
}

/**
 * Filtre les villes selon le texte entré
 */
export function searchCities(query: string, maxResults = 8): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return WORLD_CITIES.slice(0, maxResults);
  return WORLD_CITIES.filter((c) => c.toLowerCase().includes(q)).slice(0, maxResults);
}

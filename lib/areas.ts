import { haversineMiles, type LatLng } from "./geo";

// Neighborhoods and cities people name when you ask where they are coming from.
// Los Angeles first, because that is where the app opens. Picking one of these
// asks nobody anything: no paid search, and no address typed into a map. Anyone
// elsewhere still gets the search in /api/areas.
//
// Centers worked out from the LA Times "Mapping L.A." boundaries, or from
// GeoNames (CC BY 4.0) for the cities whose middle is mostly hills.

export type Area = LatLng & { label: string };

const LOS_ANGELES: readonly (readonly [string, number, number])[] = [
  ["Agoura Hills", 34.151, -118.761],
  ["Alhambra", 34.084, -118.136],
  ["Altadena", 34.193, -118.136],
  ["Arcadia", 34.134, -118.037],
  ["Arleta", 34.242, -118.432],
  ["Atwater Village", 34.126, -118.264],
  ["Azusa", 34.139, -117.912],
  ["Baldwin Hills", 34.016, -118.355],
  ["Baldwin Park", 34.083, -117.972],
  ["Bel-Air", 34.099, -118.461],
  ["Bell", 33.98, -118.18],
  ["Bell Gardens", 33.966, -118.154],
  ["Bellflower", 33.888, -118.127],
  ["Beverly Grove", 34.076, -118.371],
  ["Beverly Hills", 34.079, -118.402],
  ["Beverlywood", 34.045, -118.394],
  ["Boyle Heights", 34.038, -118.209],
  ["Brentwood", 34.089, -118.495],
  ["Burbank", 34.188, -118.323],
  ["Calabasas", 34.158, -118.638],
  ["Canoga Park", 34.209, -118.6],
  ["Carson", 33.838, -118.256],
  ["Century City", 34.055, -118.415],
  ["Cerritos", 33.868, -118.069],
  ["Chatsworth", 34.257, -118.601],
  ["Cheviot Hills", 34.041, -118.409],
  ["Chinatown", 34.064, -118.235],
  ["Claremont", 34.097, -117.72],
  ["Commerce", 33.996, -118.152],
  ["Compton", 33.893, -118.226],
  ["Covina", 34.09, -117.882],
  ["Culver City", 34.006, -118.397],
  ["Cypress Park", 34.091, -118.224],
  ["Del Rey", 33.99, -118.424],
  ["Diamond Bar", 34.029, -117.81],
  ["Downey", 33.938, -118.131],
  ["Downtown LA", 34.039, -118.246],
  ["Duarte", 34.139, -117.977],
  ["Eagle Rock", 34.136, -118.208],
  ["East Hollywood", 34.089, -118.297],
  ["East Los Angeles", 34.033, -118.169],
  ["Echo Park", 34.079, -118.256],
  ["El Monte", 34.074, -118.029],
  ["El Segundo", 33.917, -118.402],
  ["El Sereno", 34.079, -118.176],
  ["Encino", 34.153, -118.502],
  ["Exposition Park", 34.018, -118.301],
  ["Fairfax", 34.079, -118.352],
  ["Gardena", 33.895, -118.307],
  ["Glassell Park", 34.115, -118.236],
  ["Glendale", 34.143, -118.255],
  ["Glendora", 34.144, -117.847],
  ["Granada Hills", 34.29, -118.505],
  ["Hancock Park", 34.073, -118.335],
  ["Harbor City", 33.793, -118.298],
  ["Hawthorne", 33.915, -118.347],
  ["Hermosa Beach", 33.865, -118.397],
  ["Highland Park", 34.116, -118.193],
  ["Hollywood", 34.095, -118.33],
  ["Hollywood Hills", 34.127, -118.329],
  ["Huntington Park", 33.98, -118.217],
  ["Hyde Park", 33.986, -118.329],
  ["Inglewood", 33.957, -118.344],
  ["Jefferson Park", 34.029, -118.322],
  ["Koreatown", 34.064, -118.303],
  ["La Cañada Flintridge", 34.21, -118.2],
  ["La Crescenta", 34.232, -118.235],
  ["Lakewood", 33.847, -118.121],
  ["Larchmont", 34.08, -118.318],
  ["Lawndale", 33.888, -118.353],
  ["Leimert Park", 34.013, -118.326],
  ["Lincoln Heights", 34.072, -118.213],
  ["Lomita", 33.794, -118.318],
  ["Long Beach", 33.767, -118.189],
  ["Los Feliz", 34.108, -118.288],
  ["Lynwood", 33.924, -118.202],
  ["Malibu", 34.005, -118.81],
  ["Manhattan Beach", 33.889, -118.397],
  ["Mar Vista", 34.01, -118.435],
  ["Marina del Rey", 33.976, -118.449],
  ["Mid-City", 34.041, -118.361],
  ["Mid-Wilshire", 34.058, -118.345],
  ["Mission Hills", 34.267, -118.46],
  ["Monrovia", 34.165, -117.992],
  ["Montebello", 34.015, -118.111],
  ["Monterey Park", 34.05, -118.133],
  ["Mount Washington", 34.104, -118.217],
  ["North Hills", 34.238, -118.478],
  ["North Hollywood", 34.181, -118.378],
  ["Northridge", 34.239, -118.53],
  ["Norwalk", 33.907, -118.083],
  ["Pacific Palisades", 34.078, -118.546],
  ["Pacoima", 34.264, -118.417],
  ["Palms", 34.025, -118.41],
  ["Panorama City", 34.224, -118.445],
  ["Paramount", 33.898, -118.165],
  ["Pasadena", 34.162, -118.135],
  ["Pico-Robertson", 34.054, -118.387],
  ["Pico-Union", 34.045, -118.287],
  ["Pico Rivera", 33.99, -118.089],
  ["Playa del Rey", 33.951, -118.439],
  ["Playa Vista", 33.979, -118.415],
  ["Pomona", 34.059, -117.762],
  ["Porter Ranch", 34.278, -118.547],
  ["Rancho Palos Verdes", 33.755, -118.364],
  ["Rancho Park", 34.034, -118.426],
  ["Redondo Beach", 33.857, -118.377],
  ["Reseda", 34.203, -118.54],
  ["Rosemead", 34.069, -118.082],
  ["San Dimas", 34.108, -117.809],
  ["San Fernando", 34.289, -118.436],
  ["San Gabriel", 34.095, -118.099],
  ["San Marino", 34.122, -118.113],
  ["San Pedro", 33.737, -118.299],
  ["Santa Clarita", 34.392, -118.543],
  ["Santa Monica", 34.023, -118.482],
  ["Sawtelle", 34.036, -118.449],
  ["Sherman Oaks", 34.151, -118.442],
  ["Sierra Madre", 34.169, -118.05],
  ["Signal Hill", 33.803, -118.168],
  ["Silver Lake", 34.094, -118.269],
  ["South Gate", 33.945, -118.192],
  ["South Pasadena", 34.11, -118.157],
  ["Studio City", 34.14, -118.389],
  ["Sun Valley", 34.22, -118.389],
  ["Sunland", 34.269, -118.313],
  ["Sylmar", 34.313, -118.449],
  ["Tarzana", 34.156, -118.546],
  ["Temple City", 34.102, -118.058],
  ["Toluca Lake", 34.152, -118.357],
  ["Topanga", 34.096, -118.606],
  ["Torrance", 33.835, -118.342],
  ["Tujunga", 34.258, -118.281],
  ["Universal City", 34.139, -118.352],
  ["Valley Village", 34.163, -118.398],
  ["Van Nuys", 34.198, -118.465],
  ["Venice", 33.991, -118.462],
  ["Watts", 33.94, -118.241],
  ["West Adams", 34.03, -118.353],
  ["West Covina", 34.069, -117.939],
  ["West Hills", 34.206, -118.638],
  ["West Hollywood", 34.088, -118.372],
  ["West Los Angeles", 34.047, -118.43],
  ["Westchester", 33.953, -118.4],
  ["Westlake", 34.062, -118.274],
  ["Westwood", 34.066, -118.438],
  ["Whittier", 33.968, -118.019],
  ["Wilmington", 33.781, -118.26],
  ["Winnetka", 34.21, -118.575],
  ["Woodland Hills", 34.166, -118.605],
];

export const AREAS: readonly Area[] = LOS_ANGELES.map(([label, lat, lng]) => ({ label, lat, lng }));

/** For someone who just types the city. Not one of AREAS, which name the part of town a place is in. */
const WHOLE_CITY: Area = { label: "Los Angeles", lat: 34.052, lng: -118.244 };

/** Small letters, no accents, no punctuation: "La Cañada" and "la canada" are the same place. */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Areas that start with what was typed, then areas with a word that does. */
export function findAreas(typed: string, limit = 5): Area[] {
  const wanted = plain(typed);
  if (!wanted) return [];
  const starts: Area[] = [];
  const inside: Area[] = [];
  for (const area of [WHOLE_CITY, ...AREAS]) {
    const name = plain(area.label);
    if (name.startsWith(wanted)) starts.push(area);
    else if (name.includes(` ${wanted}`)) inside.push(area);
  }
  return [...starts, ...inside].slice(0, limit);
}

/** Whether it's one of our own, whose names don't say which city they're in. A saved one is a few miles off. */
export function isAroundLosAngeles(area: Area): boolean {
  return AREAS.some((known) => known.label === area.label && haversineMiles(known, area) < 5);
}

/** The known area around a point, or null when none is within a few miles. */
export function nearestArea(point: LatLng, withinMiles = 3): Area | null {
  let best: Area | null = null;
  let bestMiles = withinMiles;
  for (const area of AREAS) {
    const miles = haversineMiles(point, area);
    if (miles <= bestMiles) {
      best = area;
      bestMiles = miles;
    }
  }
  return best;
}

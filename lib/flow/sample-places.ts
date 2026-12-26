import type { Venue } from "../venues";

// Real places in Los Angeles for the demo, so it can make real plans without
// asking Google. Looked up on the web in December 2026 and not kept up to date:
// only the demo reads this file. The app itself looks places up when someone asks.
//
// Idea, then name, part of town, latitude, longitude, and price from 0 to 3.

type Row = readonly [name: string, area: string, lat: number, lng: number, price: 0 | 1 | 2 | 3];

const PLACES: Readonly<Record<string, readonly Row[]>> = {
  "taco-truck": [
    ["Leo's Tacos Truck", "Mid-City", 34.0462, -118.3458, 1],
  ],
  ramen: [
    ["Daikokuya", "Little Tokyo", 34.05, -118.2401, 2],
    ["Tsujita LA Artisan Noodle", "Sawtelle", 34.0396, -118.4427, 2],
    ["Slurpin' Ramen Bar", "Koreatown", 34.0577, -118.3067, 1],
    ["Kai Ramen", "Sherman Oaks", 34.1527, -118.4611, 2],
    ["Ramen Josui", "Torrance", 33.8728, -118.317, 1],
  ],
  sushi: [
    ["Sushi Gen", "Little Tokyo", 34.0467, -118.2386, 2],
    ["SUGARFISH", "Santa Monica", 34.0154, -118.4972, 2],
  ],
  pizza: [
    ["Triple Beam Pizza", "Highland Park", 34.1106, -118.1902, 1],
    ["Pizzeria Sei", "Palms", 34.0231, -118.4105, 2],
  ],
  "korean-bbq": [
    ["Quarters Korean BBQ", "Koreatown", 34.064, -118.2977, 2],
    ["Genwa Korean BBQ", "Mid-Wilshire", 34.0624, -118.3411, 3],
  ],
  "hot-pot": [
    ["Haidilao Hot Pot", "Century City", 34.0589, -118.4191, 3],
    ["Bon Shabu", "Koreatown", 34.0615, -118.2998, 2],
  ],
  dumplings: [
    ["Hui Tou Xiang", "Hollywood", 34.101, -118.3298, 2],
    ["Din Tai Fung", "Santa Monica", 34.0133, -118.4944, 2],
  ],
  burgers: [
    ["Goldburger", "Highland Park", 34.1195, -118.1959, 1],
    ["The Apple Pan", "West LA", 34.0407, -118.4278, 1],
  ],
  diner: [
    ["The Original Pantry Café", "Downtown", 34.0464, -118.2629, 2],
    ["Rae's Restaurant", "Santa Monica", 34.025, -118.4596, 1],
  ],
  brunch: [
    ["République", "Hancock Park", 34.0642, -118.3437, 2],
    ["Kitchen Mouse Cafe", "Highland Park", 34.1104, -118.1906, 2],
  ],
  "dim-sum": [
    ["Golden Dragon Restaurant", "Chinatown", 34.0655, -118.2363, 2],
    ["Bao Dim Sum House", "Beverly Grove", 34.0758, -118.3699, 2],
  ],
  pasta: [
    ["Pasta Sisters", "Culver City", 34.0299, -118.3839, 2],
    ["Bestia", "Arts District", 34.0337, -118.2292, 3],
  ],
  "small-plates": [
    ["Bacari Silverlake", "Silver Lake", 34.0901, -118.2776, 2],
    ["Xuntos", "Santa Monica", 34.0174, -118.4937, 2],
  ],
  curry: [
    ["Jitlada", "Thai Town", 34.0986, -118.3041, 2],
    ["Mayura Indian Restaurant", "Culver City", 34.0199, -118.404, 1],
  ],
  ethiopian: [
    ["Messob Ethiopian Restaurant", "Little Ethiopia", 34.057, -118.3646, 2],
    ["Industry Cafe & Jazz", "Culver City", 34.0317, -118.3774, 2],
  ],
  "food-hall": [
    ["Grand Central Market", "Downtown", 34.0509, -118.2491, 1],
    ["Maydan Market", "West Adams", 34.0258, -118.3432, 2],
  ],
  "fancy-dinner": [
    ["n/naka", "Palms", 34.0251, -118.4122, 3],
    ["Providence", "Hollywood", 34.0836, -118.3302, 3],
  ],
  coffee: [
    ["Cognoscenti Coffee", "Culver City", 34.0311, -118.3778, 1],
    ["Kumquat Coffee", "Highland Park", 34.1215, -118.2078, 1],
    ["Groundwork Coffee", "Venice", 34.0003, -118.4702, 1],
    ["Aroma Coffee & Tea", "Studio City", 34.1494, -118.3788, 1],
    ["Recreational Coffee", "Long Beach", 33.7701, -118.1897, 1],
  ],
  tea: [
    ["Chado Tea Room", "Little Tokyo", 34.0492, -118.2384, 2],
    ["Ye Olde King's Head", "Santa Monica", 34.0145, -118.4972, 2],
  ],
  boba: [
    ["Sunright Tea Studio", "Koreatown", 34.0634, -118.2945, 1],
    ["Volcano Tea House", "Sawtelle", 34.0391, -118.4425, 1],
  ],
  matcha: [
    ["Kettl", "Los Feliz", 34.1011, -118.291, 1],
    ["Maruwu Seicha", "Culver City", 34.0237, -118.3937, 1],
  ],
  "ice-cream": [
    ["Magpies Softserve", "Silver Lake", 34.1069, -118.2719, 1],
    ["Salt & Straw", "Culver City", 34.0243, -118.3938, 1],
    ["Mashti Malone's", "Hollywood", 34.0987, -118.3449, 1],
  ],
  donuts: [
    ["Donut Friend", "Highland Park", 34.1212, -118.2044, 1],
    ["Sidecar Doughnuts & Coffee", "Santa Monica", 34.0213, -118.496, 1],
    ["Randy's Donuts", "Inglewood", 33.9619, -118.3704, 1],
  ],
  bakery: [
    ["Clark Street Bakery", "Echo Park", 34.0665, -118.2608, 1],
    ["Petitgrain Boulangerie", "Santa Monica", 34.0256, -118.4907, 1],
  ],
  "hot-chocolate": [
    ["El Moro", "Echo Park", 34.076, -118.2561, 1],
    ["ChocoVivo", "Mar Vista", 33.997, -118.4304, 1],
  ],
  dessert: [
    ["House of Pies", "Los Feliz", 34.1051, -118.292, 1],
    ["Fat + Flour", "Culver City", 33.9994, -118.4189, 1],
    ["Diddy Riese", "Westwood", 34.0631, -118.447, 1],
  ],
  drinks: [
    ["Tiki-Ti", "Los Feliz", 34.0975, -118.2858, 2],
    ["Oldfield's Liquor Room", "Palms", 34.0163, -118.4119, 2],
    ["Formosa Cafe", "West Hollywood", 34.0905, -118.3461, 2],
  ],
  rooftop: [
    ["Perch", "Downtown", 34.049, -118.2514, 3],
    ["Élephante", "Santa Monica", 34.0153, -118.4979, 3],
  ],
  brewery: [
    ["Highland Park Brewery", "Chinatown", 34.0658, -118.2334, 2],
    ["Santa Monica Brew Works", "Santa Monica", 34.0255, -118.4767, 2],
  ],
  speakeasy: [
    ["No Vacancy", "Hollywood", 34.1023, -118.3325, 2],
    ["Blind Barber", "Culver City", 34.0158, -118.4069, 2],
  ],
  "mini-golf": [
    ["Holey Moley Golf Club", "Santa Monica", 34.0168, -118.4969, 1],
    ["Sherman Oaks Castle Park", "Sherman Oaks", 34.1618, -118.468, 1],
    ["Arroyo Seco Golf Course", "South Pasadena", 34.118, -118.169, 1],
  ],
  arcade: [
    ["EightyTwo", "Arts District", 34.0454, -118.2374, 1],
    ["Playland Arcade", "Santa Monica", 34.0091, -118.4975, 1],
  ],
  bowling: [
    ["Highland Park Bowl", "Highland Park", 34.1096, -118.1937, 2],
    ["Shatto 39 Lanes", "Koreatown", 34.0673, -118.2914, 2],
    ["Cal Bowl", "Lakewood", 33.8316, -118.1621, 2],
    ["Pinz", "Studio City", 34.1438, -118.4087, 2],
    ["Lucky Strike", "Mar Vista", 34.0051, -118.4291, 2],
  ],
  "board-games": [
    ["And Destroy Coffee & Gaming", "Glassell Park", 34.1145, -118.2359, 1],
    ["Next-Gen Games", "Mid-City", 34.0486, -118.3573, 1],
  ],
  pool: [
    ["Piccadilly Billiards", "Koreatown", 34.0632, -118.295, 1],
    ["Q's Billiard Club", "Brentwood", 34.0477, -118.4635, 1],
  ],
  "ping-pong": [
    ["Little Tokyo Table Tennis", "Little Tokyo", 34.0491, -118.2444, 1],
    ["Westside Table Tennis Center", "West LA", 34.0329, -118.449, 1],
  ],
  karaoke: [
    ["Max Karaoke Studio", "Little Tokyo", 34.0457, -118.2381, 1],
    ["Culver Karaoke", "Palms", 34.0216, -118.4026, 1],
    ["Pharaoh Karaoke", "Koreatown", 34.0614, -118.306, 3],
    ["Carnival Karaoke", "Lake Balboa", 34.2015, -118.5168, 2],
    ["Astro Karaoke", "Torrance", 33.8728, -118.317, 2],
  ],
  "escape-room": [
    ["Hatch Escapes", "Arlington Heights", 34.0393, -118.3203, 3],
    ["Maze Rooms", "Culver City", 34.0032, -118.4079, 2],
  ],
  "roller-skating": [
    ["Moonlight Rollerway", "Glendale", 34.1447, -118.2702, 2],
    ["Venice Beach Skate Dance Plaza", "Venice", 33.9874, -118.475, 0],
    ["Sunshine Skate Center", "Inglewood", 33.9485, -118.3425, 2],
  ],
  "ice-skating": [
    ["Pasadena Ice Skating Center", "Pasadena", 34.1435, -118.1434, 2],
    ["Frost on Fifth", "Santa Monica", 34.018, -118.4957, 2],
  ],
  climbing: [
    ["LA Boulders", "Arts District", 34.039, -118.2345, 2],
    ["Cliffs of Id", "Culver City", 34.0331, -118.3708, 2],
  ],
  archery: [
    ["Rancho Park Archery Range", "Cheviot Hills", 34.0467, -118.4082, 0],
    ["Pasadena Roving Archers", "Pasadena", 34.1383, -118.166, 1],
  ],
  "ferris-wheel": [
    ["Pacific Wheel", "Santa Monica", 34.0085, -118.4977, 1],
  ],
  "claw-machines": [
    ["Kiddleton", "Little Tokyo", 34.0486, -118.2402, 1],
    ["Kiddleton", "Culver City", 33.9865, -118.3941, 1],
  ],
  pottery: [
    ["Throw Clay LA", "Downtown", 34.0423, -118.2594, 3],
    ["Good Dirt LA", "Del Rey", 33.9926, -118.4233, 3],
  ],
  "paint-and-sip": [
    ["Demi Lauren Studios", "Pico-Union", 34.0443, -118.2858, 3],
    ["PAINT:LAB", "Santa Monica", 34.0231, -118.4841, 3],
  ],
  "candle-making": [
    ["Cantrip Candles", "East Hollywood", 34.0911, -118.3079, 3],
    ["Sea Love", "Old Pasadena", 34.1455, -118.1498, 3],
  ],
  "dance-class": [
    ["3rd Street Dance", "Beverly Grove", 34.0734, -118.3787, 2],
    ["Heartbeat House", "Atwater Village", 34.1149, -118.2503, 2],
  ],
  "photo-booth": [
    ["Photo Booth Museum", "Silver Lake", 34.0917, -118.2793, 1],
    ["Photoism", "Koreatown", 34.0552, -118.3084, 1],
    ["Tiny's Hi-Dive", "West LA", 34.0297, -118.45, 1],
    ["Alex's Bar", "Long Beach", 33.7827, -118.1576, 1],
  ],
  movie: [
    ["Vista Theater", "Los Feliz", 34.0984, -118.2869, 1],
    ["The Culver Theater", "Culver City", 34.0231, -118.3941, 1],
    ["New Beverly Cinema", "Fairfax", 34.0761, -118.3462, 1],
    ["Laemmle NoHo 7", "North Hollywood", 34.1659, -118.375, 1],
    ["Art Theatre", "Long Beach", 33.7718, -118.1672, 1],
  ],
  "live-music": [
    ["The Echo", "Echo Park", 34.0777, -118.2601, 2],
    ["McCabe's Guitar Shop", "Santa Monica", 34.026, -118.4576, 2],
    ["The Troubadour", "West Hollywood", 34.0816, -118.3894, 2],
    ["The Baked Potato", "Studio City", 34.1366, -118.3632, 2],
  ],
  comedy: [
    ["Dynasty Typewriter", "Westlake", 34.0604, -118.2807, 2],
    ["Westside Comedy Theater", "Santa Monica", 34.0168, -118.4967, 1],
    ["Comedy & Magic Club", "Hermosa Beach", 33.8608, -118.3998, 2],
    ["The Comedy Store", "West Hollywood", 34.0951, -118.3737, 2],
  ],
  theater: [
    ["Ahmanson Theatre", "Downtown", 34.0581, -118.2473, 3],
    ["Kirk Douglas Theatre", "Culver City", 34.0216, -118.397, 2],
  ],
  jazz: [
    ["Blue Note Los Angeles", "Hollywood", 34.0977, -118.3287, 2],
    ["The World Stage", "Leimert Park", 34.0053, -118.3318, 1],
  ],
  "outdoor-movie": [
    ["Rooftop Cinema Club DTLA", "Downtown", 34.0439, -118.2578, 2],
    ["Rooftop Cinema Club Hollywood", "Hollywood", 34.1018, -118.3414, 2],
  ],
  "magic-show": [
    ["Black Rabbit Rose", "Hollywood", 34.1018, -118.3322, 3],
  ],
  "drag-show": [
    ["Precinct DTLA", "Downtown", 34.0498, -118.2493, 1],
    ["Micky's", "West Hollywood", 34.0855, -118.3838, 1],
  ],
  "go-dancing": [
    ["Catch One", "Arlington Heights", 34.0478, -118.3241, 2],
    ["Los Globos", "Silver Lake", 34.0839, -118.2743, 1],
  ],
  bookstore: [
    ["Skylight Books", "Los Feliz", 34.1042, -118.2916, 1],
    ["Village Well Books & Coffee", "Culver City", 34.0208, -118.3961, 1],
    ["The Last Bookstore", "Downtown", 34.0477, -118.2498, 1],
    ["Book Soup", "West Hollywood", 34.0907, -118.3838, 1],
  ],
  museum: [
    ["The Broad", "Downtown", 34.0545, -118.2506, 0],
    ["LACMA", "Miracle Mile", 34.0633, -118.3592, 2],
  ],
  gallery: [
    ["Hauser & Wirth", "Arts District", 34.0463, -118.2349, 0],
    ["David Kordansky Gallery", "Mid-City", 34.0543, -118.3431, 0],
  ],
  thrift: [
    ["Jet Rag", "Hollywood", 34.0858, -118.3443, 1],
    ["The Bearded Beagle", "Highland Park", 34.1102, -118.1914, 1],
  ],
  records: [
    ["Amoeba Music", "Hollywood", 34.1015, -118.325, 1],
    ["Permanent Records Roadhouse", "Cypress Park", 34.1009, -118.2351, 1],
  ],
  plants: [
    ["Plant Material", "Glassell Park", 34.1137, -118.2361, 1],
  ],
  "flea-market": [
    ["Melrose Trading Post", "Fairfax", 34.082, -118.3599, 1],
    ["Rose Bowl Flea Market", "Pasadena", 34.1611, -118.1681, 1],
  ],
  "farmers-market": [
    ["Hollywood Farmers' Market", "Hollywood", 34.0997, -118.3285, 1],
    ["Santa Monica Downtown Farmers Market", "Santa Monica", 34.0166, -118.4982, 1],
  ],
  aquarium: [
    ["California Science Center", "Exposition Park", 34.016, -118.2863, 0],
    ["Aquarium of the Pacific", "Long Beach", 33.7622, -118.1969, 2],
  ],
  zoo: [
    ["Los Angeles Zoo", "Griffith Park", 34.1481, -118.2839, 2],
  ],
  garden: [
    ["UCLA Mathias Botanical Garden", "Westwood", 34.0658, -118.4412, 0],
    ["The Huntington", "San Marino", 34.1282, -118.1145, 2],
  ],
  planetarium: [
    ["Griffith Observatory planetarium", "Griffith Park", 34.1183, -118.3003, 1],
    ["SMC Planetarium", "Santa Monica", 34.0168, -118.4707, 1],
    ["LA Valley College Planetarium", "Valley Glen", 34.1757, -118.4208, 1],
  ],
  "street-art": [
    ["Venice Art Walls", "Venice", 33.9864, -118.4749, 0],
    ["Arts District murals", "Arts District", 34.0447, -118.2353, 0],
  ],
  library: [
    ["Los Angeles Central Library", "Downtown", 34.0503, -118.255, 0],
    ["Santa Monica Library", "Santa Monica", 34.0185, -118.4934, 0],
  ],
  "cat-cafe": [
    ["Little Lions Social Club", "Arts District", 34.0349, -118.2313, 2],
    ["CatCafe Lounge", "Venice", 33.9803, -118.4653, 2],
  ],
  sunset: [
    ["Baldwin Hills Scenic Overlook", "Culver City", 34.0178, -118.3818, 0],
    ["Barnsdall Art Park", "East Hollywood", 34.1004, -118.2942, 0],
  ],
  stargazing: [
    ["Griffith Observatory", "Griffith Park", 34.1183, -118.3003, 0],
  ],
  "scenic-drive": [
    ["Mulholland Drive overlook", "Hollywood Hills", 34.1164, -118.3421, 0],
  ],
  hike: [
    ["Runyon Canyon Park", "Hollywood", 34.1103, -118.3504, 0],
    ["Ernest E. Debs Regional Park", "Montecito Heights", 34.096, -118.1937, 0],
  ],
  beach: [
    ["Venice Beach", "Venice", 33.9864, -118.4754, 0],
    ["Santa Monica State Beach", "Santa Monica", 34.015, -118.5017, 0],
  ],
  "bike-ride": [
    ["Marvin Braude Bike Trail", "Venice", 33.9794, -118.4666, 2],
    ["LA River bike path", "Frogtown", 34.107, -118.2473, 1],
  ],
  "swan-boats": [
    ["Echo Park Lake", "Echo Park", 34.0731, -118.2603, 1],
  ],
  picnic: [
    ["Vista Hermosa Natural Park", "Echo Park", 34.0617, -118.257, 0],
    ["Palisades Park", "Santa Monica", 34.0231, -118.5095, 0],
    ["Barnsdall Art Park", "East Hollywood", 34.1004, -118.2946, 0],
    ["Bluff Park", "Long Beach", 33.7627, -118.162, 0],
  ],
  kites: [
    ["Los Angeles State Historic Park", "Chinatown", 34.0661, -118.2344, 0],
  ],
  "tide-pools": [
    ["Point Fermin tide pools", "San Pedro", 33.7113, -118.2855, 0],
  ],
  yoga: [
    ["Grand Park yoga", "Downtown", 34.0567, -118.2473, 0],
    ["Center for Yoga LA", "Larchmont", 34.0756, -118.3235, 2],
  ],
  spa: [
    ["Wi Spa", "Koreatown", 34.0607, -118.2828, 2],
  ],
  sauna: [
    ["Teddy's Hot House", "Venice", 33.9957, -118.4565, 2],
    ["Voda Spa", "West Hollywood", 34.0905, -118.3576, 3],
  ],
  "christmas-market": [
    ["Olvera Street", "Downtown", 34.0571, -118.2382, 0],
    ["CRAFTED at the Port of Los Angeles", "San Pedro", 33.7278, -118.2795, 0],
  ],
  "christmas-lights": [
    ["L.A. Zoo Lights", "Griffith Park", 34.1481, -118.2839, 2],
    ["The Grove", "Fairfax", 34.072, -118.3575, 0],
  ],
};

/** What the demo knows for an idea. Empty for the ones only the real search can find. */
export function samplePlaces(id: string): Venue[] {
  return (PLACES[id] ?? []).map(([name, area, lat, lng, price], index) => ({
    id: `sample-${id}-${index + 1}`,
    name,
    address: area,
    // No made-up stars: zero means we don't know, and nothing is shown.
    rating: 0,
    priceLevel: Math.max(1, price) as 1 | 2 | 3,
    lat,
    lng,
  }));
}

// Shared Geo, Google Maps Link Resolver, Kenya Town->County & Town-Center GPS Lookup, SSRF-Safe Web Fetcher
const dns = require('dns').promises;
const net = require('net');

// ~200 Kenyan Towns, Trading Centers & Estates -> Official County
const KENYA_TOWN_COUNTY_MAP = {
  // Lamu County
  'hindi': 'Lamu County',
  'lamu': 'Lamu County',
  'lamu town': 'Lamu County',
  'shela': 'Lamu County',
  'mokowe': 'Lamu County',
  'mpeketoni': 'Lamu County',
  'kiunga': 'Lamu County',
  'faza': 'Lamu County',
  'witu': 'Lamu County',
  'patte': 'Lamu County',
  'pate': 'Lamu County',

  // Mombasa County
  'mombasa': 'Mombasa County',
  'nyali': 'Mombasa County',
  'bamburi': 'Mombasa County',
  'shanzu': 'Mombasa County',
  'likoni': 'Mombasa County',
  'changamwe': 'Mombasa County',
  'kisauni': 'Mombasa County',
  'tudor': 'Mombasa County',
  'mvita': 'Mombasa County',
  'kongowea': 'Mombasa County',
  'jomvu': 'Mombasa County',

  // Kwale County
  'diani': 'Kwale County',
  'diani beach': 'Kwale County',
  'ukunda': 'Kwale County',
  'kwale': 'Kwale County',
  'msambweni': 'Kwale County',
  'lunga lunga': 'Kwale County',
  'shimoni': 'Kwale County',
  'tiwi': 'Kwale County',
  'kinango': 'Kwale County',

  // Kilifi County
  'kilifi': 'Kilifi County',
  'malindi': 'Kilifi County',
  'watamu': 'Kilifi County',
  'mtwapa': 'Kilifi County',
  'mariakani': 'Kilifi County',
  'mazeras': 'Kilifi County',
  'kaloleni': 'Kilifi County',
  'kikambala': 'Kilifi County',
  'vipingo': 'Kilifi County',
  'takaungu': 'Kilifi County',
  'magarini': 'Kilifi County',
  'gongoni': 'Kilifi County',

  // Tana River County
  'hola': 'Tana River County',
  'garsen': 'Tana River County',
  'bura': 'Tana River County',
  'madogo': 'Tana River County',

  // Taita-Taveta County
  'voi': 'Taita-Taveta County',
  'taveta': 'Taita-Taveta County',
  'wundanyi': 'Taita-Taveta County',
  'mwatate': 'Taita-Taveta County',
  'maungu': 'Taita-Taveta County',

  // Nairobi County
  'nairobi': 'Nairobi County',
  'westlands': 'Nairobi County',
  'kilimani': 'Nairobi County',
  'karen': 'Nairobi County',
  'kasarani': 'Nairobi County',
  'embakasi': 'Nairobi County',
  'langata': 'Nairobi County',
  'kileleshwa': 'Nairobi County',
  'lavington': 'Nairobi County',
  'runda': 'Nairobi County',
  'gigiri': 'Nairobi County',
  'south b': 'Nairobi County',
  'south c': 'Nairobi County',
  'eastleigh': 'Nairobi County',
  'donholm': 'Nairobi County',
  'buruburu': 'Nairobi County',
  'umoja': 'Nairobi County',
  'roysambu': 'Nairobi County',
  'kahawa': 'Nairobi County',
  'kahawa west': 'Nairobi County',
  'utawala': 'Nairobi County',
  'upper hill': 'Nairobi County',
  'parklands': 'Nairobi County',
  'kawangware': 'Nairobi County',
  'kibera': 'Nairobi County',
  'zimmerman': 'Nairobi County',

  // Kiambu County
  'kiambu': 'Kiambu County',
  'thika': 'Kiambu County',
  'ruiru': 'Kiambu County',
  'ruaka': 'Kiambu County',
  'kikuyu': 'Kiambu County',
  'limuru': 'Kiambu County',
  'juja': 'Kiambu County',
  'kinoo': 'Kiambu County',
  'banana': 'Kiambu County',
  'karuri': 'Kiambu County',
  'githunguri': 'Kiambu County',
  'gatundu': 'Kiambu County',
  'kabete': 'Kiambu County',
  'tigoni': 'Kiambu County',
  'kiambutown': 'Kiambu County',
  'kahawa sukari': 'Kiambu County',
  'membley': 'Kiambu County',

  // Kajiado County
  'kajiado': 'Kajiado County',
  'kitengela': 'Kajiado County',
  'ongata rongai': 'Kajiado County',
  'rongai': 'Kajiado County',
  'ngong': 'Kajiado County',
  'kiserian': 'Kajiado County',
  'namanga': 'Kajiado County',
  'bissil': 'Kajiado County',
  'loitokitok': 'Kajiado County',
  'isinya': 'Kajiado County',

  // Machakos County
  'machakos': 'Machakos County',
  'athi river': 'Machakos County',
  'mlolongo': 'Machakos County',
  'syokimau': 'Machakos County',
  'kangundo': 'Machakos County',
  'tala': 'Machakos County',
  'matuu': 'Machakos County',
  'joska': 'Machakos County',
  'kamulu': 'Machakos County',

  // Makueni County
  'wote': 'Makueni County',
  'mtito andei': 'Makueni County',
  'emali': 'Makueni County',
  'makindu': 'Makueni County',
  'kibwezi': 'Makueni County',
  'sultan hamud': 'Makueni County',

  // Kitui County
  'kitui': 'Kitui County',
  'mwingi': 'Kitui County',
  'mutomo': 'Kitui County',

  // Nakuru County
  'nakuru': 'Nakuru County',
  'naivasha': 'Nakuru County',
  'gilgil': 'Nakuru County',
  'molo': 'Nakuru County',
  'njoro': 'Nakuru County',
  'subukia': 'Nakuru County',
  'salgaa': 'Nakuru County',
  'mai mahiu': 'Nakuru County',

  // Uasin Gishu County
  'eldoret': 'Uasin Gishu County',
  'turbo': 'Uasin Gishu County',
  'burnt forest': 'Uasin Gishu County',
  'ziwa': 'Uasin Gishu County',
  'moiben': 'Uasin Gishu County',

  // Kisumu County
  'kisumu': 'Kisumu County',
  'ahero': 'Kisumu County',
  'maseno': 'Kisumu County',
  'muhoroni': 'Kisumu County',
  'kondele': 'Kisumu County',
  'milimani': 'Kisumu County',

  // Nyeri County
  'nyeri': 'Nyeri County',
  'karatina': 'Nyeri County',
  'othaya': 'Nyeri County',
  'naro moru': 'Nyeri County',
  'mweiga': 'Nyeri County',
  'chaka': 'Nyeri County',

  // Kirinyaga County
  'kerugoya': 'Kirinyaga County',
  'kutus': 'Kirinyaga County',
  'sagana': 'Kirinyaga County',
  'mwea': 'Kirinyaga County',
  'wanguru': 'Kirinyaga County',

  // Murang'a County
  'muranga': "Murang'a County",
  "murang'a": "Murang'a County",
  'kenol': "Murang'a County",
  'makuyu': "Murang'a County",
  'maragua': "Murang'a County",
  'kangema': "Murang'a County",

  // Nyandarua County
  'ol kalou': 'Nyandarua County',
  'engineer': 'Nyandarua County',
  'njabini': 'Nyandarua County',

  // Laikipia County
  'nanyuki': 'Laikipia County',
  'nyahururu': 'Laikipia County',
  'rumuruti': 'Laikipia County',
  'dol dol': 'Laikipia County',

  // Meru & Tharaka-Nithi
  'meru': 'Meru County',
  'maua': 'Meru County',
  'nkubu': 'Meru County',
  'timau': 'Meru County',
  'makutano': 'Meru County',
  'chuka': 'Tharaka-Nithi County',
  'kathwana': 'Tharaka-Nithi County',
  'marimanti': 'Tharaka-Nithi County',

  // Embu County
  'embu': 'Embu County',
  'runyenjes': 'Embu County',
  'siakago': 'Embu County',

  // North Eastern
  'garissa': 'Garissa County',
  'dadaab': 'Garissa County',
  'wajir': 'Wajir County',
  'mandera': 'Mandera County',
  'marsabit': 'Marsabit County',
  'moyale': 'Marsabit County',
  'isiolo': 'Isiolo County',

  // Rift Valley North/South
  'kitale': 'Trans-Nzoia County',
  'kapsabet': 'Nandi County',
  'nandi hills': 'Nandi County',
  'iten': 'Elgeyo-Marakwet County',
  'kabarnet': 'Baringo County',
  'eldama ravine': 'Baringo County',
  'marigat': 'Baringo County',
  'kapenguria': 'West Pokot County',
  'makutano west pokot': 'West Pokot County',
  'lodwar': 'Turkana County',
  'kakuma': 'Turkana County',
  'maralal': 'Samburu County',
  'kericho': 'Kericho County',
  'litein': 'Kericho County',
  'londiani': 'Kericho County',
  'bomet': 'Bomet County',
  'sotik': 'Bomet County',
  'narok': 'Narok County',
  'kilgoris': 'Narok County',

  // Western Kenya
  'kakamega': 'Kakamega County',
  'mumias': 'Kakamega County',
  'malava': 'Kakamega County',
  'bungoma': 'Bungoma County',
  'webuye': 'Bungoma County',
  'kimilili': 'Bungoma County',
  'busia': 'Busia County',
  'malaba': 'Busia County',
  'vihiga': 'Vihiga County',
  'mbale': 'Vihiga County',
  'luanda': 'Vihiga County',

  // Nyanza
  'siaya': 'Siaya County',
  'bondo': 'Siaya County',
  'ugunja': 'Siaya County',
  'homa bay': 'Homa Bay County',
  'homabay': 'Homa Bay County',
  'mbita': 'Homa Bay County',
  'oyugis': 'Homa Bay County',
  'kendu bay': 'Homa Bay County',
  'migori': 'Migori County',
  'kehancha': 'Migori County',
  'awendo': 'Migori County',
  'rongo': 'Migori County',
  'kisii': 'Kisii County',
  'suneka': 'Kisii County',
  'ogembo': 'Kisii County',
  'nyamira': 'Nyamira County',
  'keroka': 'Nyamira County'
};

// Verified Town-Center GPS Coordinates for automatic fallback when no exact shop pin is provided
const KENYA_TOWN_CENTER_COORDS = {
  // Lamu County
  'hindi': { lat: -2.176789, lng: 40.814631 },
  'lamu': { lat: -2.271690, lng: 40.902010 },
  'lamu town': { lat: -2.271690, lng: 40.902010 },
  'shela': { lat: -2.293200, lng: 40.912500 },
  'mokowe': { lat: -2.238900, lng: 40.858800 },
  'mpeketoni': { lat: -2.388600, lng: 40.697400 },
  'witu': { lat: -2.389400, lng: 40.438400 },
  'kiunga': { lat: -1.747800, lng: 41.488800 },
  'faza': { lat: -2.052800, lng: 41.110300 },
  // Coast
  'mombasa': { lat: -4.043477, lng: 39.668206 },
  'nyali': { lat: -4.027300, lng: 39.711500 },
  'bamburi': { lat: -3.987700, lng: 39.726100 },
  'shanzu': { lat: -3.956200, lng: 39.754300 },
  'likoni': { lat: -4.084600, lng: 39.661500 },
  'changamwe': { lat: -4.025800, lng: 39.619400 },
  'diani': { lat: -4.294300, lng: 39.591900 },
  'diani beach': { lat: -4.294300, lng: 39.591900 },
  'ukunda': { lat: -4.287500, lng: 39.566100 },
  'kwale': { lat: -4.173700, lng: 39.452100 },
  'msambweni': { lat: -4.466600, lng: 39.483300 },
  'lunga lunga': { lat: -4.554200, lng: 39.124300 },
  'kilifi': { lat: -3.630450, lng: 39.849920 },
  'malindi': { lat: -3.219186, lng: 40.116944 },
  'watamu': { lat: -3.354700, lng: 40.017600 },
  'mtwapa': { lat: -3.949800, lng: 39.747800 },
  'mariakani': { lat: -3.862600, lng: 39.474600 },
  'vipingo': { lat: -3.816700, lng: 39.816700 },
  'hola': { lat: -1.499400, lng: 40.033400 },
  'garsen': { lat: -2.275600, lng: 40.112500 },
  'voi': { lat: -3.396050, lng: 38.556090 },
  'taveta': { lat: -3.398700, lng: 37.683400 },
  'wundanyi': { lat: -3.398200, lng: 38.360700 },
  // Nairobi & Metro
  'nairobi': { lat: -1.286389, lng: 36.817223 },
  'westlands': { lat: -1.267300, lng: 36.811000 },
  'kilimani': { lat: -1.289600, lng: 36.783000 },
  'karen': { lat: -1.319200, lng: 36.706800 },
  'kasarani': { lat: -1.221900, lng: 36.896500 },
  'embakasi': { lat: -1.316700, lng: 36.894300 },
  'langata': { lat: -1.347200, lng: 36.759200 },
  'kileleshwa': { lat: -1.281800, lng: 36.777100 },
  'lavington': { lat: -1.279700, lng: 36.767600 },
  'runda': { lat: -1.213300, lng: 36.813000 },
  'gigiri': { lat: -1.233300, lng: 36.809000 },
  'south b': { lat: -1.310600, lng: 36.835800 },
  'south c': { lat: -1.320400, lng: 36.827300 },
  'eastleigh': { lat: -1.273700, lng: 36.849200 },
  'donholm': { lat: -1.296100, lng: 36.893500 },
  'buruburu': { lat: -1.284900, lng: 36.880900 },
  'umoja': { lat: -1.279200, lng: 36.894200 },
  'roysambu': { lat: -1.218800, lng: 36.886300 },
  'kahawa': { lat: -1.186900, lng: 36.931700 },
  'kahawa west': { lat: -1.183100, lng: 36.906100 },
  'utawala': { lat: -1.284700, lng: 36.960100 },
  'upper hill': { lat: -1.299500, lng: 36.815200 },
  'parklands': { lat: -1.262400, lng: 36.818400 },
  'kawangware': { lat: -1.285600, lng: 36.744400 },
  'zimmerman': { lat: -1.209700, lng: 36.895900 },
  'kiambu': { lat: -1.171390, lng: 36.835560 },
  'thika': { lat: -1.033260, lng: 37.069330 },
  'ruiru': { lat: -1.145850, lng: 36.960450 },
  'ruaka': { lat: -1.208700, lng: 36.783400 },
  'kikuyu': { lat: -1.246300, lng: 36.663200 },
  'limuru': { lat: -1.106600, lng: 36.642600 },
  'juja': { lat: -1.100300, lng: 37.013800 },
  'kinoo': { lat: -1.254300, lng: 36.690100 },
  'karuri': { lat: -1.199500, lng: 36.745800 },
  'githunguri': { lat: -1.058600, lng: 36.777900 },
  'kajiado': { lat: -1.852380, lng: 36.776830 },
  'kitengela': { lat: -1.472800, lng: 36.956200 },
  'ongata rongai': { lat: -1.396400, lng: 36.759500 },
  'rongai': { lat: -1.396400, lng: 36.759500 },
  'ngong': { lat: -1.361200, lng: 36.656200 },
  'kiserian': { lat: -1.425600, lng: 36.685200 },
  'namanga': { lat: -2.543200, lng: 36.791800 },
  'loitokitok': { lat: -2.927700, lng: 37.508200 },
  'machakos': { lat: -1.517680, lng: 37.263410 },
  'athi river': { lat: -1.456300, lng: 36.978300 },
  'mlolongo': { lat: -1.390500, lng: 36.942600 },
  'syokimau': { lat: -1.366900, lng: 36.915400 },
  'tala': { lat: -1.269800, lng: 37.326400 },
  'kangundo': { lat: -1.298000, lng: 37.348100 },
  'wote': { lat: -1.780800, lng: 37.628800 },
  'mtito andei': { lat: -2.688900, lng: 38.166700 },
  'emali': { lat: -2.078900, lng: 37.472100 },
  'kitui': { lat: -1.366960, lng: 38.010560 },
  'mwingi': { lat: -0.934400, lng: 38.060000 },
  // Central & Mt Kenya
  'nyeri': { lat: -0.420130, lng: 36.947590 },
  'karatina': { lat: -0.483200, lng: 37.127400 },
  'naro moru': { lat: -0.163600, lng: 37.017700 },
  'kerugoya': { lat: -0.498870, lng: 37.280310 },
  'kutus': { lat: -0.573600, lng: 37.326000 },
  'sagana': { lat: -0.669400, lng: 37.204400 },
  'mwea': { lat: -0.684400, lng: 37.362700 },
  'muranga': { lat: -0.721040, lng: 37.152590 },
  "murang'a": { lat: -0.721040, lng: 37.152590 },
  'kenol': { lat: -0.937100, lng: 37.118900 },
  'ol kalou': { lat: -0.264300, lng: 36.378800 },
  'nanyuki': { lat: 0.016670, lng: 37.072830 },
  'nyahururu': { lat: 0.036500, lng: 36.364600 },
  'meru': { lat: 0.046260, lng: 37.655870 },
  'maua': { lat: 0.233300, lng: 37.933300 },
  'chuka': { lat: -0.333300, lng: 37.650000 },
  'embu': { lat: -0.531120, lng: 37.450610 },
  // Rift Valley, Western, Nyanza & North
  'nakuru': { lat: -0.303099, lng: 36.080026 },
  'naivasha': { lat: -0.716670, lng: 36.433330 },
  'gilgil': { lat: -0.498100, lng: 36.322800 },
  'molo': { lat: -0.248500, lng: 35.731900 },
  'njoro': { lat: -0.329200, lng: 35.943600 },
  'eldoret': { lat: 0.514277, lng: 35.269780 },
  'kisumu': { lat: -0.091702, lng: 34.767956 },
  'kitale': { lat: 1.015720, lng: 35.006220 },
  'kapsabet': { lat: 0.203870, lng: 35.105000 },
  'iten': { lat: 0.673000, lng: 35.508200 },
  'kabarnet': { lat: 0.491940, lng: 35.743030 },
  'kapenguria': { lat: 1.238890, lng: 35.111940 },
  'lodwar': { lat: 3.119110, lng: 35.597270 },
  'maralal': { lat: 1.096800, lng: 36.698000 },
  'kericho': { lat: -0.367740, lng: 35.283140 },
  'bomet': { lat: -0.781290, lng: 35.341560 },
  'narok': { lat: -1.078290, lng: 35.860120 },
  'kakamega': { lat: 0.282730, lng: 34.751860 },
  'mumias': { lat: 0.334740, lng: 34.487960 },
  'bungoma': { lat: 0.563500, lng: 34.560550 },
  'webuye': { lat: 0.616670, lng: 34.766670 },
  'busia': { lat: 0.460800, lng: 34.111500 },
  'vihiga': { lat: 0.076800, lng: 34.722200 },
  'mbale': { lat: 0.083300, lng: 34.722800 },
  'siaya': { lat: 0.061160, lng: 34.288230 },
  'bondo': { lat: -0.098600, lng: 34.280900 },
  'homa bay': { lat: -0.527310, lng: 34.457140 },
  'homabay': { lat: -0.527310, lng: 34.457140 },
  'migori': { lat: -1.063430, lng: 34.473130 },
  'kisii': { lat: -0.681740, lng: 34.766660 },
  'nyamira': { lat: -0.563330, lng: 34.935830 },
  'garissa': { lat: -0.453230, lng: 39.646010 },
  'wajir': { lat: 1.747100, lng: 40.057320 },
  'mandera': { lat: 3.937260, lng: 41.856880 },
  'marsabit': { lat: 2.328400, lng: 37.989900 },
  'moyale': { lat: 3.526600, lng: 39.056100 },
  'isiolo': { lat: 0.354620, lng: 37.582180 }
};

const KENYA_COUNTY_CENTER_COORDS = {
  'lamu': { lat: -2.271690, lng: 40.902010 },
  'mombasa': { lat: -4.043477, lng: 39.668206 },
  'kwale': { lat: -4.173700, lng: 39.452100 },
  'kilifi': { lat: -3.630450, lng: 39.849920 },
  'tana river': { lat: -1.499400, lng: 40.033400 },
  'taita-taveta': { lat: -3.396050, lng: 38.556090 },
  'nairobi': { lat: -1.286389, lng: 36.817223 },
  'kiambu': { lat: -1.171390, lng: 36.835560 },
  'kajiado': { lat: -1.852380, lng: 36.776830 },
  'machakos': { lat: -1.517680, lng: 37.263410 },
  'makueni': { lat: -1.780800, lng: 37.628800 },
  'kitui': { lat: -1.366960, lng: 38.010560 },
  'nakuru': { lat: -0.303099, lng: 36.080026 },
  'uasin gishu': { lat: 0.514277, lng: 35.269780 },
  'kisumu': { lat: -0.091702, lng: 34.767956 },
  'nyeri': { lat: -0.420130, lng: 36.947590 },
  'kirinyaga': { lat: -0.498870, lng: 37.280310 },
  "murang'a": { lat: -0.721040, lng: 37.152590 },
  'nyandarua': { lat: -0.264300, lng: 36.378800 },
  'laikipia': { lat: 0.016670, lng: 37.072830 },
  'meru': { lat: 0.046260, lng: 37.655870 },
  'tharaka-nithi': { lat: -0.333300, lng: 37.650000 },
  'embu': { lat: -0.531120, lng: 37.450610 },
  'garissa': { lat: -0.453230, lng: 39.646010 },
  'wajir': { lat: 1.747100, lng: 40.057320 },
  'mandera': { lat: 3.937260, lng: 41.856880 },
  'marsabit': { lat: 2.328400, lng: 37.989900 },
  'isiolo': { lat: 0.354620, lng: 37.582180 },
  'trans-nzoia': { lat: 1.015720, lng: 35.006220 },
  'nandi': { lat: 0.203870, lng: 35.105000 },
  'elgeyo-marakwet': { lat: 0.673000, lng: 35.508200 },
  'baringo': { lat: 0.491940, lng: 35.743030 },
  'west pokot': { lat: 1.238890, lng: 35.111940 },
  'turkana': { lat: 3.119110, lng: 35.597270 },
  'samburu': { lat: 1.096800, lng: 36.698000 },
  'kericho': { lat: -0.367740, lng: 35.283140 },
  'bomet': { lat: -0.781290, lng: 35.341560 },
  'narok': { lat: -1.078290, lng: 35.860120 },
  'kakamega': { lat: 0.282730, lng: 34.751860 },
  'bungoma': { lat: 0.563500, lng: 34.560550 },
  'busia': { lat: 0.460800, lng: 34.111500 },
  'vihiga': { lat: 0.076800, lng: 34.722200 },
  'siaya': { lat: 0.061160, lng: 34.288230 },
  'homa bay': { lat: -0.527310, lng: 34.457140 },
  'migori': { lat: -1.063430, lng: 34.473130 },
  'kisii': { lat: -0.681740, lng: 34.766660 },
  'nyamira': { lat: -0.563330, lng: 34.935830 }
};

const ALLOWED_GOOGLE_MAP_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'g.co',
  'maps.google.com',
  'www.google.com',
  'google.com',
  'maps.google.co.ke',
  'www.google.co.ke',
  'share.google',
  'consent.google.com'
]);

const KENYA_BOUNDS = {
  minLat: -5.2,
  maxLat: 5.5,
  minLng: 33.5,
  maxLng: 42.2
};

function isHindiLocation(locationText) {
  return /\bhindi\b/i.test(String(locationText || ''));
}

function lookupKenyaCounty(locationText) {
  const raw = String(locationText || '').trim();
  if (!raw) return '';
  if (isHindiLocation(raw)) return 'Lamu County';

  const normalized = raw
    .toLowerCase()
    .replace(/\btown\b|\bkenya\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (KENYA_TOWN_COUNTY_MAP[normalized]) {
    return KENYA_TOWN_COUNTY_MAP[normalized];
  }

  for (const [townKey, county] of Object.entries(KENYA_TOWN_COUNTY_MAP)) {
    if (normalized === townKey || new RegExp(`\\b${townKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(normalized)) {
      return county;
    }
  }
  return '';
}

function lookupKenyaTownCenter(locationText, countyText = '') {
  const raw = String(locationText || '').trim();
  if (isHindiLocation(raw)) {
    return { ...KENYA_TOWN_CENTER_COORDS['hindi'], matchedPlace: 'Hindi, Lamu County' };
  }

  const normalized = raw
    .toLowerCase()
    .replace(/\btown\b|\bkenya\b|\bcounty\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (normalized && KENYA_TOWN_CENTER_COORDS[normalized]) {
    return { ...KENYA_TOWN_CENTER_COORDS[normalized], matchedPlace: raw };
  }

  if (normalized) {
    for (const [townKey, coords] of Object.entries(KENYA_TOWN_CENTER_COORDS)) {
      if (new RegExp(`\\b${townKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(normalized)) {
        return { ...coords, matchedPlace: townKey };
      }
    }
  }

  const countyClean = String(countyText || lookupKenyaCounty(raw) || '')
    .toLowerCase()
    .replace(/\bcounty\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (countyClean && KENYA_COUNTY_CENTER_COORDS[countyClean]) {
    return { ...KENYA_COUNTY_CENTER_COORDS[countyClean], matchedPlace: `${countyClean} county center` };
  }

  return null;
}

function isWithinKenyaBounds(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= KENYA_BOUNDS.minLat &&
    lat <= KENYA_BOUNDS.maxLat &&
    lng >= KENYA_BOUNDS.minLng &&
    lng <= KENYA_BOUNDS.maxLng
  );
}
// Unlimited Kenyan town geocoder: local verified map -> Firestore cache -> free OpenStreetMap Nominatim (Kenya-locked) -> county center
function slugifyTownKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\btown\b|\bkenya\b|\bcounty\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

async function resolveKenyaTownCenterAsync(locationText, countyText = '', db = null) {
  const raw = String(locationText || '').trim();
  if (!raw) return null;

  // 1. Instant verified local map (exact Hindi guard + ~110 major Kenyan towns/estates)
  if (isHindiLocation(raw)) {
    return { ...KENYA_TOWN_CENTER_COORDS['hindi'], matchedPlace: 'Hindi, Lamu County', source: 'local_verified' };
  }
  const normalized = raw
    .toLowerCase()
    .replace(/\btown\b|\bkenya\b|\bcounty\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (normalized && KENYA_TOWN_CENTER_COORDS[normalized]) {
    return { ...KENYA_TOWN_CENTER_COORDS[normalized], matchedPlace: raw, source: 'local_verified' };
  }

  const townSlug = slugifyTownKey(raw);
  const countyClean = String(countyText || lookupKenyaCounty(raw) || '').trim();
  const cacheKey = slugifyTownKey(`${raw} ${countyClean}`) || townSlug;

  // 2. Permanent Firestore cache (lookup once ever per town)
  if (db && cacheKey) {
    try {
      const cached = await db.collection('townCoords').doc(cacheKey).get();
      if (cached.exists) {
        const d = cached.data() || {};
        const lat = Number(d.lat);
        const lng = Number(d.lng);
        if (isWithinKenyaBounds(lat, lng)) {
          return {
            lat: Math.round(lat * 1000000) / 1000000,
            lng: Math.round(lng * 1000000) / 1000000,
            matchedPlace: d.matchedPlace || raw,
            source: 'firestore_cache'
          };
        }
      }
    } catch (cacheErr) {
      console.warn('[resolveKenyaTownCenterAsync] cache read skipped:', cacheErr.message);
    }
  }

  // 3. Free OpenStreetMap Nominatim lookup (strictly locked to Kenya, no API key needed)
  try {
    const query = [raw, countyClean, 'Kenya'].filter(Boolean).join(', ');
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ke&q=${encodeURIComponent(query)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let resp;
    try {
      resp = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Kedirectory/1.0 (+https://kedirectory.co.ke; info@kedirectory.co.ke)',
          'Accept': 'application/json'
        },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (resp && resp.ok) {
      const arr = await resp.json();
      if (Array.isArray(arr) && arr[0]) {
        const lat = Number(arr[0].lat);
        const lng = Number(arr[0].lon);
        if (isWithinKenyaBounds(lat, lng)) {
          const roundedLat = Math.round(lat * 1000000) / 1000000;
          const roundedLng = Math.round(lng * 1000000) / 1000000;
          const matchedPlace = String(arr[0].display_name || raw).split(',').slice(0, 2).join(', ').trim();

          if (db && cacheKey) {
            db.collection('townCoords').doc(cacheKey).set({
              town: raw,
              county: countyClean,
              lat: roundedLat,
              lng: roundedLng,
              matchedPlace,
              source: 'osm_nominatim',
              updatedAt: new Date().toISOString()
            }, { merge: true }).catch(() => {});
          }

          return { lat: roundedLat, lng: roundedLng, matchedPlace, source: 'osm_nominatim' };
        }
      }
    }
  } catch (osmErr) {
    console.warn('[resolveKenyaTownCenterAsync] Nominatim lookup skipped:', osmErr.message);
  }

  // 4. Final fallback: town word match / county HQ center
  return lookupKenyaTownCenter(raw, countyClean);
}

// Guard against Google's default US server (Iowa us-central1) viewport center in HTML fallbacks
function isUsServerCenterFallback(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 40.5 && lat <= 42.6 &&
    lng >= -94.5 && lng <= -92.0
  );
}

function isValidCoordPair(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

function safeDecode(str) {
  try {
    return decodeURIComponent(str);
  } catch (e) {
    return str;
  }
}

function extractPlaceName(urlStr) {
  const placeMatch = String(urlStr || '').match(/\/maps\/place\/([^/@?]+)/i);
  if (placeMatch && placeMatch[1]) {
    try {
      const decoded = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
      if (decoded && !/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(decoded)) {
        return decoded.slice(0, 120);
      }
    } catch (e) {}
  }
  return '';
}

function parseGoogleMapsUrl(rawUrl, depth = 0) {
  const urlStr = String(rawUrl || '').trim();
  if (!urlStr || depth > 2) return null;

  try {
    const parsedObj = new URL(urlStr);
    const wrapped = parsedObj.searchParams.get('continue') || parsedObj.searchParams.get('url');
    if (wrapped && /google\./i.test(wrapped)) {
      const fromWrapped = parseGoogleMapsUrl(wrapped, depth + 1);
      if (fromWrapped) return fromWrapped;
    }
  } catch (e) {}

  const candidates = [urlStr, safeDecode(urlStr)];
  let lat = null;
  let lng = null;

  for (const s of candidates) {
    if (lat !== null && lng !== null) break;

    const pinMatch = s.match(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
    if (pinMatch) {
      const pLat = Number(pinMatch[1]);
      const pLng = Number(pinMatch[2]);
      if (isValidCoordPair(pLat, pLng)) { lat = pLat; lng = pLng; break; }
    }

    const pathPinMatch = s.match(/\/maps\/(?:search|place)\/(?:loc:)?(-?\d{1,3}(?:\.\d+)?)\s*(?:,|%2C)\s*(?:\+|%2B|%20|\s)*(-?\d{1,3}(?:\.\d+)?)/i);
    if (pathPinMatch) {
      const pLat = Number(pathPinMatch[1]);
      const pLng = Number(pathPinMatch[2]);
      if (isValidCoordPair(pLat, pLng)) { lat = pLat; lng = pLng; break; }
    }

    const qMatch = s.match(/[?&](?:q|ll|query|center|destination|sll)=(?:loc:)?(-?\d{1,3}(?:\.\d+)?)\s*(?:,|%2C)\s*(?:\+|%2B|%20|\s)*(-?\d{1,3}(?:\.\d+)?)/i);
    if (qMatch) {
      const pLat = Number(qMatch[1]);
      const pLng = Number(qMatch[2]);
      if (isValidCoordPair(pLat, pLng)) { lat = pLat; lng = pLng; break; }
    }

    const qPlusMatch = s.match(/[?&](?:q|ll|query|destination)=loc:(-?\d{1,3}(?:\.\d+)?)(?:\+|%2B|\s+)(-?\d{1,3}(?:\.\d+)?)/i);
    if (qPlusMatch) {
      const pLat = Number(qPlusMatch[1]);
      const pLng = Number(qPlusMatch[2]);
      if (isValidCoordPair(pLat, pLng)) { lat = pLat; lng = pLng; break; }
    }

    const atMatch = s.match(/@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
    if (atMatch) {
      const pLat = Number(atMatch[1]);
      const pLng = Number(atMatch[2]);
      if (isValidCoordPair(pLat, pLng)) { lat = pLat; lng = pLng; break; }
    }
  }

  if (!isValidCoordPair(lat, lng)) return null;

  return {
    lat: Math.round(lat * 1000000) / 1000000,
    lng: Math.round(lng * 1000000) / 1000000,
    suggestedName: extractPlaceName(urlStr)
  };
}

function isAllowedGoogleMapUrl(urlStr) {
  try {
    const parsed = new URL(String(urlStr || '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_GOOGLE_MAP_HOSTS.has(host) || host.endsWith('.google.com') || host.endsWith('.google.co.ke');
  } catch (e) {
    return false;
  }
}

function extractCoordsFromMapsHtml(html) {
  const raw = String(html || '');
  if (!raw) return null;

  let suggestedName = '';
  const titleMatch = raw.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (titleMatch && titleMatch[1]) {
    suggestedName = titleMatch[1].replace(/\s*[-·]\s*Google Maps.*$/i, '').trim().slice(0, 120);
  }

  const markerMatch = raw.match(/markers=[^"'&\s<>]*?(-?\d{1,3}\.\d{3,})(?:%2C|,)(\+|-|%2B)?(\d{1,3}\.\d{3,})/i);
  if (markerMatch) {
    const lat = Number(markerMatch[1]);
    const sign = markerMatch[2] === '-' ? -1 : 1;
    const lng = sign * Number(markerMatch[3]);
    if (isValidCoordPair(lat, lng) && !isUsServerCenterFallback(lat, lng)) {
      return {
        lat: Math.round(lat * 1000000) / 1000000,
        lng: Math.round(lng * 1000000) / 1000000,
        suggestedName: /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(suggestedName) ? '' : suggestedName
      };
    }
  }

  const metaTexts = [
    suggestedName,
    (raw.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) || [])[1] || ''
  ];
  for (const txt of metaTexts) {
    const m = String(txt || '').match(/(-?\d{1,3}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (isValidCoordPair(lat, lng) && !isUsServerCenterFallback(lat, lng)) {
        return { lat: Math.round(lat * 1000000) / 1000000, lng: Math.round(lng * 1000000) / 1000000, suggestedName: '' };
      }
    }
  }

  const embedMatches = raw.match(/https:\/\/(?:www\.)?google\.com\/maps\/[^"'\s<>\\]+/gi) || [];
  for (const u of embedMatches) {
    const parsed = parseGoogleMapsUrl(u.replace(/\\u0026/g, '&').replace(/&amp;/g, '&'));
    if (parsed && !isUsServerCenterFallback(parsed.lat, parsed.lng)) return parsed;
  }

  const metaCenter = raw.match(/center=(-?\d{1,3}\.\d{3,})(?:%2C|,)\s*(?:\+|%2B)?(-?\d{1,3}\.\d{3,})/i);
  if (metaCenter) {
    const lat = Number(metaCenter[1]);
    const lng = Number(metaCenter[2]);
    if (isValidCoordPair(lat, lng) && !isUsServerCenterFallback(lat, lng) && isWithinKenyaBounds(lat, lng)) {
      return { lat: Math.round(lat * 1000000) / 1000000, lng: Math.round(lng * 1000000) / 1000000, suggestedName };
    }
  }

  return null;
}

async function resolveGoogleMapUrl(rawUrl) {
  const inputUrl = String(rawUrl || '').trim();
  if (!isAllowedGoogleMapUrl(inputUrl)) {
    throw new Error('Please paste a valid Google Maps link (e.g., https://maps.app.goo.gl/... or https://www.google.com/maps/...).');
  }

  const direct = parseGoogleMapsUrl(inputUrl);
  if (direct) {
    return { ...direct, resolvedUrl: inputUrl, outsideKenyaWarning: !isWithinKenyaBounds(direct.lat, direct.lng) };
  }

  let currentUrl = inputUrl;
  let lastHtml = '';

  for (let hop = 0; hop < 7; hop++) {
    if (!isAllowedGoogleMapUrl(currentUrl)) {
      throw new Error('Redirect pointed outside allowed Google Maps domains.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    let resp;
    try {
      resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-KE,en;q=0.9'
        },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) break;
      currentUrl = new URL(loc, currentUrl).toString();
      const parsedFromLoc = parseGoogleMapsUrl(currentUrl);
      if (parsedFromLoc) {
        return { ...parsedFromLoc, resolvedUrl: currentUrl, outsideKenyaWarning: !isWithinKenyaBounds(parsedFromLoc.lat, parsedFromLoc.lng) };
      }
      continue;
    }

    if (resp.ok) {
      lastHtml = (await resp.text().catch(() => '')).slice(0, 350000);
    }
    break;
  }

  if (lastHtml) {
    const htmlCoords = extractCoordsFromMapsHtml(lastHtml);
    if (htmlCoords) {
      return { ...htmlCoords, resolvedUrl: currentUrl, outsideKenyaWarning: !isWithinKenyaBounds(htmlCoords.lat, htmlCoords.lng) };
    }
  }

  throw new Error('Could not read exact pin coordinates from that short link. In Google Maps Share, copy the displayed coordinates (e.g. -2.388328, 40.697368) and enter them directly into Latitude & Longitude.');
}

// =========================================================================
// SSRF PROTECTION FOR GENERAL PUBLIC WEBPAGE AUTO-FILL
// =========================================================================
function isBlockedIpAddress(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) return isBlockedIpAddress(lower.slice(7));
    return false;
  }
  return true;
}

async function assertSafePublicHost(urlObj) {
  if (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') throw new Error('Only http/https URLs are supported.');
  const host = urlObj.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or internal hostnames are blocked.');
  }
  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) throw new Error('Private IP addresses are blocked.');
    return;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) throw new Error('Could not resolve hostname.');
  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) throw new Error('URL resolves to a restricted network address.');
  }
}

function isLoginWalledSocialHost(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return host.includes('facebook.com') || host === 'fb.com' || host.endsWith('.fb.com') ||
      host.includes('instagram.com') || host.includes('linkedin.com') || host.includes('tiktok.com');
  } catch (e) {
    return false;
  }
}

function extractReadablePageSignals(html, pageUrl) {
  const raw = String(html || '');
  const getTagText = (re) => {
    const m = raw.match(re);
    return m && m[1] ? m[1].replace(/\s+/g, ' ').trim() : '';
  };

  const title = getTagText(/<title[^>]*>([\s\S]*?)<\/title>/i).slice(0, 200);
  const metaDesc = (
    getTagText(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    getTagText(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
    getTagText(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)
  ).slice(0, 400);

  const jsonLdBlocks = [];
  const ldRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch;
  while ((ldMatch = ldRegex.exec(raw)) !== null && jsonLdBlocks.length < 4) {
    const chunk = String(ldMatch[1] || '').trim().slice(0, 2500);
    if (chunk) jsonLdBlocks.push(chunk);
  }

  const telLinks = [];
  const mailtoLinks = [];
  const waLinks = [];
  const socialLinks = { facebook: '', instagram: '', twitter: '' };
  const hrefRegex = /href=["']([^"']+)["']/gi;
  let hrefMatch;
  while ((hrefMatch = hrefRegex.exec(raw)) !== null) {
    const h = String(hrefMatch[1] || '').trim();
    if (!h) continue;
    if (/^tel:/i.test(h) && telLinks.length < 5) telLinks.push(h.replace(/^tel:/i, '').trim());
    else if (/^mailto:/i.test(h) && mailtoLinks.length < 5) mailtoLinks.push(h.replace(/^mailto:/i, '').split('?')[0].trim());
    else if (/wa\.me|api\.whatsapp\.com/i.test(h) && waLinks.length < 4) waLinks.push(h);
    else if (!socialLinks.facebook && /https?:\/\/(?:www\.)?facebook\.com\/[a-zA-Z0-9._-]+/i.test(h)) socialLinks.facebook = h.split('?')[0];
    else if (!socialLinks.instagram && /https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9._-]+/i.test(h)) socialLinks.instagram = h.split('?')[0];
    else if (!socialLinks.twitter && /https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\/[a-zA-Z0-9_]+/i.test(h)) socialLinks.twitter = h.split('?')[0];
  }

  const cleanText = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article|footer|header)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4500);

  return { pageUrl, title, metaDesc, jsonLdBlocks, telLinks: Array.from(new Set(telLinks)), mailtoLinks: Array.from(new Set(mailtoLinks)), waLinks: Array.from(new Set(waLinks)), socialLinks, cleanText };
}

async function fetchSafePublicWebpage(rawUrl) {
  let currentUrl = String(rawUrl || '').trim();
  if (!currentUrl) throw new Error('URL is required.');

  if (isLoginWalledSocialHost(currentUrl)) {
    return { blockedBySite: true, reason: 'Social platforms (Facebook/Instagram/TikTok) block automated page reading. Copy the About / Bio text from that page and paste it right into this box instead!' };
  }

  for (let hop = 0; hop < 4; hop++) {
    const parsed = new URL(currentUrl);
    await assertSafePublicHost(parsed);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    let resp;
    try {
      resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KedirectoryBot/1.0; +https://kedirectory.co.ke)', 'Accept': 'text/html,application/xhtml+xml,text/plain' },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) break;
      currentUrl = new URL(loc, currentUrl).toString();
      if (isLoginWalledSocialHost(currentUrl)) {
        return { blockedBySite: true, reason: 'This link redirected to a login-walled social page. Copy the About / Bio text from the page and paste it here instead!' };
      }
      continue;
    }

    if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
      return { blockedBySite: true, reason: `This website blocked automated reading (HTTP ${resp.status}). Copy the business details text from the page and paste it here instead!` };
    }
    if (!resp.ok) throw new Error(`Website returned HTTP ${resp.status}.`);

    const ctype = (resp.headers.get('content-type') || '').toLowerCase();
    if (ctype && !ctype.includes('text/html') && !ctype.includes('application/xhtml') && !ctype.includes('text/plain')) {
      throw new Error('URL does not point to a readable webpage.');
    }

    const reader = resp.body && resp.body.getReader ? resp.body.getReader() : null;
    let html = '';
    if (reader) {
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (totalBytes >= 1500000) { await reader.cancel().catch(() => {}); break; }
      }
      html += decoder.decode();
    } else {
      html = (await resp.text()).slice(0, 1500000);
    }

    const signals = extractReadablePageSignals(html, currentUrl);
    if (!signals.cleanText || signals.cleanText.length < 40) {
      return { blockedBySite: true, reason: 'Could not read visible text from that webpage (it may require JavaScript or login). Copy and paste the text from the page here instead!' };
    }
    return { blockedBySite: false, signals };
  }

  throw new Error('Too many redirects while loading URL.');
}

const mapRateMap = new Map();

function createGeoFunctions({ functions }) {
  const resolveMapLink = functions.runWith({ timeoutSeconds: 30 }).https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Please sign in first.');
    const uid = context.auth.uid;
    const now = Date.now();
    const rec = mapRateMap.get(uid) || { start: now, count: 0 };
    if (now - rec.start > 10 * 60 * 1000) { rec.start = now; rec.count = 0; }
    rec.count += 1;
    mapRateMap.set(uid, rec);
    if (rec.count > 30) throw new functions.https.HttpsError('resource-exhausted', 'Too many map link lookups. Please wait a few minutes.');

    const rawUrl = String(data?.url || '').trim();
    if (!rawUrl) throw new functions.https.HttpsError('invalid-argument', 'Please paste a Google Maps link.');
    try {
      const result = await resolveGoogleMapUrl(rawUrl);
      return { success: true, ...result };
    } catch (err) {
      throw new functions.https.HttpsError('invalid-argument', err.message);
    }
  });

  return { resolveMapLink };
}

// Nationwide Kenyan Estate -> Parent City mapping & Duplicate Town Canonicalization
const KENYA_ESTATE_PARENT_TOWN = {
  // Nairobi estates
  'westlands': 'Nairobi',
  'kilimani': 'Nairobi',
  'karen': 'Nairobi',
  'kasarani': 'Nairobi',
  'embakasi': 'Nairobi',
  'langata': 'Nairobi',
  'kileleshwa': 'Nairobi',
  'lavington': 'Nairobi',
  'runda': 'Nairobi',
  'gigiri': 'Nairobi',
  'south b': 'Nairobi',
  'south c': 'Nairobi',
  'eastleigh': 'Nairobi',
  'donholm': 'Nairobi',
  'buruburu': 'Nairobi',
  'umoja': 'Nairobi',
  'roysambu': 'Nairobi',
  'kahawa': 'Nairobi',
  'kahawa west': 'Nairobi',
  'utawala': 'Nairobi',
  'upper hill': 'Nairobi',
  'parklands': 'Nairobi',
  'kawangware': 'Nairobi',
  'kibera': 'Nairobi',
  'zimmerman': 'Nairobi',
  // Mombasa estates
  'nyali': 'Mombasa',
  'bamburi': 'Mombasa',
  'shanzu': 'Mombasa',
  'likoni': 'Mombasa',
  'changamwe': 'Mombasa',
  'kisauni': 'Mombasa',
  'tudor': 'Mombasa',
  'mvita': 'Mombasa',
  'kongowea': 'Mombasa',
  'jomvu': 'Mombasa',
  // Kisumu estates
  'kondele': 'Kisumu',
  'milimani': 'Kisumu',
  // Lamu settlements
  'shela': 'Lamu'
};

const DUPLICATE_TOWN_CANONICAL = {
  'hindi town': 'Hindi',
  'hindi lamu': 'Hindi',
  'hindi, lamu': 'Hindi',
  'hidi': 'Hindi',
  'lamu town': 'Lamu',
  'lamu island': 'Lamu',
  'diani beach': 'Diani',
  'homabay': 'Homa Bay',
  'muranga': "Murang'a",
  'kiambutown': 'Kiambu',
  'nairobi cbd': 'Nairobi',
  'nairobi town': 'Nairobi',
  'mombasa cbd': 'Mombasa',
  'mombasa town': 'Mombasa',
  'nakuru town': 'Nakuru',
  'kisumu town': 'Kisumu',
  'eldoret town': 'Eldoret',
  'thika town': 'Thika',
  'rongai': 'Ongata Rongai',
  'ongata rongai': 'Ongata Rongai'
};

function toTitleLocation(str) {
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function normalizeKenyaLocation(rawLocation, rawCounty = '', rawSubCounty = '') {
  let cleaned = String(rawLocation || '')
    .replace(/[,]+\s*kenya\s*$/i, '')
    .replace(/[,]+\s*(nairobi|mombasa|lamu|kisumu|nakuru|kiambu|kilifi|kwale)\s*(county)?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (isHindiLocation(cleaned)) {
    return {
      townDisplay: 'Hindi',
      townSlug: 'hindi',
      parentTownDisplay: 'Hindi',
      parentTownSlug: 'hindi',
      isEstate: false,
      county: 'Lamu County',
      subCounty: String(rawSubCounty || '').trim(),
      searchAliases: ['hindi', 'lamu', 'lamu county', 'hindi town', 'mokowe']
    };
  }

  const lower = cleaned.toLowerCase();
  const canonicalTown = DUPLICATE_TOWN_CANONICAL[lower] || toTitleLocation(cleaned);
  const canonicalLower = canonicalTown.toLowerCase();
  const townSlug = slugifyTownKey(canonicalTown);

  const parentTown = KENYA_ESTATE_PARENT_TOWN[canonicalLower] || '';
  const isEstate = Boolean(parentTown);
  const parentTownDisplay = parentTown || canonicalTown;
  const parentTownSlug = slugifyTownKey(parentTownDisplay);
  const county = String(lookupKenyaCounty(canonicalTown) || rawCounty || lookupKenyaCounty(parentTownDisplay) || '').trim();

  const aliases = new Set([townSlug, canonicalLower, parentTownSlug, parentTownDisplay.toLowerCase()]);
  if (county) aliases.add(county.toLowerCase());

  return {
    townDisplay: canonicalTown,
    townSlug,
    parentTownDisplay,
    parentTownSlug,
    isEstate,
    county,
    subCounty: String(rawSubCounty || '').trim(),
    searchAliases: Array.from(aliases).filter(Boolean)
  };
}

module.exports = {
  KENYA_TOWN_COUNTY_MAP,
  KENYA_TOWN_CENTER_COORDS,
  KENYA_ESTATE_PARENT_TOWN,
  DUPLICATE_TOWN_CANONICAL,
  isHindiLocation,
  lookupKenyaCounty,
  lookupKenyaTownCenter,
  resolveKenyaTownCenterAsync,
  normalizeKenyaLocation,
  isWithinKenyaBounds,
  parseGoogleMapsUrl,
  resolveGoogleMapUrl,
  fetchSafePublicWebpage,
  createGeoFunctions
};
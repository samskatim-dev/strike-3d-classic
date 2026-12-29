// STRIKE 3D — map registry (pure data, no imports: shared by the app and by tools/map_previews.mjs).
// Adding a map = one entry here + one file src/maps/<id>.js + one line in src/maps/index.js.
export const MAPS = [
  {
    id: 'arena',
    city: 'ساحة الاختبار',
    cityEn: 'Test Arena',
    country: 'تدريب',
    countryEn: 'Training',
    flag: '🎯',
    mode: 'تدريب — لاعب + 3 أهداف',
    players: '1 لاعب',
    description: 'ساحة اختبار مفتوحة: منحدر، سلالم، منصات وستائر — لتدريب الحركة والتصويب.',
    descriptionEn: 'Open test arena: ramp, stairs, platforms and cover.',
    palette: '#3b4757',
    preview: 'previews/arena.jpg',
    env: 'dusk',
    lanes: [],
  },
  {
    id: 'depot',
    city: 'المستودع',
    cityEn: 'Depot',
    country: 'شحن',
    countryEn: 'Freight yard',
    flag: '🏭',
    mode: 'اشتباك — لاعب ضد 4 بوتات',
    players: '1 + 4 بوتات',
    description: 'ساحة شحن: مستودع، رفوف، حاويات وحواجز إسمنتية — 4 بوتات بـNavMesh.',
    descriptionEn: 'Freight yard: warehouse, racks, containers, concrete barriers — 4 NavMesh bots.',
    palette: '#48525d',
    preview: 'previews/depot.jpg',
    env: 'depot',
    lanes: [],
  },
  {
    id: 'beirut',
    city: 'بيروت',
    cityEn: 'Beirut',
    country: 'لبنان',
    countryEn: 'Lebanon',
    flag: '🇱🇧',
    mode: 'اشتباك — لاعب ضد 4 بوتات · 3 مسارات A/B/C',
    players: '1 + 4 بوتات',
    description: 'وسط بيروت: عمارات حجر رملي، قناطر ثلاثية، قرميد أحمر وشرفات حديد، الكورنيش والبحر — مسارات: الحيّ (A)، الوسط (B)، الكورنيش (C).',
    descriptionEn: 'Downtown Beirut: sandstone buildings, triple-arch arcade, red-tile roofs and iron balconies, the Corniche and the sea — lanes A/B/C.',
    palette: '#d9b36c',
    preview: 'previews/beirut.jpg',
    env: 'beirut',
    lanes: ['A', 'B', 'C'],
  },
];

export function mapMeta(id) {
  return MAPS.find((m) => m.id === id) || null;
}

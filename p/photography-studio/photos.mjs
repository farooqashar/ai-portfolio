// Curated from Ashar's existing public travel journal. See README.md for provenance.
export const photos = [
  { id: 'blue-lagoon', title: 'A softer kind of blue', location: 'Iceland', year: '2023', category: 'Nature', alt: 'Milky blue geothermal water, dark lava rocks and steam beneath an overcast Icelandic sky.' },
  { id: 'golden-night', title: 'After the sun goes down', location: 'MENA travels', year: '2026', category: 'Places', alt: 'A brightly illuminated mosque with golden minarets against the night sky.' },
  { id: 'cape-town', title: 'At the foot of the mountain', location: 'Cape Town, South Africa', year: '2023', category: 'Places', alt: 'A Cape Town street lined with buildings and parked cars, with a mountain rising in the distance.' },
  { id: 'wild-company', title: 'An unexpected hello', location: 'South Africa travels', year: '2023', category: 'Nature', alt: 'An elephant standing beside a safari vehicle in dry woodland.' },
  { id: 'mexico-lettering', title: 'Words on the way', location: 'Mexico', year: '2025', category: 'Details', alt: 'White hand-painted Spanish lettering on a red wall beside a street.' },
  { id: 'waterfront', title: 'Before the weather turns', location: 'South America travels', year: '2025', category: 'Nature', alt: 'Waves washing against a waterfront promenade, with a city and heavy clouds beyond.' },
  { id: 'night-columns', title: 'The city, still awake', location: 'South America travels', year: '2025', category: 'Places', alt: 'A classical columned building lit warmly against a dark night sky.' },
  { id: 'mountain-passage', title: 'Through, not around', location: 'East Asia travels', year: '2024–25', category: 'Nature', alt: 'A walkway winding through a steep rocky gorge, with a person standing on the path.' },
  { id: 'iceland-dusk', title: 'One more minute outside', location: 'Iceland', year: '2023', category: 'Details', alt: 'A low orange sunset beneath streaks of purple clouds, with buildings in the foreground.' },
].map(photo => ({ ...photo, src: `./photos/${photo.id}.jpg`, uploaded: false }));

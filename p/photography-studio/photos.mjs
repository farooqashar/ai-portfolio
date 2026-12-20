// People-free selections from Ashar's public travel journal. See README.md for provenance.
export const photos = [
  { id: 'blue-lagoon', title: 'A softer kind of blue', location: 'Iceland', year: '2023', category: 'Nature', alt: 'Milky blue geothermal water, dark lava rocks and steam beneath an overcast Icelandic sky.' },
  { id: 'nashville-lines', title: 'A study in straight lines', location: 'Nashville, Tennessee', year: '2022', category: 'Places', alt: 'Tall stone columns and dark windows above an empty lawn outside Nashville’s courthouse.' },
  { id: 'bay-from-above', title: 'The city meets the blue', location: 'San Francisco, California', year: '2022', category: 'Places', alt: 'San Francisco rooftops below a blue bay, with sailboats and the Golden Gate Bridge in the distance.' },
  { id: 'wild-company', title: 'An unexpected hello', location: 'South Africa travels', year: '2023', category: 'Nature', alt: 'An elephant standing beside a safari vehicle in dry woodland.' },
  { id: 'small-world', title: 'A city, in miniature', location: 'Seattle, Washington', year: '2024', category: 'Details', alt: 'Rows of miniature Space Needle souvenirs on a warmly lit shop shelf, with a softly blurred background.' },
  { id: 'iceland-textures', title: 'Where the earth opens', location: 'Iceland', year: '2023', category: 'Nature', alt: 'An empty wooden boardwalk crossing rough Icelandic rock, with a lake and pale mountains beyond.' },
  { id: 'quiet-memorial', title: 'A moment held still', location: 'Northeast US travels', year: '2022', category: 'Places', alt: 'A circular memorial fountain surrounded by fallen leaves, trees and flags beneath an overcast sky.' },
  { id: 'empty-lecture', title: 'Before the first word', location: 'Boston travels', year: '2026', category: 'Places', alt: 'An empty tiered lecture hall with patterned seats, chalkboards and bright geometric ceiling lights.' },
  { id: 'iceland-dusk', title: 'One more minute outside', location: 'Iceland', year: '2023', category: 'Details', alt: 'A low orange sunset beneath streaks of purple clouds, with buildings in the foreground.' },
].map(photo => ({ ...photo, src: `./photos/${photo.id}.jpg`, uploaded: false }));

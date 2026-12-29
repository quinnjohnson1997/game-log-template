// Games that neither RAWG nor Steam lists, added by hand so they can be searched like any other.
// To add one: name, other ways you might type it, release date, genres and a wide picture with the title in it.
import { similarity } from './match.js';

const LIST = [
  { extra: 'picross-s-climax', name: 'Picross S Climax', also: ['Picross Climax'], released: '2026-12-10', genres: ['Puzzle'], platforms: ['Nintendo Switch'],
    art: 'https://automaton-media.com/en/wp-content/uploads/2026/11/20261126-75795-header.jpg' },
  { extra: 'picross-s-capcom', name: 'Picross S Capcom Classics Edition', also: ['Picross S Capcom Classics', 'Picross Capcom Classics', 'Picross Capcom'], released: '2025-11-27', genres: ['Puzzle'], platforms: ['Nintendo Switch'],
    art: 'https://assets.nintendo.com/image/upload/f_auto/q_auto/dpr_2.0/store/software/switch/70010000099638/f4d15453782a9a2aa74cdaf58b4afc267b4a100c5187bc6b5bcad0ea8c615e65' },
];
const closeness = (q, g) => Math.max(...[g.name, ...g.also].map(n => similarity(q, n)));
const shape = ({ also, ...g }) => ({ metacritic: null, metacritic_url: null, rawg_id: null, rawg_slug: null, steam_id: null, ...g });

export const extraById = id => { const g = LIST.find(x => x.extra === id); return g ? shape(g) : null; };
export const extraByName = name => { const g = LIST.find(x => closeness(name, x) === 1); return g ? shape(g) : null; };
export const searchExtras = q => LIST.map(g => ({ ...shape(g), score: closeness(q, g) })).filter(g => g.score >= 0.4).sort((a, b) => b.score - a.score);

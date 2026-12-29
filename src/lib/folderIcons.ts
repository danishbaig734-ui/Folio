import { DEFAULT_FOLDER_ICON, type Folder, type FolderIcon, type FolderIconType } from './flashcards';
import { getFolderSymbolName } from './folderVisuals';

export interface MaterialIconEntry {
  name: string;
  label: string;
  keywords: string;
}

/** Curated "science & subjects" section shown at the top of the Material Symbols grid. */
export const CURATED_SCIENCE_ICONS: readonly MaterialIconEntry[] = [
  { name: 'science', label: 'Physics', keywords: 'physics flask science lab experiment atom' },
  { name: 'biotech', label: 'Chemistry', keywords: 'chemistry biotech biology microscope lab molecule' },
  { name: 'calculate', label: 'Math', keywords: 'math calculate algebra calculus equation numbers' },
  { name: 'translate', label: 'Language', keywords: 'language translate spanish french japanese vocab' },
  { name: 'history_edu', label: 'History', keywords: 'history edu writing quill essay literature' },
  { name: 'public', label: 'Geography', keywords: 'geography public earth globe world map' },
  { name: 'music_note', label: 'Music', keywords: 'music note theory audio chord melody' },
];

/** Broad searchable catalog of Material Symbols Rounded icons. */
export const MATERIAL_ICON_CATALOG: readonly MaterialIconEntry[] = [
  ...CURATED_SCIENCE_ICONS,
  { name: 'folder', label: 'Folder', keywords: 'folder default group collection' },
  { name: 'experiment', label: 'Experiment', keywords: 'chemistry experiment beaker lab' },
  { name: 'functions', label: 'Functions', keywords: 'math functions sigma calculus integral' },
  { name: 'analytics', label: 'Statistics', keywords: 'stats analytics chart data probability' },
  { name: 'code', label: 'Code', keywords: 'code programming cs software algorithm' },
  { name: 'terminal', label: 'Terminal', keywords: 'terminal shell linux cli dev' },
  { name: 'data_object', label: 'Data', keywords: 'data json object structure' },
  { name: 'memory', label: 'Hardware', keywords: 'memory cpu chip computer hardware' },
  { name: 'developer_board', label: 'Circuits', keywords: 'circuits electronics board engineering' },
  { name: 'medical_services', label: 'Medicine', keywords: 'medicine health clinic doctor first aid' },
  { name: 'cardiology', label: 'Cardiology', keywords: 'heart cardiology anatomy biology' },
  { name: 'neurology', label: 'Neurology', keywords: 'brain neurology neuro mind psychology' },
  { name: 'genetics', label: 'Genetics', keywords: 'dna genetics biology heredity' },
  { name: 'medication', label: 'Pharmacology', keywords: 'medication pharma pill drug' },
  { name: 'psychiatry', label: 'Mind', keywords: 'mind mental health psych' },
  { name: 'psychology', label: 'Psychology', keywords: 'psychology brain thinking cognitive' },
  { name: 'menu_book', label: 'Literature', keywords: 'book literature reading novel study' },
  { name: 'auto_stories', label: 'Stories', keywords: 'stories reading book pages' },
  { name: 'school', label: 'Study', keywords: 'school study exam graduation degree' },
  { name: 'draw', label: 'Drawing', keywords: 'draw sketch art pen design' },
  { name: 'palette', label: 'Art', keywords: 'art palette color paint design' },
  { name: 'brush', label: 'Painting', keywords: 'painting brush creative art' },
  { name: 'photo_camera', label: 'Photography', keywords: 'photo camera lens media' },
  { name: 'movie', label: 'Film', keywords: 'film movie cinema media' },
  { name: 'piano', label: 'Piano', keywords: 'piano keys music instrument' },
  { name: 'theater_comedy', label: 'Theater', keywords: 'theater drama acting stage' },
  { name: 'architecture', label: 'Architecture', keywords: 'architecture building blueprint compass' },
  { name: 'engineering', label: 'Engineering', keywords: 'engineering gear mechanics' },
  { name: 'construction', label: 'Mechanics', keywords: 'tools mechanics build workshop' },
  { name: 'precision_manufacturing', label: 'Robotics', keywords: 'robotics arm automation engineering' },
  { name: 'rocket_launch', label: 'Astrophysics', keywords: 'rocket space astronomy physics launch' },
  { name: 'planet', label: 'Astronomy', keywords: 'planet astronomy space cosmos' },
  { name: 'bolt', label: 'Electricity', keywords: 'bolt energy power electricity physics' },
  { name: 'waves', label: 'Waves', keywords: 'waves optics acoustics signal physics' },
  { name: 'thermostat', label: 'Thermodynamics', keywords: 'heat thermo temperature physics' },
  { name: 'eco', label: 'Ecology', keywords: 'ecology leaf plant nature biology' },
  { name: 'forest', label: 'Botany', keywords: 'botany trees forest environment' },
  { name: 'pets', label: 'Zoology', keywords: 'zoology animals wildlife biology' },
  { name: 'water_drop', label: 'Hydrology', keywords: 'water drop chemistry liquid' },
  { name: 'terrain', label: 'Geology', keywords: 'geology mountain earth rock terrain' },
  { name: 'trending_up', label: 'Economics', keywords: 'economics finance market growth graph' },
  { name: 'account_balance', label: 'Banking', keywords: 'banking finance econ government' },
  { name: 'payments', label: 'Accounting', keywords: 'accounting money tax finance' },
  { name: 'business_center', label: 'Business', keywords: 'business management work career' },
  { name: 'gavel', label: 'Law', keywords: 'law legal court justice ethics' },
  { name: 'policy', label: 'Policy', keywords: 'policy civics shield compliance' },
  { name: 'groups', label: 'Sociology', keywords: 'sociology people culture community' },
  { name: 'forum', label: 'Rhetoric', keywords: 'rhetoric debate speech communication' },
  { name: 'record_voice_over', label: 'Speaking', keywords: 'speaking language oral pronunciation' },
  { name: 'dictionary', label: 'Vocabulary', keywords: 'dictionary vocab words definitions' },
  { name: 'edit_note', label: 'Notes', keywords: 'notes writing study outline' },
  { name: 'lightbulb', label: 'Ideas', keywords: 'ideas insight concept philosophy' },
  { name: 'balance', label: 'Ethics', keywords: 'ethics balance philosophy law' },
  { name: 'explore', label: 'Exploration', keywords: 'explore compass geography travel' },
  { name: 'flight', label: 'Travel', keywords: 'travel flight language phrases' },
  { name: 'restaurant', label: 'Culinary', keywords: 'food cooking culinary recipe' },
  { name: 'fitness_center', label: 'Kinesiology', keywords: 'fitness exercise anatomy sports' },
  { name: 'sports_soccer', label: 'Sports', keywords: 'sports games coaching' },
  { name: 'timer', label: 'Exam Prep', keywords: 'timer exam prep speed quiz' },
  { name: 'star', label: 'Favorites', keywords: 'star favorite important priority' },
  { name: 'bookmark', label: 'Saved', keywords: 'bookmark saved reference' },
  { name: 'work', label: 'Career', keywords: 'work career interview prep' },
  { name: 'language', label: 'Global', keywords: 'global international world web' },
  { name: 'security', label: 'Security', keywords: 'security cyber infosec lock' },
  { name: 'cloud', label: 'Cloud', keywords: 'cloud infra distributed systems' },
  { name: 'database', label: 'Databases', keywords: 'database sql storage schema' },
  { name: 'hub', label: 'Networks', keywords: 'networks graph nodes distributed' },
  { name: 'extension', label: 'Logic', keywords: 'logic puzzle reasoning philosophy' },
  { name: 'straighten', label: 'Geometry', keywords: 'geometry ruler angle measurement' },
  { name: 'category', label: 'Taxonomy', keywords: 'taxonomy category shapes classification' },
  { name: 'timeline', label: 'Timeline', keywords: 'timeline chronology history dates' },
  { name: 'museum', label: 'Classics', keywords: 'museum classics art history ancient' },
  { name: 'castle', label: 'Medieval', keywords: 'medieval castle europe history' },
  { name: 'wb_sunny', label: 'Climate', keywords: 'climate weather sun meteorology' },
  { name: 'local_library', label: 'Library', keywords: 'library archive reading research' },
  { name: 'verified', label: 'Mastery', keywords: 'mastery check badge complete' },
  { name: 'psychology_alt', label: 'Critical Thinking', keywords: 'question thinking reasoning philosophy' },
  { name: 'mic', label: 'Listening', keywords: 'listening audio podcast language' },
  { name: 'graphic_eq', label: 'Acoustics', keywords: 'acoustics sound frequency physics' },
  { name: 'view_in_ar', label: '3D Spatial', keywords: '3d spatial geometry cad modeling' },
  { name: 'key', label: 'Cryptography', keywords: 'crypto key math security' },
  { name: 'insights', label: 'Research', keywords: 'research insights thesis discovery' },
  { name: 'fact_check', label: 'Review', keywords: 'review check quiz flashcards' },
  { name: 'flag', label: 'Milestones', keywords: 'flag goals target exam' },
  { name: 'schedule', label: 'Schedule', keywords: 'schedule time dates' },
  { name: 'map', label: 'Maps', keywords: 'map geography history routes' },
  { name: 'radio', label: 'Signals', keywords: 'signals radio electronics physics' },
  { name: 'satellite_alt', label: 'Satellites', keywords: 'satellite orbit aerospace' },
  { name: 'compost', label: 'Earth Science', keywords: 'soil earth science environment' },
  { name: 'wb_twilight', label: 'Horizons', keywords: 'horizon twilight evening' },
  { name: 'nights_stay', label: 'Night Study', keywords: 'night moon quiet' },
  { name: 'spa', label: 'Mindfulness', keywords: 'mindfulness calm wellness' },
  { name: 'diamond', label: 'Mineralogy', keywords: 'mineral crystal geology gem' },
  { name: 'savings', label: 'Personal Finance', keywords: 'savings finance budget' },
  { name: 'storefront', label: 'Marketing', keywords: 'marketing retail brand' },
  { name: 'campaign', label: 'Communications', keywords: 'communications media pr' },
  { name: 'support_agent', label: 'Service', keywords: 'service language support' },
  { name: 'translate_indic', label: 'Scripts', keywords: 'scripts writing language' },
];

export const QUICK_EMOJI_ASCII_PRESETS: readonly string[] = [
  'π',
  '∑',
  '∫',
  'Ω',
  '∆',
  'α',
  'β',
  'λ',
  'θ',
  '∞',
  '√',
  '⚛',
  '🧪',
  '🧬',
  '📐',
  '📚',
  '🎯',
  '⚡',
  '🌍',
  '🎵',
];

const MATERIAL_NAME_SET = new Set(MATERIAL_ICON_CATALOG.map((item) => item.name));

export function filterMaterialIcons(rawQuery: string): {
  results: MaterialIconEntry[];
  customCandidate: string | null;
} {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) {
    return { results: [...MATERIAL_ICON_CATALOG], customCandidate: null };
  }

  const normalizedSlug = trimmed.replace(/\s+/g, '_');
  const results = MATERIAL_ICON_CATALOG.filter(
    (entry) =>
      entry.name.includes(normalizedSlug) ||
      entry.label.toLowerCase().includes(trimmed) ||
      entry.keywords.toLowerCase().includes(trimmed)
  );

  const isValidCustom =
    /^[a-z0-9_]+$/.test(normalizedSlug) &&
    normalizedSlug.length <= 40 &&
    !MATERIAL_NAME_SET.has(normalizedSlug);

  return {
    results,
    customCandidate: isValidCustom ? normalizedSlug : null,
  };
}

/** Classifies user-entered custom icon text as 'emoji' or 'ascii' without mutating it. */
export function classifyCustomIconValue(raw: string): Extract<FolderIconType, 'emoji' | 'ascii'> {
  const value = raw.trim();
  if (/\p{Extended_Pictographic}/u.test(value)) {
    return 'emoji';
  }
  return 'ascii';
}

export function resolveFolderIcon(folder: Pick<Folder, 'name' | 'iconType' | 'iconValue'>): FolderIcon {
  const rawType = folder.iconType;
  const rawValue = typeof folder.iconValue === 'string' ? folder.iconValue.trim() : '';

  if (rawValue && (rawType === 'material' || rawType === 'emoji' || rawType === 'ascii')) {
    return { iconType: rawType, iconValue: rawValue };
  }

  const inferred = getFolderSymbolName(folder.name);
  return {
    iconType: DEFAULT_FOLDER_ICON.iconType,
    iconValue: inferred || DEFAULT_FOLDER_ICON.iconValue,
  };
}

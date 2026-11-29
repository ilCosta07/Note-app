import {
  Apple, Archive, Atom, Backpack, Bike, Book, BookA, BookOpen, Bookmark, Briefcase, Brush, Building, Calculator, Calendar, Camera, ChartLine, Code, Coffee,
  Coins, Compass, Cpu, Database, Dna, Drama, Dumbbell, Earth, Feather, Film, Flag, FlaskConical, Folder, Globe, GraduationCap, Guitar, Heart, HeartPulse, Home,
  Inbox, Landmark, Languages, Leaf, Library, Lightbulb, Magnet, Map, MessageSquare, Microscope, Monitor, Mountain, Music, Notebook, Palette, PawPrint, PenLine,
  PencilRuler, Pi, PiggyBank, Plane, Presentation, Quote, Ruler, Scale, School, Scroll, ShoppingCart, Sigma, Smartphone, SquareFunction, Star, Stethoscope, Sun,
  Tag, Telescope, Terminal, TestTube, Trophy, Users, Utensils, Zap, type LucideProps,
} from 'lucide-react';
import { $t } from '../i18n';

/** Stylised line icons for folders and tags, grouped by subject. */
export const ICON_GROUPS: { name: string; icons: [string, React.ComponentType<LucideProps>][] }[] = [
  { name: $t("Generali"), icons: [['folder', Folder], ['star', Star], ['heart', Heart], ['home', Home], ['pen', PenLine], ['bookmark', Bookmark], ['archive', Archive], ['inbox', Inbox], ['calendar', Calendar], ['idea', Lightbulb], ['flag', Flag], ['tag', Tag]] },
  { name: $t("Scuola"), icons: [['graduation', GraduationCap], ['book', Book], ['book-open', BookOpen], ['library', Library], ['notebook', Notebook], ['backpack', Backpack], ['school', School], ['pencil-ruler', PencilRuler], ['presentation', Presentation], ['ruler', Ruler]] },
  { name: $t("Matematica"), icons: [['calculator', Calculator], ['sigma', Sigma], ['pi', Pi], ['function', SquareFunction], ['chart', ChartLine]] },
  { name: $t("Scienze"), icons: [['flask', FlaskConical], ['atom', Atom], ['dna', Dna], ['microscope', Microscope], ['telescope', Telescope], ['magnet', Magnet], ['zap', Zap], ['test-tube', TestTube], ['leaf', Leaf]] },
  { name: $t("Lingue e lettere"), icons: [['languages', Languages], ['quote', Quote], ['scroll', Scroll], ['feather', Feather], ['book-a', BookA], ['message', MessageSquare]] },
  { name: $t("Storia e geografia"), icons: [['landmark', Landmark], ['globe', Globe], ['earth', Earth], ['map', Map], ['compass', Compass], ['mountain', Mountain], ['scale', Scale]] },
  { name: $t("Arte e musica"), icons: [['music', Music], ['guitar', Guitar], ['palette', Palette], ['brush', Brush], ['camera', Camera], ['film', Film], ['drama', Drama]] },
  { name: $t("Informatica"), icons: [['code', Code], ['terminal', Terminal], ['cpu', Cpu], ['monitor', Monitor], ['database', Database], ['smartphone', Smartphone]] },
  { name: $t("Lavoro ed economia"), icons: [['briefcase', Briefcase], ['building', Building], ['users', Users], ['coins', Coins], ['piggy-bank', PiggyBank]] },
  { name: $t("Sport e salute"), icons: [['dumbbell', Dumbbell], ['trophy', Trophy], ['bike', Bike], ['heart-pulse', HeartPulse], ['stethoscope', Stethoscope], ['apple', Apple]] },
  { name: $t("Tempo libero"), icons: [['plane', Plane], ['shopping', ShoppingCart], ['food', Utensils], ['pet', PawPrint], ['sun', Sun], ['coffee', Coffee]] },
];
const MAP: Record<string, React.ComponentType<LucideProps>> = Object.fromEntries(ICON_GROUPS.flatMap((g) => g.icons));

export default function FolderIcon({ name, ...p }: { name?: string } & LucideProps) {
  const I = MAP[name ?? 'folder'] ?? Folder;
  return <I strokeWidth={1.8} {...p} />;
}

/** Icons by subject, for choosing the icon of a folder or a tag. */
export function IconPicker({ value, onPick, size = 18 }: { value?: string; onPick: (name: string) => void; size?: number }) {
  return (
    <div className="icon-picker">
      {ICON_GROUPS.map((g) => (
        <div key={g.name}>
          <p className="set-sub">{g.name}</p>
          <div className="icon-grid">
            {g.icons.map(([id, I]) => (
              <button key={id} className={value === id ? 'ic-opt on' : 'ic-opt'} onClick={() => onPick(id)} aria-label={id} aria-pressed={value === id}><I size={size} strokeWidth={1.8} /></button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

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
/** 1.9.07: the icons' names in Italian (they were read out in English). */
const ICON_NAME = (): Record<string, string> => ({ 'folder': $t("Cartella"), 'star': $t("Stella"), 'heart': $t("Cuore"), 'home': $t("Casa"), 'pen': $t("Penna"), 'bookmark': $t("Segnalibro"), 'archive': $t("Archivio"), 'inbox': $t("Posta in arrivo"), 'calendar': $t("Calendario"), 'idea': $t("Idea"), 'flag': $t("Bandiera"), 'tag': $t("Etichetta"), 'graduation': $t("Tocco di laurea"), 'book': $t("Libro"), 'book-open': $t("Libro aperto"), 'library': $t("Biblioteca"), 'notebook': $t("Quaderno"), 'backpack': $t("Zaino"), 'school': $t("Scuola"), 'pencil-ruler': $t("Matita e righello"), 'presentation': $t("Lavagna"), 'ruler': $t("Righello"), 'calculator': $t("Calcolatrice"), 'sigma': $t("Sommatoria"), 'pi': $t("Pi greco"), 'function': $t("Funzione"), 'chart': $t("Grafico"), 'flask': $t("Beuta"), 'atom': $t("Atomo"), 'dna': $t("DNA"), 'microscope': $t("Microscopio"), 'telescope': $t("Telescopio"), 'magnet': $t("Calamita"), 'zap': $t("Fulmine"), 'test-tube': $t("Provetta"), 'leaf': $t("Foglia"), 'languages': $t("Lingue"), 'quote': $t("Citazione"), 'scroll': $t("Pergamena"), 'feather': $t("Piuma"), 'book-a': $t("Dizionario"), 'message': $t("Fumetto"), 'landmark': $t("Monumento"), 'globe': $t("Mappamondo"), 'earth': $t("Terra"), 'map': $t("Mappa"), 'compass': $t("Bussola"), 'mountain': $t("Montagna"), 'scale': $t("Bilancia"), 'music': $t("Musica"), 'guitar': $t("Chitarra"), 'palette': $t("Tavolozza"), 'brush': $t("Pennello"), 'camera': $t("Macchina fotografica"), 'film': $t("Film"), 'drama': $t("Teatro"), 'code': $t("Codice"), 'terminal': $t("Terminale"), 'cpu': $t("Processore"), 'monitor': $t("Schermo"), 'database': $t("Database"), 'smartphone': $t("Telefono"), 'briefcase': $t("Valigetta"), 'building': $t("Palazzo"), 'users': $t("Persone"), 'coins': $t("Monete"), 'piggy-bank': $t("Salvadanaio"), 'dumbbell': $t("Manubrio"), 'trophy': $t("Coppa"), 'bike': $t("Bicicletta"), 'heart-pulse': $t("Battito"), 'stethoscope': $t("Stetoscopio"), 'apple': $t("Mela"), 'plane': $t("Aereo"), 'shopping': $t("Spesa"), 'food': $t("Cibo"), 'pet': $t("Animali"), 'sun': $t("Sole"), 'coffee': $t("Caffè") });
const MAP: Record<string, React.ComponentType<LucideProps>> = Object.fromEntries(ICON_GROUPS.flatMap((g) => g.icons));

export default function FolderIcon({ name, ...p }: { name?: string } & LucideProps) {
  const I = MAP[name ?? 'folder'] ?? Folder;
  return <I strokeWidth={2} {...p} />;
}

/** Icons by subject, for choosing the icon of a folder or a tag. */
export function IconPicker({ value, onPick, size = 18 }: { value?: string; onPick: (name: string) => void; size?: number }) {
  const nm = ICON_NAME();
  return (
    <div className="icon-picker">
      {ICON_GROUPS.map((g) => (
        <div key={g.name}>
          <p className="set-sub">{g.name}</p>
          <div className="icon-grid">
            {g.icons.map(([id, I]) => (
              <button key={id} className={value === id ? 'ic-opt on' : 'ic-opt'} onClick={() => onPick(id)} aria-label={nm[id] ?? id} title={nm[id] ?? id} aria-pressed={value === id}><I size={size} strokeWidth={2} /></button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

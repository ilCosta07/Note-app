import { BookOpen, CalendarDays, GraduationCap, Briefcase, NotebookPen, ShoppingCart, Users, type LucideIcon } from 'lucide-react';
import { newInkBlock, newNote, uid, type Note } from './db';

const items = (...t: string[]) => t.map((text) => ({ id: uid(), text, done: false }));
const today = () => new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });

export const TEMPLATES: { id: string; icon: LucideIcon; label: string; make: () => Note }[] = [
  {
    id: 'spesa', icon: ShoppingCart, label: 'Lista della spesa',
    make: () => ({ ...newNote('checklist'), title: 'Spesa', tags: ['spesa'], color: 'green' }),
  },
  {
    id: 'diario', icon: BookOpen, label: 'Diario',
    make: () => ({ ...newNote(), title: today(), tags: ['diario'], blocks: [
      { id: uid(), type: 'text', text: 'Com\'è andata oggi:\n\n' },
      { id: uid(), type: 'text', text: 'Per cosa sono grato:\n\n' },
    ] }),
  },
  {
    id: 'riunione', icon: Users, label: 'Verbale riunione',
    make: () => ({ ...newNote(), title: `Riunione — ${today()}`, tags: ['lavoro'], blocks: [
      { id: uid(), type: 'text', text: 'Partecipanti:\n\nArgomenti:\n\nDecisioni:\n' },
      { id: uid(), type: 'checklist', items: items('') },
    ] }),
  },
  {
    id: 'settimana', icon: CalendarDays, label: 'Piano della settimana',
    make: () => ({ ...newNote(), title: 'Settimana', color: 'blue', blocks:
      ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Weekend'].flatMap((d) => [
        { id: uid(), type: 'text' as const, text: d },
        { id: uid(), type: 'checklist' as const, items: items('') },
      ]) }),
  },
  {
    id: 'mckinsey', icon: Briefcase, label: 'Metodo McKinsey',
    make: () => ({ ...newNote(), title: `Analisi — ${today()}`, tags: ['studio'], blocks: [newInkBlock({ kind: 'mckinsey', spacing: 8, bg: '#ffffff', line: 'auto', margin: false })] }),
  },
  {
    id: 'todai', icon: NotebookPen, label: 'Quaderno Università di Tokyo',
    make: () => ({ ...newNote(), title: `Lezione — ${today()}`, tags: ['studio'], blocks: [newInkBlock({ kind: 'todai', spacing: 7, bg: '#ffffff', line: 'auto', margin: false })] }),
  },
  {
    id: 'appunti', icon: GraduationCap, label: 'Appunti di lezione',
    make: () => ({ ...newNote(), title: `Lezione — ${today()}`, tags: ['studio'], blocks: [
      { id: uid(), type: 'text', text: 'Argomento:' },
      newInkBlock({ kind: 'grid', spacing: 5, bg: 'auto', line: 'auto', margin: false }),
    ] }),
  },
];

import { BookOpen, CalendarDays, GraduationCap, Briefcase, NotebookPen, ShoppingCart, Users, type LucideIcon } from 'lucide-react';
import { newInkBlock, newNote, uid, type Note } from './db';
import { $t, locale } from './i18n';

const items = (...t: string[]) => t.map((text) => ({ id: uid(), text, done: false }));
const today = () => new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });

export const TEMPLATES: { id: string; icon: LucideIcon; label: string; make: () => Note }[] = [
  {
    id: 'spesa', icon: ShoppingCart, label: $t("Lista della spesa"),
    make: () => ({ ...newNote('checklist'), title: $t("Spesa"), tags: ['spesa'], color: 'green' }),
  },
  {
    id: 'diario', icon: BookOpen, label: $t("Diario"),
    make: () => ({ ...newNote(), title: today(), tags: ['diario'], blocks: [
      { id: uid(), type: 'text', text: $t("Com'è andata oggi:\n\n") },
      { id: uid(), type: 'text', text: $t("Per cosa sono grato:\n\n") },
    ] }),
  },
  {
    id: 'riunione', icon: Users, label: $t("Verbale riunione"),
    make: () => ({ ...newNote(), title: $t("Riunione — {0}", [today()]), tags: ['lavoro'], blocks: [
      { id: uid(), type: 'text', text: $t("Partecipanti:\n\nArgomenti:\n\nDecisioni:\n") },
      { id: uid(), type: 'checklist', items: items('') },
    ] }),
  },
  {
    id: 'settimana', icon: CalendarDays, label: $t("Piano della settimana"),
    make: () => ({ ...newNote(), title: $t("Settimana"), color: 'blue', blocks:
      [$t("Lunedì"), $t("Martedì"), $t("Mercoledì"), $t("Giovedì"), $t("Venerdì"), $t("Weekend")].flatMap((d) => [
        { id: uid(), type: 'text' as const, text: d },
        { id: uid(), type: 'checklist' as const, items: items('') },
      ]) }),
  },
  {
    id: 'mckinsey', icon: Briefcase, label: $t("Metodo McKinsey"),
    make: () => ({ ...newNote(), title: $t("Analisi — {0}", [today()]), tags: ['studio'], blocks: [newInkBlock({ kind: 'mckinsey', spacing: 8, bg: '#ffffff', line: 'auto', margin: false })] }),
  },
  {
    id: 'todai', icon: NotebookPen, label: $t("Quaderno Università di Tokyo"),
    make: () => ({ ...newNote(), title: $t("Lezione — {0}", [today()]), tags: ['studio'], blocks: [newInkBlock({ kind: 'todai', spacing: 7, bg: '#ffffff', line: 'auto', margin: false })] }),
  },
  {
    id: 'appunti', icon: GraduationCap, label: $t("Appunti di lezione"),
    make: () => ({ ...newNote(), title: $t("Lezione — {0}", [today()]), tags: ['studio'], blocks: [
      { id: uid(), type: 'text', text: $t("Argomento:") },
      newInkBlock({ kind: 'grid', spacing: 5, bg: 'auto', line: 'auto', margin: false }),
    ] }),
  },
];

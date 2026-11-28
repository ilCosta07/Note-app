import { Book, Briefcase, Calculator, FlaskConical, Folder, Globe, GraduationCap, Heart, Home, Music, PenLine, Star, type LucideProps } from 'lucide-react';

const MAP: Record<string, React.ComponentType<LucideProps>> = {
  folder: Folder, book: Book, graduation: GraduationCap, briefcase: Briefcase, flask: FlaskConical, calculator: Calculator,
  globe: Globe, music: Music, heart: Heart, star: Star, home: Home, pen: PenLine,
};
export default function FolderIcon({ name, ...p }: { name?: string } & LucideProps) {
  const I = MAP[name ?? 'folder'] ?? Folder;
  return <I strokeWidth={1.8} {...p} />;
}

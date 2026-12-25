/** One line of the resume as a person sees it. Sizes and places are in PDF points, measured from the top left. */
export interface Row {
  text: string;
  /** Which page it is on, from 1. Left out for Word files. */
  page?: number;
  x?: number;
  y?: number;
  w?: number;
  size?: number;
}

/** Facts about the file itself. Anything we could not look at is left out, and is then not scored. */
export interface FileFacts {
  name?: string;
  bytes?: number;
  /** Pictures found, not counting tiny icons */
  pictures?: number;
  tables?: number;
  /** Text the reader found only in a Word header or footer */
  headerText?: string;
  /** Text inside Word text boxes */
  boxText?: string;
  /** Web addresses behind clickable words */
  links?: string[];
  /** Letters nobody can see, such as white-on-white keyword lists or a scan's hidden text layer */
  hiddenLetters?: number;
}

export interface ResumeText {
  kind: 'pdf' | 'docx';
  /** Text in the order it is stored in the file. */
  text: string;
  /** Page count, or null when a Word file does not say. */
  pages: number | null;
  /** Share of left-hand lines (0 to 1) that have another line beside them. */
  splitRows: number;
  /** The lines as a person sees them, with side-by-side columns kept apart. */
  lines?: string[];
  /** The lines in reading order: a whole column first, then the next one. */
  rows?: Row[];
  file?: FileFacts;
}

export type Level = 'fix' | 'look' | 'ok';
export type Group = 'reading' | 'details' | 'wording';

export interface Finding {
  id: string;
  group: Group;
  level: Level;
  title: string;
  detail: string;
  examples?: string[];
  /** What this check is worth, and what the resume got */
  points: number;
  got: number;
  /** Positions in `rows` this is about, so the page can mark them */
  rows?: number[];
}

export interface Report {
  score: number;
  groups: { id: Group; name: string; points: number; got: number }[];
  findings: Finding[];
  profile: Profile;
}

export type SectionKind =
  | 'summary' | 'education' | 'skills' | 'experience' | 'projects' | 'certifications' | 'achievements'
  | 'languages' | 'interests' | 'activities' | 'personal' | 'declaration' | 'references';

export interface Section {
  kind: SectionKind;
  /** The heading as written */
  title: string;
  /** Position of the heading in `rows`, and where the section ends (not included) */
  from: number;
  to: number;
}

/** What form-filling hiring software would try to pull out. */
export interface Profile {
  name: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  links: string[];
  sections: Section[];
  education: { title: string; year: string | null; marks: string | null }[];
  experience: { title: string; dates: string | null }[];
  projects: { title: string; dates: string | null }[];
  skills: string[];
}

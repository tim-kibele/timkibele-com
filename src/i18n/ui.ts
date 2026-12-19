// Seitentexte, die im Admin-Modus bearbeitbar sind, stehen in texts.json.
import texts from './texts.json';

export const languages = ['de', 'en'] as const;
export type Lang = (typeof languages)[number];

export const ui = {
  de: {
    siteTitle: 'Tim Kibele',
    tagline: 'Informatikstudent an der LMU München.',
    nav: { home: 'Start', projects: 'Projekte', interests: 'Interessen', cv: 'Lebenslauf', legal: 'Datenschutz', imprint: 'Impressum', achievements: 'Geheimnisse', menu: 'Menü' },
    home: { ...texts.de.home,
      portraitAlt: 'Porträt von Tim Kibele: Er lächelt leicht, trägt einen hellen Hoodie und hat die Arme vor der Brust verschränkt.',
    },
    projects: { ...texts.de.projects, open: 'Öffnen', code: 'Code', motivation: 'Motivation', learnings: 'Learnings', stack: 'Stack' },
    interests: { ...texts.de.interests,
      note: 'Text folgt.',
    },
    cv: { title: 'Lebenslauf', pdf: 'Als PDF herunterladen', pdfFile: 'Tim-Kibele-Lebenslauf.pdf' },
    achievements: { ...texts.de.achievements,
      of: 'von', tip: 'Tipp', hiddenOn: 'Versteckt auf der',
      local: 'Der Fortschritt bleibt in diesem Browser.', reset: 'Zurücksetzen',
    },
    legal: { title: 'Datenschutz' },
    imprint: { title: 'Impressum' },
    switchTo: 'English',
    theme: { dark: 'Dunkel', light: 'Hell' },
    back: 'Zurück',
  },
  en: {
    siteTitle: 'Tim Kibele',
    tagline: 'Computer science student at LMU Munich.',
    nav: { home: 'Home', projects: 'Projects', interests: 'Interests', cv: 'CV', legal: 'Privacy', imprint: 'Legal notice', achievements: 'Secrets', menu: 'Menu' },
    home: { ...texts.en.home,
      portraitAlt: 'Portrait of Tim Kibele: he smiles slightly, wears a light hoodie and has his arms crossed in front of his chest.',
    },
    projects: { ...texts.en.projects, open: 'Open', code: 'Code', motivation: 'Motivation', learnings: 'Learnings', stack: 'Stack' },
    interests: { ...texts.en.interests,
      note: 'Text to come.',
    },
    cv: { title: 'CV', pdf: 'Download as PDF', pdfFile: 'Tim-Kibele-CV.pdf' },
    achievements: { ...texts.en.achievements,
      of: 'of', tip: 'Hint', hiddenOn: 'Hidden on the',
      local: 'Your progress stays in this browser.', reset: 'Reset',
    },
    legal: { title: 'Privacy policy' },
    imprint: { title: 'Legal notice' },
    switchTo: 'Deutsch',
    theme: { dark: 'Dark', light: 'Light' },
    back: 'Back',
  },
} as const;

export const other = (lang: Lang): Lang => (lang === 'de' ? 'en' : 'de');
export const t = (lang: Lang) => ui[lang];
export const dateFmt = (lang: Lang, d: Date) =>
  d.toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' });

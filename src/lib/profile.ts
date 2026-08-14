// Default personal profile content shown across the site. This is the fallback
// used until the admin page writes overrides into data/settings.json. LinkedIn
// cannot be scraped automatically (it blocks bots), so bio copy is managed here
// and via the admin page.

export interface ExperienceItem {
  role: string;
  company: string;
  period: string;
  description?: string;
}

export interface EducationItem {
  school: string;
  qualification: string;
  period: string;
}

export interface Profile {
  name: string;
  headline: string;
  location?: string;
  about: string;
  experience: ExperienceItem[];
  education: EducationItem[];
  skills: string[];
}

export const defaultProfile: Profile = {
  name: "Your Name",
  headline: "What you do, in one line",
  location: "",
  about:
    "A paragraph about yourself. Set it here, from the admin panel, or with " +
    "the PROFILE_ABOUT environment variable. Blank lines separate paragraphs.",
  experience: [
    // Populated from LinkedIn once provided, e.g.:
    // { role: "Embedded Software Engineer", company: "…", period: "2023 — Present", description: "…" },
  ],
  education: [
    // { school: "…", qualification: "…", period: "…" },
  ],
  skills: [
    // "Embedded C", "Python", "Linux", "Docker", …
  ],
};

/** A sample configuration the config dialog offers; `file` is relative to the SPA root. */
export interface ExampleConfig {
  label: string;
  file: string;
}

/** The samples that ship with the app, in the order the dialog lists them. */
export const EXAMPLE_CONFIGS: readonly ExampleConfig[] = [
  { label: "Giesing", file: "./config.example.toml" },
  {
    label: "München Münchner Freiheit",
    file: "./configs/muenchen-muenchner-freiheit.toml",
  },
  {
    label: "Augsburg Hauptbahnhof",
    file: "./configs/augsburg-hauptbahnhof.toml",
  },
  {
    label: "Nürnberg Hauptbahnhof",
    file: "./configs/nuernberg-hauptbahnhof.toml",
  },
  {
    label: "Erlangen Hauptbahnhof",
    file: "./configs/erlangen-hauptbahnhof.toml",
  },
  {
    label: "Berlin Alexanderplatz",
    file: "./configs/berlin-alexanderplatz.toml",
  },
  {
    label: "Berlin Berliner Straße",
    file: "./configs/berlin-berliner-strasse.toml",
  },
  {
    label: "Berlin Zoologischer Garten",
    file: "./configs/berlin-zoologischer-garten.toml",
  },
  {
    label: "Wuppertal Hauptbahnhof",
    file: "./configs/wuppertal-hauptbahnhof.toml",
  },
];

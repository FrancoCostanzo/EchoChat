export interface CodeLanguageOption {
  id: string;
  label: string;
}

export const CODE_LANGUAGES: CodeLanguageOption[] = [
  { id: "plaintext", label: "Texto" },
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "python", label: "Python" },
  { id: "sql", label: "SQL" },
  { id: "json", label: "JSON" },
  { id: "bash", label: "Bash" },
  { id: "html", label: "HTML" },
  { id: "css", label: "CSS" },
  { id: "java", label: "Java" },
  { id: "go", label: "Go" },
  { id: "rust", label: "Rust" },
  { id: "php", label: "PHP" },
  { id: "csharp", label: "C#" },
  { id: "yaml", label: "YAML" },
  { id: "markdown", label: "Markdown" },
];

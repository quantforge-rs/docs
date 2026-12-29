/** An export that cannot be made, with everything that has to be fixed first. */
export class ExportError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(problems.join("\n"));
    this.name = "ExportError";
    this.problems = problems;
  }
}

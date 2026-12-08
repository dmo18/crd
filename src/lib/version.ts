import pkg from "../../package.json";

/**
 * The version shown in the footer: the release number plus the first 7
 * letters of the deployed git commit. Coolify sets SOURCE_COMMIT in the
 * running container. Anything that is not a plain hex commit is ignored, so
 * the footer never shows unexpected text.
 */
/**
 * The release number the owner sees: the first two parts of the package
 * version ("14.2.0" shows as "14.2"). A new feature release raises the first
 * number, a fix release raises the second. docs/RELEASES.md lists them.
 */
export function releaseNumber(version: string = pkg.version): string {
  const m = /^(\d+)\.(\d+)(?:\.\d+)?$/.exec(version.trim());
  return m ? `${m[1]}.${m[2]}` : version;
}

export function appVersion(commit: string | undefined = process.env.SOURCE_COMMIT): string {
  const c = (commit ?? "").trim().toLowerCase();
  const short = /^[0-9a-f]{7,40}$/.test(c) ? c.slice(0, 7) : "dev";
  return `Version ${releaseNumber()} (${short})`;
}

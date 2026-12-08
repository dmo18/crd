import { describe, expect, it } from "vitest";
import pkg from "../../package.json";
import { appVersion, releaseNumber } from "./version";

describe("releaseNumber", () => {
  it("shows the first two parts", () => {
    expect(releaseNumber("14.2.0")).toBe("14.2");
    expect(releaseNumber("10.0.0")).toBe("10.0");
    expect(releaseNumber("11.2.0")).toBe("11.2");
  });
  it("leaves anything else as it is", () => {
    expect(releaseNumber("dev")).toBe("dev");
  });
  it("package.json holds a release number of the form major.minor.0", () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.0$/);
  });
});

describe("appVersion", () => {
  it("shows the package version and the short commit", () => {
    expect(appVersion("666210689dd01b40902608cb95b49dbd43a2190b")).toBe(`Version ${releaseNumber(pkg.version)} (6662106)`);
  });
  it("says dev when no commit is set", () => {
    expect(appVersion(undefined)).toBe(`Version ${releaseNumber(pkg.version)} (dev)`);
    expect(appVersion("")).toBe(`Version ${releaseNumber(pkg.version)} (dev)`);
  });
  it("never shows text that is not a commit", () => {
    expect(appVersion("<script>")).toBe(`Version ${releaseNumber(pkg.version)} (dev)`);
    expect(appVersion("unknown")).toBe(`Version ${releaseNumber(pkg.version)} (dev)`);
  });
});

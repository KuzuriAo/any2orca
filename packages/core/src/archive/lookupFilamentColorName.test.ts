// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { FILAMENT_COLOR_ROWS } from "./filamentColorNames.js";
import { lookupFilamentColorName, parseFilamentType } from "./lookupFilamentColorName.js";

describe("parseFilamentType", () => {
  it("strips the 'Bambu ' prefix and everything from ' @' onward", () => {
    expect(parseFilamentType("Bambu PLA Matte @BBL P1S 0.4 nozzle")).toBe("PLA Matte");
    expect(parseFilamentType("Bambu PLA Silk @BBL H2S")).toBe("PLA Silk");
  });

  it("leaves a non-Bambu-prefixed id alone besides trimming the @ scope", () => {
    expect(parseFilamentType("Polymaker™ PLA Pro @BBL X1C")).toBe("Polymaker™ PLA Pro");
  });

  it("returns the whole string trimmed when there's no @ scope at all", () => {
    expect(parseFilamentType("Bambu PLA Basic")).toBe("PLA Basic");
  });

  it("returns null for an empty string", () => {
    expect(parseFilamentType("")).toBeNull();
  });
});

describe("lookupFilamentColorName", () => {
  // Real values from an actual downloaded Bambu Studio project
  // (Bambu/0139 - Omastar - AMS - V1.3mf) -- the exact "PLA Matte
  // #000000 -> Charcoal" case this feature was built for.
  it("matches a real Bambu PLA Matte black to 'Matte Charcoal', not 'Basic Black'", () => {
    expect(lookupFilamentColorName("Bambu PLA Matte @BBL P1S 0.4 nozzle", "#000000")).toEqual({
      vendor: "bambu",
      name: "Matte Charcoal",
    });
  });

  it("matches Bambu PLA Basic black to 'Basic Black', the same hex as PLA Matte's Charcoal", () => {
    expect(lookupFilamentColorName("Bambu PLA Basic @BBL X1C", "#000000")).toEqual({
      vendor: "bambu",
      name: "Basic Black",
    });
  });

  it("matches more real colors from the same downloaded file", () => {
    expect(lookupFilamentColorName("Bambu PLA Matte @BBL P1S 0.4 nozzle", "#FFFFFF")).toEqual({
      vendor: "bambu",
      name: "Matte Ivory White",
    });
    expect(lookupFilamentColorName("Bambu PLA Matte @BBL P1S 0.4 nozzle", "#56B7E6")).toEqual({
      vendor: "bambu",
      name: "Matte Sky Blue",
    });
  });

  it("is case-insensitive on the hex code", () => {
    expect(lookupFilamentColorName("Bambu PLA Matte @BBL P1S", "#ffffff")).toEqual({
      vendor: "bambu",
      name: "Matte Ivory White",
    });
  });

  it("returns null rather than guessing when the hex isn't a known color for that product line", () => {
    // A real case from Umbrella+Corp+Pokeball+V2.3mf: this exact
    // combination isn't in the snapshot (custom-tuned or a color Bambu
    // doesn't sell for this line) -- must not silently pick a near hex.
    expect(lookupFilamentColorName("Bambu PLA Metal @BBL H2S", "#FF0000")).toBeNull();
  });

  it("returns null for a product line not in the snapshot at all", () => {
    expect(lookupFilamentColorName("Bambu PLA Silk @BBL H2S", "#EAECEB")).toBeNull();
  });

  it("returns null for an empty filament_settings_id", () => {
    expect(lookupFilamentColorName("", "#000000")).toBeNull();
  });

  it.each([
    ["Bambu ABS @BBL X1C", "#000000", "ABS Black"],
    ["Bambu ABS-GF @BBL X1C", "#C6C6C6", "ABS-GF Gray"],
    ["Bambu PETG Basic @BBL X1C", "#0086D6", "PETG Basic Navy Blue"],
    ["Bambu PETG HF @BBL X1C", "#00AE42", "PETG HF Green"],
    ["Bambu PETG Translucent @BBL X1C", "#748C45", "PETG Translucent Olive"],
    ["Bambu PLA Silk+ @BBL X1C", "#018814", "Silk+ Candy Green"],
    ["Bambu PLA Glow @BBL X1C", "#FF9D5B", "Glow Orange"],
    ["Bambu PLA Basic @BBL X1C", "#5B6579", "Basic Blue Gray"],
    ["Bambu TPU 90A @BBL X1C", "#7EB4E1", "TPU 90A Crystal Blue"],
    // Bambu's published code, then the one Bambu Studio saves.
    ["Bambu PETG HF @BBL X1C", "#EB3A3A", "PETG HF Red"],
    ["Bambu PETG HF @BBL X1C", "#BC0900", "PETG HF Red"],
    ["Bambu ASA-Aero @BBL X1C", "#F5F1DD", "ASA-Aero White"],
    ["Bambu PAHT-CF @BBL X1C", "#000000", "PAHT-CF Black"],
    // Bambu Studio saves PC Transparent as see-through, so a solid white PC is White.
    ["Bambu PC @BBL X1C", "#FFFFFF", "PC White"],
  ])("names %s %s as %s, with its line", (preset, hex, name) => {
    expect(lookupFilamentColorName(preset, hex)).toEqual({ vendor: "bambu", name });
  });

  it("has one plain name for each Bambu line and hex", () => {
    const rows = FILAMENT_COLOR_ROWS.filter(([vendor]) => vendor === "bambu");
    expect(rows.length).toBeGreaterThan(240);
    expect(rows.filter(([, line, hex, name]) => !/^#[0-9A-F]{6}$/.test(hex) || ![line, name].every((text) => /^[A-Za-z0-9][A-Za-z0-9 +-]*$/.test(text)))).toEqual([]);
    expect(new Set(rows.map(([, line, hex]) => `${line} ${hex}`)).size).toBe(rows.length);
  });

  it.each([
    ["Snapmaker PLA Matte @U1", "#FFFFFF", "Snapmaker Matte Ivory White"],
    ["Snapmaker PLA SnapSpeed @U1 0.2 nozzle", "#080A0D", "Snapmaker SnapSpeed Black"],
    ["Snapmaker PETG HF @U1", "#16171B", "Snapmaker PETG HF Black"],
    ["Snapmaker PETG HF @U1", "#A3B2A4", "Snapmaker PETG HF Sage Green"],
  ])("names %s %s as %s, with its brand", (preset, hex, name) => {
    expect(lookupFilamentColorName(preset, hex)).toEqual({ vendor: "snapmaker", name });
  });

  it("keeps Bambu's and Snapmaker's lines of the same name apart", () => {
    expect(lookupFilamentColorName("Bambu PLA Matte @BBL X1C", "#0078BF")?.name).toBe("Matte Marine Blue");
    expect(lookupFilamentColorName("Snapmaker PLA Matte @U1", "#0078BF")?.name).toBe("Snapmaker Matte Marine Blue");
    // Bambu's black, on a Snapmaker line that has another one.
    expect(lookupFilamentColorName("Snapmaker PLA SnapSpeed @U1", "#000000")).toBeNull();
  });

  it("has one plain name for each Snapmaker line and hex, brand first", () => {
    const rows = FILAMENT_COLOR_ROWS.filter(([vendor]) => vendor === "snapmaker");
    expect(rows.length).toBeGreaterThan(150);
    expect(rows.filter(([, line, hex, name]) => !/^#[0-9A-F]{6}$/.test(hex) || ![line, name].every((text) => /^Snapmaker [A-Za-z0-9 +-]+$/.test(text)))).toEqual([]);
    expect(new Set(rows.map(([, line, hex]) => `${line} ${hex}`)).size).toBe(rows.length);
  });

  it("matches a Polymaker color by product line and hex", () => {
    expect(lookupFilamentColorName("Panchroma™ Matte PLA", "#2F2E30")).toEqual({
      vendor: "polymaker",
      name: "Matte Charcoal Black",
    });
  });
});

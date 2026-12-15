import { describe, expect, it } from "vitest";
import { createZip } from "@/lib/zip";

describe("client ZIP builder", () => {
  const files = [
    { name: "AGENTS.md", content: "# AGENTS.md\n- [TECH-DEFAULT] rule\n" },
    { name: "00-SCOPE-AND-RISKS.md", content: "# Scope\n- [CONFIRMED] café\n" },
  ];

  it("writes a valid store-method ZIP with all names and UTF-8 contents", () => {
    const zip = createZip(files, new Date(2026, 0, 2, 3, 4, 6));
    const text = new TextDecoder().decode(zip);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zip.length - 12, true)).toBe(files.length);
    expect(view.getUint16(zip.length - 14, true)).toBe(files.length);

    for (const file of files) {
      expect(text).toContain(file.name);
      expect(text).toContain(file.content);
    }
    expect(new Set(files.map((f) => f.name)).size).toBe(2);
  });

  it("keeps each local header size consistent with its UTF-8 payload", () => {
    const zip = createZip(files, new Date(2026, 0, 2, 3, 4, 6));
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let offset = 0;
    const encoder = new TextEncoder();
    for (const file of files) {
      expect(view.getUint32(offset, true)).toBe(0x04034b50);
      const nameLen = view.getUint16(offset + 26, true);
      const extraLen = view.getUint16(offset + 28, true);
      const size = view.getUint32(offset + 18, true);
      const name = new TextDecoder().decode(zip.slice(offset + 30, offset + 30 + nameLen));
      expect(name).toBe(file.name);
      expect(size).toBe(encoder.encode(file.content).length);
      expect(view.getUint32(offset + 14, true)).not.toBe(0);
      offset += 30 + nameLen + extraLen + size;
    }
    expect(view.getUint32(offset, true)).toBe(0x02014b50);
  });

  it("is deterministic for the same files and timestamp", () => {
    const at = new Date(2026, 4, 5, 6, 7, 8);
    expect(createZip(files, at)).toEqual(createZip(files, at));
  });
});

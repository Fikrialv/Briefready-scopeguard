import type { Category, Group, Lang, Profile } from "./types";

export const CATALOG_VERSION = "catalog-1.0";

type L = Record<Lang, string>;

export interface FieldDef {
  id: string;
  category: Category;
  group: Group;
  /** Critical: an unresolved value blocks readiness. */
  critical: boolean;
  /** "integration" fields apply only when an integration is requested. */
  appliesWhen?: "integration" | "integrationRequested";
  /** Impact 0..2 on [scope, cost, effort, timeline, acceptance]. Heuristic, uncalibrated. */
  impact: [number, number, number, number, number];
  label: L;
  why: L;
  question: L;
}

type Base = Omit<FieldDef, "critical" | "group">;

const F = (
  id: string, category: Category, impact: FieldDef["impact"],
  en: [string, string, string], idn: [string, string, string], appliesWhen?: FieldDef["appliesWhen"],
): Base => ({
  id, category, impact, appliesWhen,
  label: { en: en[0], id: idn[0] }, why: { en: en[1], id: idn[1] }, question: { en: en[2], id: idn[2] },
});

const FIELDS = {
  objective: F("objective", "objective", [1, 0, 0, 0, 2],
    ["Project objective", "Without a goal there is no way to judge which features matter.", "What is the main goal this project should achieve?"],
    ["Tujuan proyek", "Tanpa tujuan, sulit menilai fitur mana yang penting.", "Apa tujuan utama yang ingin dicapai proyek ini?"]),
  deliverables: F("deliverables", "deliverables", [2, 2, 2, 1, 2],
    ["Deliverables", "What gets handed over defines the boundary of the work.", "What exactly should be delivered at the end of the project?"],
    ["Hasil kerja (deliverables)", "Apa yang diserahkan menentukan batas pekerjaan.", "Apa saja yang harus diserahkan di akhir proyek?"]),
  pages: F("pages", "pages", [2, 2, 2, 2, 1],
    ["Page count and list", "Page count drives workload, content needs, timeline and price.", "How many pages are needed, and which ones?"],
    ["Jumlah dan daftar halaman", "Jumlah halaman memengaruhi beban kerja, konten, jadwal, dan harga.", "Berapa halaman yang dibutuhkan, dan halaman apa saja?"]),
  pageContent: F("pageContent", "pages", [1, 1, 1, 1, 1],
    ["Page content", "Knowing what each page must show prevents late additions.", "What content should each page contain?"],
    ["Isi tiap halaman", "Mengetahui isi tiap halaman mencegah tambahan di akhir.", "Konten apa yang harus ada di setiap halaman?"]),
  features: F("features", "features", [2, 2, 2, 1, 2],
    ["Functionality", "Unlisted functions are the most common source of added work.", "Which functions must the product have, and are any explicitly excluded?"],
    ["Fungsionalitas", "Fungsi yang tidak tercantum paling sering menjadi pekerjaan tambahan.", "Fungsi apa saja yang wajib ada, dan adakah yang sengaja tidak disertakan?"]),
  integrations: F("integrations", "technical", [1, 2, 2, 1, 1],
    ["Integrations", "Each external service adds setup, testing and failure cases.", "Which external services must it connect to?"],
    ["Integrasi", "Setiap layanan eksternal menambah pengaturan, pengujian, dan potensi gangguan.", "Layanan eksternal apa saja yang harus terhubung?"], "integration"),
  apiAccess: F("apiAccess", "technical", [1, 1, 2, 2, 1],
    ["API access", "An integration cannot be built without API availability and credentials.", "Is an API available for the integration, and who provides access?"],
    ["Akses API", "Integrasi tidak bisa dibangun tanpa API dan kredensial.", "Apakah API untuk integrasi tersedia, dan siapa yang memberikan aksesnya?"], "integrationRequested"),
  technical: F("technical", "technical", [1, 1, 1, 1, 0],
    ["Technical constraints", "Required platforms or tools change how the work is built.", "Are there required technologies, hosting or compatibility constraints?"],
    ["Batasan teknis", "Platform atau alat yang diwajibkan mengubah cara pengerjaan.", "Adakah teknologi, hosting, atau kompatibilitas yang wajib dipenuhi?"]),
  style: F("style", "constraints", [1, 0, 1, 0, 1],
    ["Visual style and references", "Style words mean different things to different people.", "Can you share two or three references that show the style you want?"],
    ["Gaya visual dan referensi", "Kata sifat soal gaya ditafsirkan berbeda oleh tiap orang.", "Bisakah Anda berbagi dua atau tiga referensi gaya yang diinginkan?"]),
  deadline: F("deadline", "timeline", [1, 2, 1, 2, 0],
    ["Deadline", "Without a date, workload and availability cannot be planned.", "What is the target completion date?"],
    ["Tenggat waktu", "Tanpa tanggal, beban kerja dan ketersediaan tidak bisa direncanakan.", "Kapan tanggal target selesainya?"]),
  budget: F("budget", "budget", [2, 2, 1, 0, 0],
    ["Budget", "Budget limits the scope that can realistically be offered.", "What budget range have you set for this project?"],
    ["Anggaran", "Anggaran membatasi cakupan yang realistis untuk ditawarkan.", "Berapa kisaran anggaran untuk proyek ini?"]),
  contentOwner: F("contentOwner", "content_ownership", [1, 1, 1, 2, 1],
    ["Content and asset ownership", "Missing text, photos or logos are a frequent cause of delay.", "Who provides the text, images and logo, and by when?"],
    ["Penyedia konten dan aset", "Teks, foto, atau logo yang belum ada sering menyebabkan keterlambatan.", "Siapa yang menyediakan teks, gambar, dan logo, dan kapan?"]),
  responsibilities: F("responsibilities", "responsibilities", [1, 1, 1, 1, 0],
    ["Other responsibilities", "Hosting, domain and maintenance are often assumed by one side only.", "Who handles hosting, domain, maintenance and approvals?"],
    ["Tanggung jawab lain", "Hosting, domain, dan pemeliharaan sering hanya diasumsikan satu pihak.", "Siapa yang menangani hosting, domain, pemeliharaan, dan persetujuan?"]),
  revisions: F("revisions", "acceptance", [1, 2, 1, 1, 1],
    ["Revision rounds", "Unlimited revisions turn a fixed price into open-ended work.", "How many revision rounds are included?"],
    ["Jumlah revisi", "Revisi tanpa batas membuat harga tetap menjadi pekerjaan tanpa ujung.", "Berapa kali putaran revisi yang termasuk?"]),
  acceptance: F("acceptance", "acceptance", [2, 1, 1, 1, 2],
    ["Acceptance criteria", "Both sides need the same definition of done.", "What must be true for you to approve the work as complete?"],
    ["Kriteria penerimaan", "Kedua pihak perlu definisi selesai yang sama.", "Apa syarat agar Anda menyatakan pekerjaan ini selesai?"]),
  users: F("users", "objective", [1, 0, 1, 0, 1],
    ["Target users", "Design decisions depend on who will use the product.", "Who are the main users of this product?"],
    ["Pengguna sasaran", "Keputusan desain bergantung pada siapa penggunanya.", "Siapa pengguna utama produk ini?"]),
  screens: F("screens", "pages", [2, 2, 2, 2, 1],
    ["Required screens", "Screen count drives design effort, timeline and price.", "Which screens need to be designed, and roughly how many?"],
    ["Layar yang dibutuhkan", "Jumlah layar memengaruhi beban desain, jadwal, dan harga.", "Layar apa saja yang harus didesain, dan kira-kira berapa?"]),
  flows: F("flows", "features", [2, 2, 2, 1, 2],
    ["User flows", "Flows determine states and screens that are easy to overlook.", "Which user tasks or flows must the design cover?"],
    ["Alur pengguna", "Alur menentukan layar dan kondisi yang mudah terlewat.", "Tugas atau alur pengguna apa yang harus dicakup desain?"]),
  platform: F("platform", "technical", [1, 1, 1, 1, 0],
    ["Platform", "Web, iOS and Android need different layouts.", "Which platforms and screen sizes should the design target?"],
    ["Platform", "Web, iOS, dan Android membutuhkan tata letak berbeda.", "Platform dan ukuran layar apa yang menjadi target desain?"]),
  scopeItems: F("features", "features", [2, 2, 2, 1, 2],
    ["Required features or tasks", "The list of required work is the scope.", "Which features or tasks must be included, and which are excluded?"],
    ["Fitur atau tugas yang dibutuhkan", "Daftar pekerjaan yang dibutuhkan adalah cakupannya.", "Fitur atau tugas apa yang wajib ada, dan mana yang tidak termasuk?"]),
} satisfies Record<string, Base>;

type Entry = [keyof typeof FIELDS, Group, boolean];

const PROFILE_ENTRIES: Record<Profile, Entry[]> = {
  web: [
    ["objective", "objective", true], ["deliverables", "scope", true], ["pages", "scope", true],
    ["pageContent", "scope", false], ["features", "functional", true], ["integrations", "functional", false],
    ["apiAccess", "functional", true], ["deadline", "timeline", true], ["budget", "budget", false],
    ["contentOwner", "responsibilities", true], ["responsibilities", "responsibilities", false],
    ["acceptance", "acceptance", true], ["revisions", "acceptance", false],
    ["style", "constraints", false], ["technical", "constraints", false],
  ],
  uiux: [
    ["objective", "objective", true], ["users", "objective", false], ["screens", "scope", true],
    ["deliverables", "scope", true], ["flows", "functional", true], ["deadline", "timeline", true],
    ["budget", "budget", false], ["contentOwner", "responsibilities", false],
    ["acceptance", "acceptance", true], ["revisions", "acceptance", false],
    ["style", "constraints", false], ["platform", "constraints", false],
  ],
  general: [
    ["objective", "objective", true], ["deliverables", "scope", true], ["scopeItems", "functional", true],
    ["integrations", "functional", false], ["apiAccess", "functional", true], ["deadline", "timeline", true],
    ["budget", "budget", false], ["contentOwner", "responsibilities", true],
    ["responsibilities", "responsibilities", false], ["acceptance", "acceptance", true],
    ["revisions", "acceptance", false], ["style", "constraints", false], ["technical", "constraints", false],
  ],
};

export function fieldsFor(profile: Profile): FieldDef[] {
  return PROFILE_ENTRIES[profile].map(([key, group, critical]) => ({ ...FIELDS[key], group, critical }));
}

export const WEIGHTS: Record<Group, number> = {
  objective: 10, scope: 20, functional: 15, timeline: 15,
  budget: 10, responsibilities: 10, acceptance: 15, constraints: 5,
};

export const GROUP_LABELS: Record<Group, Record<Lang, string>> = {
  objective: { en: "Objective", id: "Tujuan" },
  scope: { en: "Deliverables & scope", id: "Deliverables & cakupan" },
  functional: { en: "Functional requirements", id: "Kebutuhan fungsional" },
  timeline: { en: "Timeline", id: "Jadwal" },
  budget: { en: "Budget", id: "Anggaran" },
  responsibilities: { en: "Responsibilities", id: "Tanggung jawab" },
  acceptance: { en: "Acceptance", id: "Penerimaan" },
  constraints: { en: "Constraints", id: "Batasan" },
};

/** Decision dependencies: [A, B] means resolving A informs B. Must stay acyclic. */
export const DEPENDENCIES: [string, string][] = [
  ["objective", "features"], ["objective", "deliverables"], ["objective", "acceptance"],
  ["users", "flows"], ["objective", "users"],
  ["deliverables", "pages"], ["deliverables", "screens"],
  ["pages", "pageContent"], ["pages", "contentOwner"], ["pages", "deadline"],
  ["screens", "deadline"], ["flows", "screens"], ["platform", "screens"],
  ["features", "integrations"], ["features", "acceptance"], ["features", "deadline"],
  ["integrations", "apiAccess"], ["apiAccess", "deadline"],
  ["pageContent", "contentOwner"], ["contentOwner", "deadline"],
  ["deadline", "budget"], ["revisions", "budget"], ["acceptance", "revisions"],
];

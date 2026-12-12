import type { Profile } from "./domain/types";

/** Synthetic examples. */
export const EXAMPLES: { label: string; profile: Profile; text: string }[] = [
  { label: "Build a modern website quickly", profile: "web", text: "Build a modern, simple website ASAP." },
  { label: "Restaurant, 5 pages", profile: "web", text: "Hi! Please build a five-page restaurant website with online reservations and a modern design. Finish ASAP, no later than January 15, 2027. No payment gateway needed. If budget allows, add a photo gallery." },
  { label: "Toko kopi (Indonesia)", profile: "web", text: "Halo kak, saya mau dibuatkan website untuk toko kopi saya. Yang simple aja tapi kelihatan profesional. Ada halaman menu sama lokasi, kalau bisa ada tombol WhatsApp. Secepatnya ya, budget Rp3.000.000." },
  { label: "Mobile app redesign (UI/UX)", profile: "uiux", text: "We need a redesign of our booking app screens. Make it clean and user-friendly. We want it by March 3, 2027, although our manager mentioned March 20, 2027. Login and checkout flows are the priority." },
];
